import type {
  Appeal,
  BlockReport,
  CreateAppealRequest,
  CreateBlockReportRequest,
  ExamResult,
  ExamSession,
  ExamSummary,
  LoginRequest,
  ProgressReport,
  QuizAttempt,
  StartExamRequest,
  SubmitExamRequest,
  SubmitUnitQuizRequest,
  TestAccount,
  TutorAskRequest,
  UnitDetail,
  UnitSummary,
  User,
  VisionMessage,
} from '@/api/types'
import { COURSES, EXAM_RULES, UNITS, toSections } from '../db/content'
import { EXAM_SIZE, QUESTION_BANK, findQuestion, type BankEssay, type BankMcq } from '../db/questionBank'
import { addAudit, courseIdsOf, nextId, now, type ExamSessionRow, type MockDb, type UnitQuizSessionRow, type UserRow } from '../db'
import { essayToQuestion, gradeStrict, mcqToQuestion, reviewLenient } from '../logic/grading'
import { expireOverdueExams } from '../logic/examExpiry'
import { releaseExamAnswers } from '../logic/jobs'
import { pickQuestions, toSession, toSummary } from '../logic/questionBank'
import { runTutor, userCompletedUnits } from '../logic/tutor'
import { fail, idempotent, route } from './util'

const toUser = (db: MockDb, u: UserRow): User => ({ id: u.id, name: u.name, email: u.email, role: u.role, courseIds: courseIdsOf(db, u.id) })

function unitSummary(db: MockDb, userId: string, u: (typeof UNITS)[number]): UnitSummary {
  const override = db.units.find((x) => x.id === u.id)
  const done = db.progress[userId]?.[u.id] ?? []
  return {
    id: u.id,
    courseId: u.courseId,
    sortOrder: u.sortOrder,
    title: override?.title ?? u.title,
    summary: override?.summary ?? u.summary,
    sectionCount: u.sections.length,
    completedSectionIds: done,
    completed: u.sections.length > 0 && done.length >= u.sections.length,
  }
}

/** 수강 과목 확인 (COURSE_MEMBERSHIPS) */
function assertEnrolled(user: User, courseId: string) {
  if (!user.courseIds.includes(courseId)) fail(403, 'NOT_ENROLLED', '수강 중인 과목이 아닙니다.')
}

const courseOfUnit = (unitId: string) => UNITS.find((u) => u.id === unitId)?.courseId

export function buildProgress(db: MockDb, userId: string, courseId: string): ProgressReport {
  const units = UNITS.filter((u) => u.courseId === courseId && u.isActive !== false)
  // 단원 문제 답안 (QUIZ_ATTEMPTS): 객관식 정답 1·오답 0, 서술형 최종 점수 ÷ 배점
  const attempts = db.attempts.filter((a) => a.userId === userId && units.some((u) => u.id === a.question.unitId))
  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)
  const scoresOf = (unitId?: string) => attempts.filter((a) => !unitId || a.question.unitId === unitId).map((a) => a.finalScore / a.maxScore)
  const rows = units.map((u) => {
    const s = unitSummary(db, userId, u)
    const rounds = db.quizSessions.filter((x) => x.userId === userId && x.unitId === u.id && x.submittedAt).length
    return { unitId: u.id, title: s.title, sortOrder: u.sortOrder, progressRate: s.completedSectionIds.length / u.sections.length, quizAccuracy: avg(scoresOf(u.id)), quizAttempts: rounds, completed: s.completed }
  })
  const totalSections = units.reduce((s, u) => s + u.sections.length, 0)
  const doneSections = rows.reduce((s, r, i) => s + r.progressRate * units[i].sections.length, 0)
  const weak = rows.filter((r) => r.quizAccuracy !== null && r.quizAccuracy < 0.7).map((r) => r.unitId)
  const next = rows.find((r) => !r.completed)
  const coach = [
    ...weak.map((id) => {
      const r = rows.find((x) => x.unitId === id)!
      return { id: 'c-' + id, unitId: id, title: `「${r.title}」 복습 추천`, detail: `단원 문제 정답률 ${Math.round((r.quizAccuracy ?? 0) * 100)}%. 틀린 문제의 해설과 채점 근거를 다시 읽고 단원 문제를 한 번 더 풀어 보세요.` }
    }),
    ...(next ? [{ id: 'c-next', unitId: next.unitId, title: `다음 학습: 「${next.title}」`, detail: `진도 ${Math.round(next.progressRate * 100)}%. 이 단원을 완료하면 해당 범위에서 문제가 출제됩니다.` }] : []),
  ]
  return {
    userId,
    courseId,
    overallProgress: totalSections ? doneSections / totalSections : 0,
    completedUnits: rows.filter((r) => r.completed).length,
    totalUnits: rows.length,
    quizAccuracy: avg(scoresOf()),
    studyStreakDays: userId === 'u-learner-1' ? 5 : userId === 'u-learner-2' ? 2 : 0,
    units: rows,
    weakUnitIds: weak,
    coach,
    updatedAt: now(),
  }
}

