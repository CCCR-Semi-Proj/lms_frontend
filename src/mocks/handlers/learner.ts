import type {
  Appeal,
  BlockReport,
  CreateAppealRequest,
  CreateBlockReportRequest,
  ExamResult,
  ExamSession,
  LoginRequest,
  ProgressReport,
  QuizAttempt,
  QuizSetSummary,
  SubmitQuizSetRequest,
  StartExamRequest,
  SubmitExamRequest,
  TestAccount,
  TutorAskRequest,
  UnitDetail,
  UnitSummary,
  User,
  VisionMessage,
} from '@/api/types'
import { COURSES, EXAM_QUESTIONS, EXAM_RULES, UNITS } from '../db/content'
import { ESSAY_QUESTIONS } from '../db/questionBank'
import { findQuestion, pickSet, toQuizSet } from '../logic/questionBank'
import { addAudit, nextId, now, type MockDb, type QuizSetRow } from '../db'
import { essayToQuestion, gradeStrict, reviewLenient } from '../logic/grading'
import { runTutor, userCompletedUnits } from '../logic/tutor'
import { fail, idempotent, route } from './util'

const toUser = (u: MockDb['users'][number]): User => ({ id: u.id, name: u.name, email: u.email, role: u.role, courseIds: u.courseIds })

function unitSummary(db: MockDb, userId: string, u: (typeof UNITS)[number]): UnitSummary {
  const override = db.units.find((x) => x.id === u.id)
  const done = db.progress[userId]?.[u.id] ?? []
  return {
    id: u.id,
    courseId: u.courseId,
    order: u.order,
    title: override?.title ?? u.title,
    summary: override?.summary ?? u.summary,
    sectionCount: u.sections.length,
    completedSectionIds: done,
    completed: done.length >= u.sections.length,
  }
}

function assertEnrolled(user: User, courseId: string) {
  if (!user.courseIds.includes(courseId)) fail(403, 'NOT_ENROLLED', '수강 중인 과목이 아닙니다.')
}

