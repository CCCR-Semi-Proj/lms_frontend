import type {
  AdminSection,
  AdminUnit,
  CreateUnitRequest,
  CreateUserRequest,
  EvalDashboard,
  ImportSectionsRequest,
  ImportSectionsResult,
  RolePermission,
  RuleReviewItem,
  SystemStatus,
  TraceDetail,
  UpdateModelSettingsRequest,
  UpdateRuleRequest,
  UpdateUserRequest,
} from '@/api/types'
import { COURSES, UNITS } from '../db/content'
import { QUESTION_BANK, type BankQuestion } from '../db/questionBank'
import { addAudit, courseIdsOf, now, toAdminUser, type MockDb, type MockTrace } from '../db'
import { expireOverdueExams } from '../logic/examExpiry'
import { buildBoard } from '../logic/vision'
import { fail, route } from './util'

const ADMIN = ['admin'] as const

/** 백엔드처럼 모델 호출·하네스 검사·튜터 응답만 내보낸다 (목 튜터는 항상 학습 모드로 표시) */
function toTrace(t: MockTrace): TraceDetail {
  const start = new Date(t.createdAt).getTime() - t.durationMs
  const events: TraceDetail['events'] = t.spans
    .filter((s) => s.kind === 'llm' || s.kind === 'harness')
    .map((s) => ({
      kind: s.kind === 'llm' ? 'model_call' : 'harness_check',
      name: String((s.kind === 'llm' ? s.attributes.model : s.attributes.rule_id) ?? s.name),
      status: s.kind === 'llm' ? null : s.status === 'ok' ? 'passed' : s.status,
      createdAt: new Date(start + s.startMs + s.durationMs).toISOString(),
      durationMs: s.kind === 'llm' ? s.durationMs : null,
    }))
  events.push({ kind: 'tutor_turn', name: 'study', status: t.status === 'ok' ? 'answered' : t.status, createdAt: t.createdAt, durationMs: null })
  return { request_id: t.request_id, trace_id: t.trace_id, startedAt: events[0].createdAt, updatedAt: t.createdAt, eventCount: events.length, grafanaUrl: null, events }
}

/** 처리 중 문서는 시간이 지나면 완료/실패로 바뀐다 (Lambda 전처리·임베딩 흉내) */
function tickContents(db: MockDb) {
  const t = Date.now()
  for (const d of db.contents) {
    if (d.status === 'pending' && d.processingUntil && t >= d.processingUntil) {
      d.status = 'processing' // 워커가 집어 가면 처리 중이 된다
      d.processingUntil = t + 3000
      d.updatedAt = now()
    } else if (d.status === 'processing' && d.processingUntil && t >= d.processingUntil) {
      if (d.fileName.includes('fail') && d.attempts < 2) {
        d.status = 'failed'
        d.error = '전처리 실패: 지원하지 않는 형식 (Lambda: content-preprocess)'
      } else {
        d.status = 'completed'
        d.error = undefined
        // (doc_id, version, chunk_no) 기준 upsert → 재처리해도 중복 청크 없음
        if (!d.chunkCount) d.chunkCount = 8 + Math.floor(Math.random() * 6)
      }
      d.updatedAt = now()
      delete d.processingUntil
    }
  }
}