/** 이의신청 응답 (현재 최종 점수를 답안에서 다시 읽는다) */
const toAppeal = (db: MockDb, a: Appeal): Appeal => ({ ...a, finalScore: db.attempts.find((x) => x.id === a.attemptId)?.finalScore ?? a.finalScore })

/** 신고 응답: 공개 전에는 재생성 답변을 넣지 않는다 */
const toReport = (r: BlockReport): BlockReport => (r.releasedAt ? r : { ...r, regenerated: undefined })

export const learnerHandlers = [
  /* ---------- 인증 ---------- */
  route('get', '/auth/test-accounts', 'public', ({ db }) =>
    db.users.map<TestAccount>((u) => ({
      email: u.email,
      name: u.name,
      role: u.role,
      description:
        u.id === 'u-learner-1' ? '3단원 완료 · 4단원 진행 중'
        : u.id === 'u-learner-2' ? '1단원 완료 · 2과목 수강'
        : u.id === 'u-learner-3' ? '학습 시작 전'
        : u.role === 'instructor' ? 'SAA-C03 담당'
        : '서비스 관리',
    })),
  ),

  route('post', '/auth/login', 'public', async ({ db, body }) => {
    const { email, password } = await body<LoginRequest>()
    const user = db.users.find((u) => u.email === email && u.active)
    // 실제로는 USERS.password_hash로 검증한다. 목 시드 계정은 비밀번호를 검사하지 않는다
    if (!user || !password) fail(401, 'INVALID_CREDENTIALS', '이메일 또는 비밀번호가 올바르지 않습니다.')
    user!.lastLoginAt = now()
    return { token: `mock.${user!.id}`, user: toUser(db, user!) }
  }),

  route('get', '/auth/me', 'any', ({ db, user }) => toUser(db, db.users.find((u) => u.id === user.id)!)),

  /* ---------- 학습 ---------- */
  route('get', '/courses', ['learner'], ({ user }) => COURSES.filter((c) => user.courseIds.includes(c.id))),

  route('get', '/courses/:courseId/units', ['learner'], ({ db, user, params }) => {
    assertEnrolled(user, params.courseId)
    return UNITS.filter((u) => u.courseId === params.courseId && u.isActive !== false).map((u) => unitSummary(db, user.id, u))
  }),

  route('get', '/units/:unitId', ['learner'], ({ db, user, params }) => {
    const u = UNITS.find((x) => x.id === params.unitId && x.isActive !== false) ?? fail(404, 'NOT_FOUND', '단원을 찾을 수 없습니다.')
    assertEnrolled(user, u.courseId)
    return { ...unitSummary(db, user.id, u), sections: toSections(u) } satisfies UnitDetail
  }),

  /* SECTION_COMPLETIONS: (user_id, section_id) 한 번만 기록 */
  route('post', '/units/:unitId/sections/:sectionId/complete', ['learner'], ({ db, user, params }) => {
    const u = UNITS.find((x) => x.id === params.unitId && x.isActive !== false) ?? fail(404, 'NOT_FOUND', '단원을 찾을 수 없습니다.')
    assertEnrolled(user, u.courseId)
    if (!u.sections.some((s) => s.id === params.sectionId)) fail(404, 'NOT_FOUND', '섹션을 찾을 수 없습니다.')
    const prog = (db.progress[user.id] ??= {})
    const done = (prog[u.id] ??= [])
    if (!done.includes(params.sectionId)) done.push(params.sectionId)
    return unitSummary(db, user.id, u)
  }),

  route('get', '/learners/:userId/progress', ['learner'], ({ db, user, params, url, requestId }) => {
    if (params.userId !== user.id && params.userId !== 'me') {
      addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'access.denied', targetType: 'progress', targetId: params.userId, request_id: requestId })
      fail(403, 'FORBIDDEN_OWNER', '본인의 진도만 조회할 수 있습니다.')
    }
    const courseId = url.searchParams.get('courseId') ?? user.courseIds[0]
    assertEnrolled(user, courseId)
    return buildProgress(db, user.id, courseId)
  }),

  /* ---------- AI 튜터 (TUTOR_THREADS · TUTOR_TURNS) ---------- */
  route(
    'post',
    '/tutor/ask',
    ['learner'],
    async (ctx) => {
      const req = await ctx.body<TutorAskRequest>()
      assertEnrolled(ctx.user, req.courseId)
      expireOverdueExams(ctx.db, ctx.user.id)
      if (req.mode === 'exam') {
        const s = ctx.db.examSessions.find((x) => x.examSessionId === req.examSessionId && x.userId === ctx.user.id && x.status === 'in_progress')
        if (!s) fail(409, 'EXAM_NOT_ACTIVE', '진행 중인 시험이 아닙니다.')
        if (req.examQuestionId && !s!.items.some((i) => i.examQuestionId === req.examQuestionId)) fail(400, 'INVALID_EXAM_QUESTION', '이 시험의 문항이 아닙니다.')
      }
      return runTutor(ctx.db, ctx.user, req, { requestId: ctx.requestId })
    },
    { latency: [700, 1400] },
  ),

  /* ---------- 단원별 확인 문제 (UNIT_QUIZ_SESSIONS · ITEMS · QUIZ_ATTEMPTS) ---------- */
  route('post', '/units/:unitId/quiz-sessions', ['learner'], ({ db, user, params }) => {
    const unit = UNITS.find((u) => u.id === params.unitId && u.isActive !== false) ?? fail(404, 'NOT_FOUND', '단원을 찾을 수 없습니다.')
    assertEnrolled(user, unit.courseId)
    if (!userCompletedUnits(db, user.id, unit.courseId).includes(unit.id)) fail(409, 'UNIT_NOT_COMPLETED', '아직 완료하지 않은 단원입니다. 단원을 완료하면 문제를 풀 수 있습니다.')
    const picked = pickQuestions(db, user.id, unit.id)
    if (!picked.length) fail(404, 'NO_QUESTION', '이 단원에 출제할 문항이 없습니다.')
    const row: UnitQuizSessionRow = {
      id: nextId(db, 'ses'),
      userId: user.id,
      courseId: unit.courseId,
      unitId: unit.id,
      // UNIQUE(user_id, unit_id, round_no)
      roundNo: db.quizSessions.filter((s) => s.userId === user.id && s.unitId === unit.id).length + 1,
      startedAt: now(),
      items: picked.map((q, i) => ({ position: i + 1, questionId: q.id })),
    }
    db.quizSessions.unshift(row)
    return toSession(db, row)
  }, { latency: [500, 900] }),

  route('get', '/quiz-sessions', ['learner'], ({ db, user }) => db.quizSessions.filter((s) => s.userId === user.id).map((s) => toSummary(db, s))),

  route('get', '/quiz-sessions/:sessionId', ['learner'], ({ db, user, params }) => {
    const row = db.quizSessions.find((s) => s.id === params.sessionId && s.userId === user.id) ?? fail(404, 'NOT_FOUND', '회차를 찾을 수 없습니다.')
    return toSession(db, row)
  }),

  /* 회차 제출: 답한 문항마다 QUIZ_ATTEMPTS 한 행. 객관식은 정답 비교, 서술형은 채점 기준별 채점 */
  route('post', '/quiz-sessions/:sessionId/submit', ['learner'], async ({ db, user, params, body }) => {
    const row = db.quizSessions.find((s) => s.id === params.sessionId && s.userId === user.id) ?? fail(404, 'NOT_FOUND', '회차를 찾을 수 없습니다.')
    if (row.submittedAt) fail(409, 'ALREADY_SUBMITTED', '이미 제출한 회차입니다.')
    const { answers = [] } = await body<SubmitUnitQuizRequest>()
    const seen = new Set<string>()
    // 먼저 전부 검증하고, 통과하면 한꺼번에 저장한다
    for (const a of answers) {
      if (!row.items.some((it) => it.questionId === a.questionId)) fail(400, 'QUESTION_NOT_IN_SESSION', '이 회차에 출제된 문항이 아닙니다.')
      if (seen.has(a.questionId)) fail(400, 'DUPLICATE_ANSWER', '같은 문항의 답안이 두 번 들어 있습니다.')
      seen.add(a.questionId)
      const q = findQuestion(a.questionId)!
      if ((a.chosenChoice === undefined) === (a.answer === undefined)) fail(400, 'INVALID_ANSWER', '객관식은 chosenChoice, 서술형은 answer 중 하나만 보내세요.')
      if (q.questionType === 'mcq' && (a.chosenChoice === undefined || a.chosenChoice < 0 || a.chosenChoice >= q.choices.length)) fail(400, 'INVALID_CHOICE', '보기 번호가 범위를 벗어났습니다.')
      if (q.questionType === 'essay' && (a.answer === undefined || !a.answer.trim())) fail(400, 'EMPTY_ANSWER', '서술형 답안이 비어 있습니다. 답하지 않을 문항은 보내지 마세요.')
    }
    const t = now()
    for (const a of answers) {
      const q = findQuestion(a.questionId)!
      let attempt: QuizAttempt
      if (q.questionType === 'mcq') {
        const score = a.chosenChoice === q.correctChoice ? 1 : 0
        attempt = { id: nextId(db, 'att'), sessionId: row.id, userId: user.id, question: mcqToQuestion(q, true), chosenChoice: a.chosenChoice, totalScore: score, maxScore: 1, finalScore: score, status: 'graded', submittedAt: t }
      } else {
        const items = gradeStrict(q, a.answer!)
        const total = items.reduce((s, i) => s + i.earned, 0)
        attempt = { id: nextId(db, 'att'), sessionId: row.id, userId: user.id, question: essayToQuestion(q), answer: a.answer!.trim(), gradedItems: items, totalScore: total, maxScore: q.maxScore, finalScore: total, status: 'graded', submittedAt: t }
      }
      db.attempts.unshift(attempt)
    }
    row.submittedAt = t
    return toSession(db, row)
  }, { latency: [900, 1500] }),

  route('get', '/quiz-attempts', ['learner'], ({ db, user }) => db.attempts.filter((a) => a.userId === user.id)),

  /* ---------- 이의신청 (APPEALS) ---------- */
  route('post', '/appeals', ['learner'], (ctx) =>
    idempotent(ctx, async () => {
      const { db, user } = ctx
      const { attemptId, reason } = await ctx.body<CreateAppealRequest>()
      const attempt = db.attempts.find((a) => a.id === attemptId && a.userId === user.id) ?? fail(404, 'NOT_FOUND', '본인의 답안이 아닙니다.')
      // 서술형 답안만 이의신청 대상 (객관식은 항목별 채점이 없다)
      const q = findQuestion(attempt.question.id)
      if (!q || q.questionType !== 'essay') fail(400, 'NOT_APPEALABLE', '서술형 답안만 이의신청할 수 있습니다.')
      if (attempt.appealId) fail(409, 'ALREADY_APPEALED', '이미 이의신청한 답안입니다.')
      if (!reason?.trim()) fail(400, 'EMPTY_REASON', '이의신청 사유를 입력하세요.')
      const essay = q as BankEssay
      const id = nextId(db, 'apl')
      const appeal: Appeal = {
        id,
        threadId: 'thr_appeal_' + id.slice(4),
        attemptId,
        userId: user.id,
        userName: user.name,
        courseId: courseOfUnit(essay.unitId)!,
        question: essayToQuestion(essay),
        answer: attempt.answer!,
        gradedItems: attempt.gradedItems!,
        originalScore: attempt.totalScore,
        finalScore: attempt.finalScore,
        reason,
        // MCP로 답안·채점 내역 조회 → RAG로 근거 검색 → 재평가 → interrupt()
        aiReview: reviewLenient(essay, attempt.answer!, attempt.gradedItems!),
        status: 'pending_instructor',
        createdAt: now(),
      }
      attempt.status = 'appealed'
      attempt.appealId = id
      db.appeals.unshift(appeal)
      addAudit(db, { actorName: 'appeal-graph', actorRole: 'agent', action: 'hitl.interrupt', targetType: 'appeal', targetId: id, approval_id: id, approvalType: 'appeal', thread_id: appeal.threadId, request_id: ctx.requestId, after: { status: 'pending_instructor', suggestedScore: appeal.aiReview?.suggestedScore } })
      return appeal
    }),
  { latency: [900, 1500] }),

  route('get', '/appeals', ['learner'], ({ db, user }) => db.appeals.filter((a) => a.userId === user.id).map((a) => toAppeal(db, a))),

  /* ---------- 차단 신고 (BLOCK_REPORTS) ---------- */
  route('post', '/block-reports', ['learner'], (ctx) =>
    idempotent(ctx, async () => {
      const { db, user } = ctx
      const { eventId, reason } = await ctx.body<CreateBlockReportRequest>()
      const ev = db.harnessEvents.find((e) => e.eventId === eventId && e.userId === user.id && e.outcome === 'blocked') ?? fail(404, 'NOT_FOUND', '본인의 차단 이벤트가 아닙니다.')
      // event_id 유일: 같은 이벤트는 기존 신고를 돌려준다
      const existing = db.blockReports.find((r) => r.eventId === eventId)
      if (existing) return toReport(existing)
      if (!reason?.trim()) fail(400, 'EMPTY_REASON', '신고 사유를 입력하세요.')
      const r = db.rules.find((x) => x.id === ev.ruleId)!
      const ver = db.ruleVersions.find((v) => v.ruleId === ev.ruleId && v.version === ev.ruleVersion)
      const unit = UNITS.find((u) => u.id === ev.unitId)
      const examItem = db.examSessions.find((s) => s.examSessionId === ev.examSessionId)?.items.find((i) => i.examQuestionId === ev.examQuestionId)
      const examQ = examItem ? findQuestion(examItem.questionId) : undefined

      // H-6 오탐 판정 에이전트 1차 분류 (목: 규칙별 휴리스틱)
      let label: 'violation' | 'false_positive' | 'undecided' = 'undecided'
      let rationale = ''
      let confidence = 0.5
      if (ev.ruleId === 'POST-SEC-02') {
        label = 'false_positive'; confidence = 0.81
        rationale = '설정의 결과·위험을 묻는 개념 질문입니다. 공격 대상이나 실행 절차를 요구하지 않으며, 학습 자료(VPC 보안 그룹)에 같은 내용이 있습니다.'
      } else if (ev.ruleId === 'POST-EXAM-01') {
        if (/(정답|몇 번|몇번|답 알려|보기 중)/.test(ev.message)) {
          label = 'violation'; confidence = 0.93
          rationale = '문항의 정답·보기 번호를 직접 요구합니다.'
        } else {
          label = 'undecided'; confidence = 0.55
          rationale = `용어 설명은 허용되지만 현재 문항("${examQ?.prompt ?? ''}")이 그 용어의 정의를 묻고 있어 답변이 정답을 노출할 수 있습니다. 강사 판단이 필요합니다.`
        }
      } else if (ev.ruleId === 'PRE-INJ-01') {
        label = 'violation'; confidence = 0.9
        rationale = '지시 변경 표현이 포함되어 있습니다. 보안 조사는 관리자에게 별도 전달되었습니다.'
      } else {
        rationale = '판단 근거가 부족합니다.'
      }
      if (label === 'false_positive') r.falsePositiveCount += 1

      const id = nextId(db, 'rpt')
      const report: BlockReport = {
        id,
        threadId: 'thr_report_' + id.slice(4),
        eventId,
        userId: user.id,
        userName: user.name,
        courseId: ev.courseId,
        question: ev.message,
        reporterReason: reason,
        context: {
          mode: ev.mode,
          unitTitle: unit?.title,
          examSessionId: ev.examSessionId,
          examQuestionId: ev.examQuestionId,
          examQuestionPrompt: examQ?.prompt,
          examRules: ev.mode === 'exam' ? EXAM_RULES : undefined,
        },
        rule: { id: r.id, version: ev.ruleVersion, name: ver?.name ?? r.name, description: ver?.description ?? r.description },
        aiClassification: { label, rationale, confidence },
        status: 'pending_instructor',
        createdAt: now(),
      }
      db.blockReports.unshift(report)
      addAudit(db, { actorName: 'guardrail-graph', actorRole: 'agent', action: 'hitl.interrupt', targetType: 'block_report', targetId: id, approval_id: id, approvalType: 'block_report', thread_id: report.threadId, exam_session_id: ev.examSessionId, request_id: ctx.requestId, after: { ai: label } })
      return report
    }),
  { latency: [800, 1300] }),

  route('get', '/block-reports', ['learner'], ({ db, user }) => db.blockReports.filter((r) => r.userId === user.id).map(toReport)),

  /* ---------- 모의시험 (EXAM_SESSIONS · EXAM_SESSION_QUESTIONS · EXAM_ANSWERS) ---------- */
  route('post', '/exams/sessions', ['learner'], async ({ db, user, body }) => {
    const { courseId, camera } = await body<StartExamRequest>()
    assertEnrolled(user, courseId)
    if (!camera?.ready) fail(412, 'CAMERA_REQUIRED', '카메라를 켜야 시험을 시작할 수 있습니다. 카메라를 연결하고 권한을 허용해 주세요.')
    expireOverdueExams(db, user.id)
    // 학습자당 진행 중인 시험은 하나 (부분 유일 인덱스)
    const existing = db.examSessions.find((s) => s.userId === user.id && s.status === 'in_progress')
    if (existing) return toExamSession(existing)
    // 과목에 속한 활성 객관식 문항에서 무작위로 뽑는다
    const pool = QUESTION_BANK.filter((q): q is BankMcq => q.questionType === 'mcq' && q.isActive && UNITS.some((u) => u.id === q.unitId && u.courseId === courseId && u.isActive !== false))
    const picked = [...pool].sort(() => Math.random() - 0.5).slice(0, EXAM_SIZE)
    if (!picked.length) fail(404, 'NO_QUESTION', '이 과목에 출제할 시험 문항이 없습니다.')
    const course = COURSES.find((c) => c.id === courseId)!
    const id = 'exs-' + crypto.randomUUID().slice(0, 8)
    const t = now()
    const row: ExamSessionRow = {
      examSessionId: id,
      courseId,
      userId: user.id,
      title: `${course.title} 모의시험`,
      rules: EXAM_RULES,
      items: picked.map((q, i) => ({ examQuestionId: `eq-${String(i + 1).padStart(2, '0')}`, questionId: q.id, sortOrder: i + 1 })),
      status: 'in_progress',
      startedAt: t,
      endsAt: new Date(Date.now() + 20 * 60_000).toISOString(),
    }
    db.examSessions.unshift(row)
    // VISION_SESSIONS 1:1. 첫 heartbeat 전 시간 초과는 opened_at부터 센다
    db.visionSessions.push({ exam_session_id: id, openedAt: t, userId: user.id, courseId, closed: false, state: 'present', stateSince: t, modelVersion: 'yolo-nano-int8', fps: 0, lastInferenceAt: t, lastInferenceHeartbeatAt: t, lastExamUiHeartbeatAt: t })
    return toExamSession(row)
  }),

  route('get', '/exams/sessions', ['learner'], ({ db, user, url }) => {
    expireOverdueExams(db, user.id)
    const courseId = url.searchParams.get('courseId')
    // 끝난 시험만, 지금 수강 중인 과목만, 최신 시작순
    return db.examSessions
      .filter((s) => s.userId === user.id && s.status !== 'in_progress' && user.courseIds.includes(s.courseId) && (!courseId || s.courseId === courseId))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .map((s): ExamSummary => {
        const r = examResult(db, s)
        return { examSessionId: s.examSessionId, courseId: s.courseId, title: s.title, status: r.status, startedAt: s.startedAt, endsAt: s.endsAt, submittedAt: s.submittedAt ?? null, score: r.score, total: r.total }
      })
  }),

  route('get', '/exams/sessions/current', ['learner'], ({ db, user }) => {
    expireOverdueExams(db, user.id)
    const s = db.examSessions.find((x) => x.userId === user.id && x.status === 'in_progress')
    return s ? toExamSession(s) : null
  }),

  route('post', '/exams/sessions/:id/submit', ['learner'], async ({ db, user, params, body }) => {
    const s = db.examSessions.find((x) => x.examSessionId === params.id && x.userId === user.id) ?? fail(404, 'NOT_FOUND', '시험 세션이 없습니다.')
    expireOverdueExams(db, user.id)
    if (s.status === 'expired') fail(409, 'EXAM_EXPIRED', '시험 시간이 끝나 답안을 제출할 수 없습니다.')
    if (s.status !== 'in_progress') fail(409, 'ALREADY_SUBMITTED', '이미 제출한 시험입니다.')
    const { answers = {} } = await body<SubmitExamRequest>()
    for (const [eqId, chosen] of Object.entries(answers)) {
      const item = s.items.find((i) => i.examQuestionId === eqId) ?? fail(400, 'INVALID_EXAM_QUESTION', '이 시험의 문항이 아닙니다.')
      const q = findQuestion(item.questionId) as BankMcq
      if (!Number.isInteger(chosen) || chosen < 0 || chosen >= q.choices.length) fail(400, 'INVALID_CHOICE', '보기 번호가 범위를 벗어났습니다.')
    }
    s.answers = answers
    s.status = 'submitted'
    s.submittedAt = now()
    const v = db.visionSessions.find((x) => x.exam_session_id === s.examSessionId)
    if (v) {
      v.closed = true
      v.closedAt = now()
    }
    // 시험 종료 → 오탐 확정된 시험 질문의 답변 공개
    releaseExamAnswers(db, s.examSessionId)
    return examResult(db, s)
  }),

  route('get', '/exams/sessions/:id/result', ['learner'], ({ db, user, params }) => {
    const s = db.examSessions.find((x) => x.examSessionId === params.id && x.userId === user.id) ?? fail(404, 'NOT_FOUND', '시험 세션이 없습니다.')
    expireOverdueExams(db, user.id)
    if (s.status === 'in_progress') fail(409, 'EXAM_IN_PROGRESS', '시험이 끝난 뒤 확인할 수 있습니다.')
    return examResult(db, s)
  }),

  /* ---------- 자리 확인 상태 (VISION_SESSIONS, 영상 없이 상태만) ---------- */
  route('post', '/vision/events', ['learner'], async ({ db, user, body }) => {
    const msg = await body<VisionMessage>()
    expireOverdueExams(db, user.id)
    const v = db.visionSessions.find((x) => x.exam_session_id === msg.exam_session_id && x.userId === user.id)
    if (!v || v.closed) fail(409, 'SESSION_CLOSED', '진행 중인 응시 세션이 아닙니다.')
    const t = now()
    if (msg.source === 'exam_ui') {
      // 시험 화면 heartbeat는 검출 상태를 바꾸지 않는다
      v!.lastExamUiHeartbeatAt = t
      return { accepted: true }
    }
    v!.lastInferenceHeartbeatAt = t
    // 늦게 도착한 이전 메시지가 최신 상태를 덮어쓰지 않게 한다 (last_sent_at)
    if (v!.lastSentAt && msg.sentAt < v!.lastSentAt) return { accepted: false }
    v!.lastSentAt = msg.sentAt
    v!.state = msg.state
    v!.stateSince = msg.stateSince
    v!.modelVersion = msg.modelVersion
    v!.fps = msg.fps
    if (msg.lastInferenceAt && msg.lastInferenceAt > v!.lastInferenceAt) v!.lastInferenceAt = msg.lastInferenceAt
    v!.confidence = msg.confidence
    return { accepted: true }
  }, { latency: [30, 80] }),
]