export function buildProgress(db: MockDb, userId: string, courseId: string): ProgressReport {
  const units = UNITS.filter((u) => u.courseId === courseId)
  const attempts = db.attempts.filter((a) => a.userId === userId && a.question.courseId === courseId)
  const sets = db.quizSets.filter((s) => s.userId === userId && s.courseId === courseId && s.status === 'submitted')
  /** 채점 단위 하나당 0~1 점수: 객관식은 정답 1/오답 0, 서술형은 최종 점수 ÷ 배점 */
  const scoresOf = (unitId?: string) => [
    ...sets.filter((s) => !unitId || s.unitId === unitId).flatMap((s) => (s.choiceResults ?? []).map((r) => (r.correct ? 1 : 0))),
    ...attempts.filter((a) => !unitId || a.question.unitId === unitId).map((a) => a.finalScore / a.maxScore),
  ]
  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)
  const rows = units.map((u) => {
    const s = unitSummary(db, userId, u)
    const solved = sets.filter((x) => x.unitId === u.id).length + attempts.filter((a) => a.question.unitId === u.id && !a.setId).length
    return { unitId: u.id, title: s.title, order: u.order, progressRate: s.completedSectionIds.length / u.sections.length, quizAccuracy: avg(scoresOf(u.id)), quizAttempts: solved, completed: s.completed }
  })
  const totalSections = units.reduce((s, u) => s + u.sections.length, 0)
  const doneSections = rows.reduce((s, r, i) => s + r.progressRate * units[i].sections.length, 0)
  const withQuiz = avg(scoresOf())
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
    quizAccuracy: withQuiz,
    studyStreakDays: userId === 'u-learner-1' ? 5 : userId === 'u-learner-2' ? 2 : 0,
    units: rows,
    weakUnitIds: weak,
    coach,
    updatedAt: now(),
  }
}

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
    if (!user || !password) fail(401, 'INVALID_CREDENTIALS', '이메일 또는 비밀번호가 올바르지 않습니다.')
    user!.lastLoginAt = now()
    return { token: `mock.${user!.id}`, user: toUser(user!) }
  }),

  route('get', '/auth/me', 'any', ({ user }) => toUser(user)),

  /* ---------- 학습 ---------- */
  route('get', '/courses', ['learner'], ({ user }) => COURSES.filter((c) => user.courseIds.includes(c.id))),

  route('get', '/courses/:courseId/units', ['learner'], ({ db, user, params }) => {
    assertEnrolled(user, params.courseId)
    return UNITS.filter((u) => u.courseId === params.courseId).map((u) => unitSummary(db, user.id, u))
  }),

  route('get', '/units/:unitId', ['learner'], ({ db, user, params }) => {
    const u = UNITS.find((x) => x.id === params.unitId) ?? fail(404, 'NOT_FOUND', '단원을 찾을 수 없습니다.')
    assertEnrolled(user, u.courseId)
    return { ...unitSummary(db, user.id, u), sections: u.sections } satisfies UnitDetail
  }),

  route('post', '/units/:unitId/sections/:sectionId/complete', ['learner'], ({ db, user, params }) => {
    const u = UNITS.find((x) => x.id === params.unitId) ?? fail(404, 'NOT_FOUND', '단원을 찾을 수 없습니다.')
    assertEnrolled(user, u.courseId)
    if (!u.sections.some((s) => s.id === params.sectionId)) fail(404, 'NOT_FOUND', '섹션을 찾을 수 없습니다.')
    const prog = (db.progress[user.id] ??= {})
    const done = (prog[u.id] ??= [])
    if (!done.includes(params.sectionId)) done.push(params.sectionId)
    return unitSummary(db, user.id, u)
  }),

  route('get', '/learners/:userId/progress', ['learner'], ({ db, user, params, url }) => {
    if (params.userId !== user.id && params.userId !== 'me') {
      addAudit(db, { actorId: user.id, actorName: user.name, actorRole: user.role, action: 'access.denied', target: `progress:${params.userId}` })
      fail(403, 'FORBIDDEN_OWNER', '본인의 진도만 조회할 수 있습니다.')
    }
    const courseId = url.searchParams.get('courseId') ?? user.courseIds[0]
    assertEnrolled(user, courseId)
    return buildProgress(db, user.id, courseId)
  }),

  /* ---------- AI 튜터 ---------- */
  route(
    'post',
    '/tutor/ask',
    ['learner'],
    async (ctx) => {
      const req = await ctx.body<TutorAskRequest>()
      assertEnrolled(ctx.user, req.courseId)
      if (req.mode === 'exam') {
        const s = ctx.db.examSessions.find((x) => x.examSessionId === req.examSessionId && x.userId === ctx.user.id && x.status === 'in_progress')
        if (!s) fail(409, 'EXAM_NOT_ACTIVE', '진행 중인 시험이 아닙니다.')
      }
      return runTutor(ctx.db, ctx.user, req, { requestId: ctx.requestId })
    },
    { latency: [700, 1400] },
  ),

  /* ---------- 단원 문제 풀기 ---------- */
  /* ---------- 단원 문제 풀기: 문제은행 20문제 세트 ---------- */
  route('post', '/units/:unitId/quiz-sets', ['learner'], ({ db, user, params }) => {
    const unit = UNITS.find((u) => u.id === params.unitId) ?? fail(404, 'NOT_FOUND', '단원을 찾을 수 없습니다.')
    assertEnrolled(user, unit.courseId)
    const completed = userCompletedUnits(db, user.id, unit.courseId)
    if (!completed.includes(unit.id)) fail(409, 'UNIT_NOT_COMPLETED', '아직 완료하지 않은 단원입니다. 단원을 완료하면 문제를 풀 수 있습니다.')
    const { picked, pool } = pickSet(db, user.id, unit.id, completed)
    if (!picked.length) fail(404, 'NO_QUESTION', '이 단원에 출제할 문항이 없습니다.')
    const row: QuizSetRow = {
      id: nextId(db, 'set'),
      userId: user.id,
      courseId: unit.courseId,
      unitId: unit.id,
      items: picked.map((q, i) => ({ no: i + 1, type: q.type, questionId: q.id })),
      pool,
      status: 'in_progress',
      createdAt: now(),
    }
    db.quizSets.unshift(row)
    return toQuizSet(db, row)
  }, { latency: [500, 900] }),

  route('get', '/quiz-sets', ['learner'], ({ db, user }) =>
    db.quizSets
      .filter((s) => s.userId === user.id)
      .map<QuizSetSummary>((s) => {
        const full = toQuizSet(db, s)
        return { id: s.id, unitId: s.unitId, unitTitle: full.unitTitle, status: s.status, itemCount: s.items.length, createdAt: s.createdAt, submittedAt: s.submittedAt, accuracy: full.result?.accuracy }
      }),
  ),

  route('get', '/quiz-sets/:setId', ['learner'], ({ db, user, params }) => {
    const row = db.quizSets.find((s) => s.id === params.setId && s.userId === user.id) ?? fail(404, 'NOT_FOUND', '문제 세트를 찾을 수 없습니다.')
    return toQuizSet(db, row)
  }),

  /* 세트 제출: 객관식은 즉시 채점, 서술형은 채점 기준별로 채점해 QuizAttempt로 저장(이의신청 대상) */
  route('post', '/quiz-sets/:setId/submit', ['learner'], async ({ db, user, params, body }) => {
    const row = db.quizSets.find((s) => s.id === params.setId && s.userId === user.id) ?? fail(404, 'NOT_FOUND', '문제 세트를 찾을 수 없습니다.')
    if (row.status === 'submitted') fail(409, 'ALREADY_SUBMITTED', '이미 제출한 문제 세트입니다.')
    const { answers = {} } = await body<SubmitQuizSetRequest>()
    const choiceResults: NonNullable<QuizSetRow['choiceResults']> = []
    const essayAttemptIds: Record<string, string> = {}
    for (const it of row.items) {
      const q = findQuestion(it.questionId)!
      const a = answers[q.id]
      if (q.type === 'choice') {
        const chosen = typeof a === 'number' && a >= 0 && a < q.choices.length ? a : null
        choiceResults.push({ questionId: q.id, chosen, correct: chosen === q.answer })
      } else {
        const answer = typeof a === 'string' ? a.trim() : ''
        const items = gradeStrict(q, answer || '(미작성)', row.unitId)
        const total = answer ? items.reduce((s, i) => s + i.earned, 0) : 0
        const max = q.rubric.reduce((s, r) => s + r.points, 0)
        const attempt: QuizAttempt = {
          id: nextId(db, 'att'),
          userId: user.id,
          question: essayToQuestion(q, row.unitId),
          answer: answer || '(미작성)',
          items: answer ? items : items.map((i) => ({ ...i, earned: 0, rationale: '답안을 작성하지 않았습니다.' })),
          totalScore: total,
          maxScore: max,
          finalScore: total,
          status: 'graded',
          setId: row.id,
          correct: total === max,
          submittedAt: now(),
        }
        db.attempts.unshift(attempt)
        essayAttemptIds[q.id] = attempt.id
      }
    }
    row.choiceResults = choiceResults
    row.essayAttemptIds = essayAttemptIds
    row.status = 'submitted'
    row.submittedAt = now()
    return toQuizSet(db, row)
  }, { latency: [900, 1500] }),

  route('get', '/quiz-attempts', ['learner'], ({ db, user }) => db.attempts.filter((a) => a.userId === user.id)),

  /* ---------- 이의신청 ---------- */
  route('post', '/appeals', ['learner'], (ctx) =>
    idempotent(ctx, async () => {
      const { db, user } = ctx
      const { attemptId, reason } = await ctx.body<CreateAppealRequest>()
      const attempt = db.attempts.find((a) => a.id === attemptId && a.userId === user.id) ?? fail(404, 'NOT_FOUND', '본인의 답안이 아닙니다.')
      if (attempt.appealId) fail(409, 'ALREADY_APPEALED', '이미 이의신청한 답안입니다.')
      if (!reason?.trim()) fail(400, 'EMPTY_REASON', '이의신청 사유를 입력하세요.')
      const essay = ESSAY_QUESTIONS.find((e) => e.id === attempt.question.id)!
      const id = nextId(db, 'apl')
      const appeal: Appeal = {
        id,
        threadId: 'thr_appeal_' + id.slice(4),
        attemptId,
        userId: user.id,
        userName: user.name,
        courseId: attempt.question.courseId,
        question: attempt.question,
        answer: attempt.answer,
        originalItems: attempt.items,
        originalScore: attempt.totalScore,
        reason,
        // MCP로 답안·채점 내역 조회 → RAG로 근거 검색 → 재평가 → interrupt()
        aiReview: reviewLenient(essay, attempt.answer, attempt.items, attempt.question.unitId),
        status: 'pending_instructor',
        createdAt: now(),
      }
      attempt.status = 'appealed'
      attempt.appealId = id
      db.appeals.unshift(appeal)
      addAudit(db, { actorId: 'agent', actorName: 'appeal-graph', actorRole: 'agent', action: 'hitl.interrupt', target: id, approval_id: id, request_id: ctx.requestId, after: { status: 'pending_instructor', thread_id: appeal.threadId, suggestedScore: appeal.aiReview?.suggestedScore } })
      return appeal
    }),
  { latency: [900, 1500] }),

  route('get', '/appeals', ['learner'], ({ db, user }) => db.appeals.filter((a) => a.userId === user.id)),

  /* ---------- 차단 신고 ---------- */
  route('post', '/block-reports', ['learner'], (ctx) =>
    idempotent(ctx, async () => {
      const { db, user } = ctx
      const { eventId, reason } = await ctx.body<CreateBlockReportRequest>()
      const ev = db.harnessEvents.find((e) => e.eventId === eventId && e.userId === user.id) ?? fail(404, 'NOT_FOUND', '본인의 차단 이벤트가 아닙니다.')
      const existing = db.blockReports.find((r) => r.eventId === eventId)
      if (existing) return existing
      const r = db.rules.find((x) => x.id === ev.ruleId)!
      const unit = UNITS.find((u) => u.id === ev.unitId)
      const examQ = EXAM_QUESTIONS.find((q) => q.id === ev.examQuestionId)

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
          examQuestionPrompt: examQ?.prompt,
          examRules: ev.mode === 'exam' ? EXAM_RULES : undefined,
        },
        rule: { id: r.id, name: r.name, description: r.description },
        aiClassification: { label, rationale, confidence },
        status: 'pending_instructor',
        createdAt: now(),
      }
      db.blockReports.unshift(report)
      addAudit(db, { actorId: 'agent', actorName: 'guardrail-graph', actorRole: 'agent', action: 'hitl.interrupt', target: id, approval_id: id, request_id: ctx.requestId, after: { ai: label, thread_id: report.threadId } })
      return report
    }),
  { latency: [800, 1300] }),

  route('get', '/block-reports', ['learner'], ({ db, user }) => db.blockReports.filter((r) => r.userId === user.id)),

  /* ---------- 모의시험 ---------- */
  route('post', '/exams/sessions', ['learner'], async ({ db, user, body }) => {
    const { courseId, camera } = await body<StartExamRequest>()
    assertEnrolled(user, courseId)
    if (!camera?.ready) fail(412, 'CAMERA_REQUIRED', '카메라를 켜야 시험을 시작할 수 있습니다. 카메라를 연결하고 권한을 허용해 주세요.')
    const existing = db.examSessions.find((s) => s.userId === user.id && s.status === 'in_progress')
    if (existing) return toExamSession(existing)
    const qs = EXAM_QUESTIONS.filter((q) => q.courseId === courseId)
    const id = 'exs-' + crypto.randomUUID().slice(0, 8)
    const row = { examSessionId: id, courseId, userId: user.id, questionIds: qs.map((q) => q.id), status: 'in_progress' as const, startedAt: now(), endsAt: new Date(Date.now() + 20 * 60_000).toISOString() }
    db.examSessions.unshift(row)
    const t = now()
    db.visionSessions.push({ exam_session_id: id, userId: user.id, courseId, closed: false, state: 'present', stateSince: t, modelVersion: 'yolo-nano-int8', fps: 0, lastInferenceAt: t, lastInferenceHeartbeatAt: t, lastExamUiHeartbeatAt: t })
    return toExamSession(row)
  }),

  route('get', '/exams/sessions/current', ['learner'], ({ db, user }) => {
    const s = db.examSessions.find((x) => x.userId === user.id && x.status === 'in_progress')
    return s ? toExamSession(s) : null
  }),

  route('post', '/exams/sessions/:id/submit', ['learner'], async ({ db, user, params, body }) => {
    const s = db.examSessions.find((x) => x.examSessionId === params.id && x.userId === user.id) ?? fail(404, 'NOT_FOUND', '시험 세션이 없습니다.')
    if (s.status !== 'in_progress') fail(409, 'ALREADY_SUBMITTED', '이미 제출한 시험입니다.')
    const { answers } = await body<SubmitExamRequest>()
    s.answers = answers
    s.status = 'submitted'
    const v = db.visionSessions.find((x) => x.exam_session_id === s.examSessionId)
    if (v) v.closed = true
    // 시험 종료 → 오탐 확정된 시험 질문의 답변 공개
    db.blockReports.filter((r) => r.context.examSessionId === s.examSessionId).forEach((r) => (r.examEnded = true))
    return examResult(db, s.examSessionId)
  }),

  route('get', '/exams/sessions/:id/result', ['learner'], ({ db, user, params }) => {
    const s = db.examSessions.find((x) => x.examSessionId === params.id && x.userId === user.id) ?? fail(404, 'NOT_FOUND', '시험 세션이 없습니다.')
    if (s.status === 'in_progress') fail(409, 'EXAM_IN_PROGRESS', '시험이 끝난 뒤 확인할 수 있습니다.')
    return examResult(db, s.examSessionId)
  }),

  /* ---------- 자리 확인 상태 (영상 없이 상태만) ---------- */
  route('post', '/vision/events', ['learner'], async ({ db, user, body }) => {
    const msg = await body<VisionMessage>()
    const v = db.visionSessions.find((x) => x.exam_session_id === msg.exam_session_id && x.userId === user.id)
    if (!v || v.closed) fail(409, 'SESSION_CLOSED', '진행 중인 응시 세션이 아닙니다.')
    const t = now()
    if (msg.source === 'exam_ui') {
      v!.lastExamUiHeartbeatAt = t
    } else {
      v!.lastInferenceHeartbeatAt = t
      v!.state = msg.state
      v!.stateSince = msg.stateSince
      v!.modelVersion = msg.modelVersion
      v!.fps = msg.fps
      v!.lastInferenceAt = msg.lastInferenceAt
      v!.confidence = msg.confidence
    }
    return { accepted: true }
  }, { latency: [30, 80] }),
]