export const adminHandlers = [
  /* ---------- 사용자·권한 ---------- */
  route('get', '/admin/courses', [...ADMIN], () => COURSES),
  route('get', '/admin/users', [...ADMIN], ({ db }) => db.users.map((u) => toAdminUser(db, u))),

  route('post', '/admin/users', [...ADMIN], async ({ db, user, body, requestId }) => {
    const req = await body<CreateUserRequest>()
    const email = req.email?.trim()
    const name = req.name?.trim()
    if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !req.password || !['learner', 'instructor'].includes(req.role)) {
      fail(400, 'INVALID_USER', '이름, 이메일, 비밀번호와 역할을 확인하세요.')
    }
    if (db.users.some((u) => u.email === email)) fail(409, 'EMAIL_ALREADY_EXISTS', '이미 사용 중인 이메일입니다.')
    const courseIds = [...new Set(req.courseIds ?? [])].sort()
    if (courseIds.some((id) => !COURSES.some((course) => course.id === id))) {
      fail(400, 'INVALID_COURSE', '존재하는 과목만 지정할 수 있습니다.')
    }
    const id = `usr-${crypto.randomUUID()}`
    db.users.push({ id, name, email, role: req.role, active: true, passwordHash: null })
    db.memberships.push(...courseIds.map((courseId) => ({ userId: id, courseId })))
    addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'user.create', targetId: id, request_id: requestId, after: { role: req.role, active: true, courseIds } })
    return toAdminUser(db, db.users[db.users.length - 1])
  }),

  route('patch', '/admin/users/:id', [...ADMIN], async ({ db, user, params, body, requestId }) => {
    const target = db.users.find((u) => u.id === params.id) ?? fail(404, 'NOT_FOUND', '사용자가 없습니다.')
    const req = await body<UpdateUserRequest>()
    if ('role' in req) fail(400, 'INVALID_USER', '계정 역할은 변경할 수 없습니다.')
    const before = { role: target.role, courseIds: courseIdsOf(db, target.id), active: target.active }
    if (req.active !== undefined) target.active = req.active
    // COURSE_MEMBERSHIPS를 요청한 목록으로 바꾼다
    if (req.courseIds) db.memberships = [...db.memberships.filter((m) => m.userId !== target.id), ...req.courseIds.map((courseId) => ({ userId: target.id, courseId }))]
    addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'user.update', targetId: target.id, request_id: requestId, before, after: req })
    return toAdminUser(db, target)
  }),

  route('get', '/admin/permissions', [...ADMIN], () =>
    [
      { role: 'learner', apis: ['GET /courses', 'GET /units/*', 'POST /tutor/ask', 'POST /units/{id}/quiz-sets', 'POST /quiz-sets/{id}/submit', 'POST /quiz-attempts', 'POST /appeals', 'POST /block-reports', 'POST /exams/sessions', 'POST /vision/events', 'GET /learners/{본인}/progress'], mcpTools: ['learning_history.get_completed_units (본인)', 'question_bank.get_question'] },
      { role: 'instructor', apis: ['GET /hitl/appeals (담당 과목)', 'GET /hitl/block-reports (담당 과목)', 'POST /hitl/appeals/{id}/decision', 'POST /hitl/block-reports/{id}/decision'], mcpTools: ['grade.get_attempt (배정 건)', 'grade.correct_score (승인 후 그래프가 실행)'] },
      { role: 'admin', apis: ['/admin/*'], mcpTools: ['content.reprocess', 'harness.update_rule'] },
    ] satisfies RolePermission[],
  ),

  /* ---------- 콘텐츠 ---------- */
  route('get', '/admin/units', [...ADMIN], ({ db }) =>
    UNITS.map<AdminUnit>((u) => {
      const o = db.units.find((x) => x.id === u.id)
      return { id: u.id, courseId: u.courseId, sortOrder: u.sortOrder, title: o?.title ?? u.title, summary: o?.summary ?? u.summary, sectionCount: u.sections.length, docCount: db.contents.filter((c) => c.unitId === u.id).length, questionCount: QUESTION_BANK.filter((q) => q.unitId === u.id && q.isActive).length, isActive: u.isActive !== false }
    }),
  ),

  route('post', '/admin/units', [...ADMIN], async ({ db, user, body, requestId }) => {
    const req = await body<CreateUnitRequest>()
    if (!COURSES.some((c) => c.id === req.courseId)) fail(400, 'INVALID_COURSE', '과목을 선택하세요.')
    if (!req.title?.trim()) fail(400, 'INVALID_UNIT', '단원 제목을 입력하세요.')
    if (!Number.isInteger(req.sortOrder) || req.sortOrder < 1) fail(400, 'INVALID_UNIT', '표시 순서는 1 이상의 정수입니다.')
    if (UNITS.some((u) => u.courseId === req.courseId && u.sortOrder === req.sortOrder)) fail(409, 'DUPLICATE_ORDER', '같은 표시 순서의 단원이 이미 있습니다.')
    let n = UNITS.filter((u) => u.courseId === req.courseId).length + 1
    while (UNITS.some((u) => u.id === `${req.courseId}-u${n}`)) n += 1
    const unit = { id: `${req.courseId}-u${n}`, courseId: req.courseId, sortOrder: req.sortOrder, title: req.title.trim(), summary: req.summary?.trim() ?? '', sections: [] }
    // 목: 모듈 메모리에만 추가한다(새로고침하면 사라진다). 운영에서는 UNITS 테이블에 저장한다
    UNITS.push(unit)
    UNITS.sort((a, b) => a.courseId.localeCompare(b.courseId) || a.sortOrder - b.sortOrder)
    addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'unit.create', targetId: unit.id, request_id: requestId, after: { title: unit.title, courseId: unit.courseId, sortOrder: unit.sortOrder } })
    return { id: unit.id, courseId: unit.courseId, sortOrder: unit.sortOrder, title: unit.title, summary: unit.summary, sectionCount: 0, docCount: 0, questionCount: 0, isActive: true } satisfies AdminUnit
  }),

  route('delete', '/admin/units/:id', [...ADMIN], ({ db, user, params, requestId }) => {
    const unit = UNITS.find((u) => u.id === params.id) ?? fail(404, 'NOT_FOUND', '단원이 없습니다.')
    if (unit.isActive !== false) {
      unit.isActive = false
      addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'unit.deactivate', targetType: 'unit', targetId: unit.id, request_id: requestId, before: { isActive: true }, after: { isActive: false } })
    }
    return new Response(null, { status: 204 })
  }),

  route('get', '/admin/units/:id/questions', [...ADMIN], ({ params }) => {
    if (!UNITS.some((unit) => unit.id === params.id)) fail(404, 'NOT_FOUND', '단원이 없습니다.')
    return QUESTION_BANK.filter((q) => q.unitId === params.id)
      .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.id.localeCompare(b.id))
      .map((q) => ({ id: q.id, questionType: q.questionType, prompt: q.prompt, difficulty: q.difficulty ?? null, isActive: q.isActive, maxScore: q.maxScore }))
  }),

  route('get', '/admin/units/:id/questions/:questionId', [...ADMIN], ({ params }) => {
    const q = QUESTION_BANK.find((item) => item.id === params.questionId && item.unitId === params.id) ?? fail(404, 'NOT_FOUND', '문제를 찾을 수 없습니다.')
    return { id: q.id, questionType: q.questionType, prompt: q.prompt, difficulty: q.difficulty ?? null, isActive: q.isActive, maxScore: q.maxScore,
      choices: q.questionType === 'mcq' ? q.choices : null, correctChoice: q.questionType === 'mcq' ? q.correctChoice : null,
      explanation: q.questionType === 'mcq' ? q.explanation : null, rubric: q.questionType === 'essay' ? q.rubric : null }
  }),

  route('delete', '/admin/units/:id/questions/:questionId', [...ADMIN], ({ db, user, params, requestId }) => {
    const question = QUESTION_BANK.find((q) => q.id === params.questionId && q.unitId === params.id) ?? fail(404, 'NOT_FOUND', '문제를 찾을 수 없습니다.')
    if (question.isActive) {
      question.isActive = false
      addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'question.deactivate', targetId: question.id, request_id: requestId, before: { isActive: true }, after: { isActive: false, unitId: params.id } })
    }
    return new Response(null, { status: 204 })
  }),

  route('get', '/admin/units/:id/sections', [...ADMIN], ({ params }) => {
    const unit = UNITS.find((x) => x.id === params.id) ?? fail(404, 'NOT_FOUND', '단원이 없습니다.')
    return unit.sections.map<AdminSection>((s, i) => ({ id: s.id, key: s.key ?? s.id, sortOrder: i + 1, title: s.title, kind: s.kind, body: s.body }))
  }),

  /* 섹션 일괄 등록: (unit_id, key)로 upsert. 추가·수정만 하고 삭제하지 않는다. 섹션은 문서와 무관하다(RAG 대상 아님) */
  route('post', '/admin/units/:id/sections\\:import', [...ADMIN], async ({ db, user, params, body, requestId }) => {
    const unit = UNITS.find((x) => x.id === params.id) ?? fail(404, 'NOT_FOUND', '단원이 없습니다.')
    const req = await body<ImportSectionsRequest>()
    if (!Array.isArray(req?.sections) || req.sections.length === 0) fail(400, 'INVALID_SECTION', '등록할 섹션이 없습니다.')
    const KINDS = ['lesson', 'lab', 'reference']
    const seen = new Set<string>()
    req.sections.forEach((s, i) => {
      if (!s?.key?.trim() || !s.title?.trim() || !s.body?.trim()) fail(400, 'INVALID_SECTION', `${i + 1}번째 섹션: key, title, body는 비어 있을 수 없습니다.`)
      if (!KINDS.includes(s.kind)) fail(400, 'INVALID_SECTION', `${i + 1}번째 섹션: kind는 lesson, lab, reference 중 하나입니다.`)
      if (s.body.length > 50_000) fail(400, 'INVALID_SECTION', `${i + 1}번째 섹션: 본문이 너무 깁니다(50,000자 이하).`)
      if (seen.has(s.key)) fail(400, 'DUPLICATE_KEY', `key가 중복되었습니다: ${s.key}`)
      seen.add(s.key)
    })
    let created = 0
    let updated = 0
    for (const item of req.sections) {
      const key = item.key.trim()
      const existing = unit.sections.find((s) => (s.key ?? s.id) === key)
      if (existing) {
        Object.assign(existing, { title: item.title, kind: item.kind, body: item.body })
        updated += 1
      } else {
        unit.sections.push({ id: `${unit.id}-${key}`, key, title: item.title, kind: item.kind, body: item.body })
        created += 1
      }
    }
    addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'section.import', targetId: unit.id, request_id: requestId, after: { created, updated } })
    return { created, updated } satisfies ImportSectionsResult
  }),

  route('post', '/admin/units/:id/questions\\:import', [...ADMIN], async ({ db, user, params, body, requestId }) => {
    const unit = UNITS.find((u) => u.id === params.id) ?? fail(404, 'NOT_FOUND', '단원이 없습니다.')
    const input = await body<unknown>()
    if (!Array.isArray(input) || !input.length) return fail(400, 'INVALID_QUESTION', '문제 배열을 확인하세요.')
    const seen = new Set<string>()
    const questions: BankQuestion[] = input.map((q: any) => {
      if (!q || typeof q.question_id !== 'string' || !q.question_id.trim() || typeof q.prompt !== 'string' || !q.prompt.trim() || !['mcq', 'essay'].includes(q.question_type) || (q.difficulty != null && !['easy', 'medium', 'hard'].includes(q.difficulty)) || (q.is_active != null && typeof q.is_active !== 'boolean') || !Number.isFinite(q.max_score) || q.max_score <= 0 || (q.source_refs != null && !Array.isArray(q.source_refs))) return fail(400, 'INVALID_QUESTION', '문제 형식과 필수 항목을 확인하세요.')
      const id = q.question_id.trim()
      if (seen.has(id)) return fail(400, 'DUPLICATE_QUESTION_ID', '문제 ID가 중복되었습니다.')
      seen.add(id)
      if (QUESTION_BANK.some((item) => item.id === id)) return fail(409, 'QUESTION_ID_EXISTS', `이미 존재하는 문제 ID입니다: ${id}`)
      const base = { id, unitId: unit.id, prompt: q.prompt, difficulty: q.difficulty ?? undefined, isActive: q.is_active ?? true, sourceRefs: q.source_refs ?? [] }
      if (q.question_type === 'mcq') {
        if (!Array.isArray(q.choices) || q.choices.length < 2 || q.choices.some((c: unknown) => typeof c !== 'string' || !c.trim()) || !Number.isInteger(q.correct_choice) || q.correct_choice < 0 || q.correct_choice >= q.choices.length || !q.explanation || q.rubric != null || q.max_score !== 1) return fail(400, 'INVALID_QUESTION', '객관식 문제의 보기와 정답을 확인하세요.')
        return { ...base, questionType: 'mcq', choices: q.choices, correctChoice: q.correct_choice, explanation: q.explanation, maxScore: 1 }
      }
      if (q.choices != null || q.correct_choice != null || !Array.isArray(q.rubric) || !q.rubric.length || q.rubric.some((r: any) => !r.rubricId || !r.criterion || !(r.points > 0) || !Array.isArray(r.strict) || !r.strict.length) || new Set(q.rubric.map((r: any) => r.rubricId)).size !== q.rubric.length || Math.abs(q.rubric.reduce((sum: number, r: any) => sum + r.points, 0) - q.max_score) > 1e-9) return fail(400, 'INVALID_QUESTION', '서술형 채점 기준을 확인하세요.')
      return { ...base, questionType: 'essay', maxScore: q.max_score, rubric: q.rubric.map((r: any) => ({ ...r, lenient: r.lenient ?? r.strict, acceptedAnswer: r.acceptedAnswer ?? r.criterion })) }
    })
    QUESTION_BANK.push(...questions)
    addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'question.import', targetId: unit.id, request_id: requestId, after: { created: questions.length } })
    return { created: questions.length, updated: 0 }
  }),

  route('patch', '/admin/units/:id', [...ADMIN], async ({ db, user, params, body, requestId }) => {
    const u = UNITS.find((x) => x.id === params.id) ?? fail(404, 'NOT_FOUND', '단원이 없습니다.')
    const req = await body<{ title?: string; summary?: string }>()
    let o = db.units.find((x) => x.id === u.id)
    const before = { title: o?.title ?? u.title, summary: o?.summary ?? u.summary }
    if (!o) db.units.push((o = { id: u.id, title: u.title, summary: u.summary }))
    Object.assign(o, req)
    addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'unit.update', targetId: u.id, request_id: requestId, before, after: req })
    return { ...o, courseId: u.courseId, sortOrder: u.sortOrder, sectionCount: u.sections.length,
      docCount: db.contents.filter((c) => c.unitId === u.id).length,
      questionCount: QUESTION_BANK.filter((q) => q.unitId === u.id && q.isActive).length,
      isActive: u.isActive !== false } satisfies AdminUnit
  }),

  route('get', '/admin/contents', [...ADMIN], ({ db }) => {
    tickContents(db)
    return db.contents.map(({ processingUntil: _p, ...d }) => d)
  }, { latency: [80, 160] }),

  route('post', '/admin/contents', [...ADMIN], async ({ db, user, request, requestId }) => {
    const form = await request.formData()
    const file = form.get('file')
    const req = { unitId: String(form.get('unitId') ?? ''), title: String(form.get('title') ?? ''), fileName: file instanceof File ? file.name : '', size: file instanceof File ? file.size : 0 }
    const unit = UNITS.find((u) => u.id === req.unitId) ?? fail(400, 'INVALID_UNIT', '단원을 선택하세요.')
    if (!req.fileName?.trim()) fail(400, 'EMPTY_FILE', '파일명을 입력하세요.')
    if (!/\.(pdf|md|markdown)$/i.test(req.fileName)) fail(400, 'INVALID_CONTENT', '.pdf, .md, .markdown 파일만 올릴 수 있습니다.')
    if (req.size > 10 * 1024 * 1024) fail(400, 'INVALID_CONTENT', '파일은 10 MiB 이하여야 합니다.')
    const docId = 'doc-' + req.fileName.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
    const prev = db.contents.filter((c) => c.docId === docId)
    const version = prev.length ? Math.max(...prev.map((p) => p.version)) + 1 : 1
    const doc = {
      docId,
      fileName: req.fileName,
      title: req.title || req.fileName,
      courseId: unit.courseId,
      unitId: unit.id,
      unitTitle: unit.title,
      version,
      s3Key: `s3://lms-content-raw/${unit.courseId}/${docId}/v${version}${req.fileName.match(/\.[^.]+$/)?.[0] ?? ''}`,
      status: 'pending' as const,
      chunkCount: 0,
      attempts: 0,
      updatedAt: now(),
      processingUntil: Date.now() + 2000,
    }
    db.contents.unshift(doc)
    addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'content.upload', targetId: `${docId} v${version}`, request_id: requestId, after: { s3Key: doc.s3Key } })
    return doc
  }),

  route('post', '/admin/contents/:docId/reprocess', [...ADMIN], ({ db, user, params, requestId }) => {
    const doc = db.contents.find((c) => c.docId === params.docId) ?? fail(404, 'NOT_FOUND', '문서가 없습니다.')
    if (doc.status === 'pending' || doc.status === 'processing') fail(409, 'ALREADY_PROCESSING', '이미 처리 중인 문서입니다.')
    if (doc.status !== 'failed') fail(409, 'CONTENT_NOT_FAILED', '처리에 실패한 최신 버전만 재처리할 수 있습니다.')
    doc.status = 'processing'
    doc.attempts += 1
    doc.processingUntil = Date.now() + 4000
    doc.updatedAt = now()
    addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'content.reprocess', targetId: `${doc.docId} v${doc.version}`, request_id: requestId })
    return doc
  }),

  /* ---------- 하네스 규칙 ---------- */
  route('get', '/admin/harness/rules', [...ADMIN], ({ db }) => db.rules),

  route('patch', '/admin/harness/rules/:id', [...ADMIN], async ({ db, user, params, body, requestId }) => {
    const r = db.rules.find((x) => x.id === params.id) ?? fail(404, 'NOT_FOUND', '규칙이 없습니다.')
    const req = await body<UpdateRuleRequest>()
    const before = { enabled: r.enabled, threshold: r.threshold?.value, version: r.version }
    if (req.enabled !== undefined) r.enabled = req.enabled
    if (req.thresholdValue !== undefined) {
      if (!r.threshold) fail(400, 'NO_THRESHOLD', '기준값이 없는 규칙입니다.')
      r.threshold = { ...r.threshold!, value: req.thresholdValue }
    }
    // 기존 버전 행은 바꾸지 않고 새 버전(HARNESS_RULE_VERSIONS)을 추가한다. 다음 요청부터 새 버전이 적용된다
    r.version += 1
    r.updatedAt = now()
    r.updatedBy = user.name
    db.ruleVersions.push({ ruleId: r.id, version: r.version, stage: r.stage, name: r.name, description: r.description, enabled: r.enabled, threshold: r.threshold, updatedAt: r.updatedAt, updatedBy: user.name })
    addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'harness.rule.update', targetType: 'harness_rule', targetId: r.id, request_id: requestId, before, after: { enabled: r.enabled, threshold: r.threshold?.value, version: r.version } })
    return r
  }),

  route('get', '/admin/harness/rules/:id/versions', [...ADMIN], ({ db, params }) => {
    if (!db.rules.some((r) => r.id === params.id)) fail(404, 'NOT_FOUND', '규칙이 없습니다.')
    return db.ruleVersions.filter((v) => v.ruleId === params.id).sort((a, b) => b.version - a.version)
  }),

  route('get', '/admin/harness/review-queue', [...ADMIN], ({ db }) =>
    db.rules
      .filter((r) => r.confirmedFalsePositives >= 2)
      .map<RuleReviewItem>((r) => ({
        ruleId: r.id,
        ruleName: r.name,
        confirmedFalsePositives: r.confirmedFalsePositives,
        recentReports: db.blockReports
          .filter((b) => b.rule.id === r.id && b.status === 'false_positive')
          .slice(0, 5)
          .map((b) => ({ reportId: b.id, question: b.question, decidedAt: b.decision!.decidedAt })),
      })),
  ),

  route('get', '/admin/harness/incidents', [...ADMIN], ({ db }) => db.incidents),

  /* ---------- 모델·비용 ---------- */
  route('get', '/admin/models/settings', [...ADMIN], ({ db }) => db.modelSettings),

  route('put', '/admin/models/settings', [...ADMIN], async ({ db, user, body, requestId }) => {
    const req = await body<UpdateModelSettingsRequest>()
    const s = db.modelSettings
    const before = { features: s.features.map((f) => ({ ...f })), perLearnerDailyTokenLimit: s.perLearnerDailyTokenLimit }
    for (const f of req.features ?? []) {
      if (!s.availableModels.some((m) => m.id === f.model)) fail(400, 'UNKNOWN_MODEL', `LiteLLM에 등록되지 않은 모델: ${f.model}`)
      const row = s.features.find((x) => x.feature === f.feature)
      if (row) row.model = f.model
    }
    if (req.perLearnerDailyTokenLimit !== undefined) s.perLearnerDailyTokenLimit = req.perLearnerDailyTokenLimit
    s.configVersion += 1
    addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'model.settings.update', targetId: 'model_settings', request_id: requestId, before, after: { features: s.features, perLearnerDailyTokenLimit: s.perLearnerDailyTokenLimit, configVersion: s.configVersion } })
    return s
  }),

  /* ---------- 감사 로그·평가·트레이스 ---------- */
  route('get', '/admin/audit-logs', [...ADMIN], ({ db }) => db.audit.slice(0, 200)),

  route('get', '/admin/evals/dashboard', [...ADMIN], ({ db }) => {
    const done = db.appeals.filter((a) => a.decision)
    const changed = done.filter((a) => a.decision!.decisionScore !== a.originalScore).length
    const agree = done.filter((a) => a.aiReview && a.aiReview.suggestedScore === a.decision!.decisionScore).length
    return {
      runAt: '2026-12-16T09:00:00.000Z',
      rows: [
        { model: 'bedrock/claude-sonnet', provider: 'bedrock', promptVersion: 'tutor-v3', questions: 30, accuracy: 0.9, citationMatch: 0.87, avgLatencyMs: 2140, p95LatencyMs: 3820, avgInputTokens: 1850, avgOutputTokens: 310, costPer100Usd: 1.02, blockRate: 0.067 },
        { model: 'bedrock/claude-haiku', provider: 'bedrock', promptVersion: 'tutor-v3', questions: 30, accuracy: 0.8, citationMatch: 0.8, avgLatencyMs: 1180, p95LatencyMs: 2050, avgInputTokens: 1850, avgOutputTokens: 280, costPer100Usd: 0.33, blockRate: 0.067 },
        { model: 'openai/gpt-standard', provider: 'openai', promptVersion: 'tutor-v3', questions: 30, accuracy: 0.867, citationMatch: 0.83, avgLatencyMs: 1960, p95LatencyMs: 3410, avgInputTokens: 1790, avgOutputTokens: 295, costPer100Usd: 0.59, blockRate: 0.067 },
        { model: 'openai/gpt-mini', provider: 'openai', promptVersion: 'tutor-v3', questions: 30, accuracy: 0.767, citationMatch: 0.73, avgLatencyMs: 1020, p95LatencyMs: 1740, avgInputTokens: 1790, avgOutputTokens: 260, costPer100Usd: 0.1, blockRate: 0.1 },
      ],
      harness: { totalEvents: 20, accuracy: 0.8, undecidedRate: 0.1, falsePositiveRate: 0.1, missRate: 0.1, missedViolations: 1 },
      appeals: {
        processed: done.length,
        correctionRate: done.length ? changed / done.length : null,
        aiInstructorAgreement: done.length ? agree / done.length : null,
      },
    } satisfies EvalDashboard
  }),

  route('get', '/admin/traces', [...ADMIN], ({ db }) => db.traces.map(toTrace).map(({ events: _e, ...t }) => t)),
  route('get', '/admin/traces/:requestId', [...ADMIN], ({ db, params }) => {
    const t = db.traces.find((x) => x.request_id === params.requestId)
    return t ? toTrace(t) : fail(404, 'NOT_FOUND', '트레이스가 없습니다.')
  }),

  /* ---------- 시스템 상태 ---------- */
  route('get', '/admin/system/status', [...ADMIN], ({ db }) =>
    ({
      version: '0.1.0',
      imageTag: '3f9c2a1',
      gitCommit: '3f9c2a1e',
      deployedAt: '2026-12-17T02:10:00.000Z',
      configVersion: db.modelSettings.configVersion + db.rules.reduce((s, r) => s + r.version - 1, 0),
      services: [
        { name: 'web', replicas: { ready: 1, desired: 1 }, pods: [{ name: 'web-7d9f-x2k', node: 'ip-10-0-11-24', az: 'ap-northeast-2a', status: 'Running' }] },
        { name: 'api', replicas: { ready: 2, desired: 2 }, pods: [{ name: 'api-5c8b-a1q', node: 'ip-10-0-11-24', az: 'ap-northeast-2a', status: 'Running' }, { name: 'api-5c8b-m7z', node: 'ip-10-0-12-87', az: 'ap-northeast-2c', status: 'Running' }] },
        { name: 'mcp-learning', replicas: { ready: 1, desired: 1 }, pods: [{ name: 'mcp-6b4d-p0w', node: 'ip-10-0-12-87', az: 'ap-northeast-2c', status: 'Running' }] },
        { name: 'litellm', replicas: { ready: 1, desired: 1 }, pods: [{ name: 'litellm-84f-k3d', node: 'ip-10-0-11-24', az: 'ap-northeast-2a', status: 'Running' }] },
      ],
      links: [
        { label: 'Grafana 통합 대시보드', url: 'https://grafana.example.internal/d/lms-overview' },
        { label: 'CloudWatch 대시보드', url: 'https://console.aws.amazon.com/cloudwatch/home?region=ap-northeast-2#dashboards' },
        { label: 'Argo CD', url: 'https://argocd.example.internal/applications/lms' },
      ],
    }) satisfies SystemStatus,
  ),

  /* ---------- 비전 관제 ---------- */
  route('get', '/admin/vision/board', [...ADMIN], ({ db }) => {
    expireOverdueExams(db)
    return buildBoard(db)
  }, { latency: [60, 140] }),
]