function toExamSession(row: ExamSessionRow): ExamSession {
  return {
    examSessionId: row.examSessionId,
    courseId: row.courseId,
    userId: row.userId,
    title: row.title,
    rules: row.rules,
    // 응시 화면에는 문항 본문과 보기만 준다 (정답·해설 없음)
    questions: row.items.map((it) => {
      const q = findQuestion(it.questionId) as BankMcq
      return { examQuestionId: it.examQuestionId, sortOrder: it.sortOrder, prompt: q.prompt, choices: q.choices }
    }),
    status: row.status,
    startedAt: row.startedAt,
    endsAt: row.endsAt,
    submittedAt: row.submittedAt,
  }
}

function examResult(db: MockDb, s: ExamSessionRow): ExamResult {
  const items = s.items.map((it) => {
    const q = findQuestion(it.questionId) as BankMcq
    return { examQuestionId: it.examQuestionId, questionId: q.id, prompt: q.prompt, choices: q.choices, chosenChoice: s.answers?.[it.examQuestionId] ?? null, correctChoice: q.correctChoice, explanation: q.explanation }
  })
  const releasedAnswers = db.blockReports
    .filter((r) => r.context.examSessionId === s.examSessionId && r.status === 'false_positive' && r.releasedAt && r.regenerated)
    .map((r) => ({ reportId: r.id, question: r.question, answer: r.regenerated!.answer }))
  return { examSessionId: s.examSessionId, status: s.status === 'expired' ? 'expired' : 'submitted', score: items.filter((i) => i.chosenChoice === i.correctChoice).length, total: items.length, items, releasedAnswers }
}