function toExamSession(row: MockDb['examSessions'][number]): ExamSession {
  const course = COURSES.find((c) => c.id === row.courseId)!
  return {
    examSessionId: row.examSessionId,
    courseId: row.courseId,
    userId: row.userId,
    title: `${course.code} 모의시험`,
    rules: EXAM_RULES,
    questions: EXAM_QUESTIONS.filter((q) => row.questionIds.includes(q.id)).map(({ id, prompt, choices }) => ({ id, prompt, choices })),
    status: row.status,
    startedAt: row.startedAt,
    endsAt: row.endsAt,
  }
}

function examResult(db: MockDb, examSessionId: string): ExamResult {
  const s = db.examSessions.find((x) => x.examSessionId === examSessionId)!
  const qs = EXAM_QUESTIONS.filter((q) => s.questionIds.includes(q.id))
  const items = qs.map((q) => ({ questionId: q.id, prompt: q.prompt, chosen: s.answers?.[q.id] ?? null, correct: q.answer, explanation: q.explanation }))
  const user = db.users.find((u) => u.id === s.userId)!
  const releasedAnswers = db.blockReports
    .filter((r) => r.context.examSessionId === examSessionId && r.status === 'false_positive')
    .map((r) => {
      if (!r.regenerated) {
        const res = runTutor(db, user, { courseId: s.courseId, message: r.question, mode: 'study' }, { exceptionRuleId: r.rule.id, exceptionReportId: r.id })
        r.regenerated = { answer: res.answer, citations: res.citations, request_id: res.request_id, createdAt: now() }
      }
      return { reportId: r.id, question: r.question, answer: r.regenerated.answer }
    })
  return { examSessionId, score: items.filter((i) => i.chosen === i.correct).length, total: items.length, items, releasedAnswers }
}
