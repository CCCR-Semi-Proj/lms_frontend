/**
 * 강사 HITL 승인함. 실제로는 서버가 강사 권한·대기 상태를 확인한 뒤
 * 같은 thread_id로 LangGraph에 Command(resume=...)를 전달한다.
 */
import type { AppealDecisionRequest, BlockReportDecisionRequest } from '@/api/types'
import { addAudit, now } from '../db'
import { runTutor } from '../logic/tutor'
import { fail, idempotent, route } from './util'

export const hitlHandlers = [
  route('get', '/hitl/appeals', ['instructor'], ({ db, user, url }) => {
    const status = url.searchParams.get('status')
    return db.appeals
      .filter((a) => user.courseIds.includes(a.courseId))
      .filter((a) => (status === 'pending' ? a.status === 'pending_instructor' : status === 'done' ? a.status !== 'pending_instructor' : true))
  }),

  route('get', '/hitl/block-reports', ['instructor'], ({ db, user, url }) => {
    const status = url.searchParams.get('status')
    return db.blockReports
      .filter((r) => user.courseIds.includes(r.courseId))
      .filter((r) => (status === 'pending' ? r.status === 'pending_instructor' : status === 'done' ? r.status !== 'pending_instructor' : true))
  }),

  route('post', '/hitl/appeals/:id/decision', ['instructor'], (ctx) =>
    idempotent(ctx, async () => {
      const { db, user, params } = ctx
      const appeal = db.appeals.find((a) => a.id === params.id) ?? fail(404, 'NOT_FOUND', '이의신청을 찾을 수 없습니다.')
      if (!user.courseIds.includes(appeal.courseId)) {
        addAudit(db, { actorId: user.id, actorName: user.name, actorRole: user.role, action: 'access.denied', target: appeal.id, approval_id: appeal.id })
        fail(403, 'NOT_ASSIGNED_COURSE', '담당 과목의 배정 건만 처리할 수 있습니다.')
      }
      // 이미 처리한 요청은 다시 실행하지 않는다
      if (appeal.status !== 'pending_instructor') fail(409, 'ALREADY_DECIDED', '이미 처리된 이의신청입니다. 점수는 다시 바뀌지 않습니다.')
      const req = await ctx.body<AppealDecisionRequest>()
      if (!req.reason?.trim()) fail(400, 'EMPTY_REASON', '처리 사유를 입력하세요.')
      const max = appeal.question.maxScore
      const attempt = db.attempts.find((a) => a.id === appeal.attemptId)!
      if (req.action === 'correct') {
        const score = req.finalScore
        if (score === undefined || score < 0 || score > max) fail(400, 'INVALID_SCORE', `정정 점수는 0~${max}점이어야 합니다.`)
        // 성적 정정 MCP 도구 1회 실행
        attempt.finalScore = score!
        attempt.correct = score === attempt.maxScore // 만점으로 정정되면 정답 → 복습 대상에서 빠짐
        attempt.status = 'corrected'
        appeal.status = 'corrected'
        addAudit(db, { actorId: 'agent', actorName: 'appeal-graph', actorRole: 'agent', action: 'mcp.grade.correct_score', target: attempt.id, approval_id: appeal.id, request_id: ctx.requestId, before: { score: appeal.originalScore }, after: { score } })
      } else {
        attempt.status = 'maintained'
        appeal.status = 'maintained'
      }
      appeal.decision = {
        action: req.action,
        finalScore: req.action === 'correct' ? req.finalScore! : appeal.originalScore,
        reason: req.reason,
        decidedBy: user.id,
        decidedByName: user.name,
        decidedAt: now(),
      }
      addAudit(db, { actorId: user.id, actorName: user.name, actorRole: user.role, action: `hitl.appeal.${req.action}`, target: appeal.id, approval_id: appeal.id, request_id: ctx.requestId, before: { score: appeal.originalScore }, after: { score: appeal.decision.finalScore, reason: req.reason, resume: `Command(resume) thread_id=${appeal.threadId}` } })
      return appeal
    }),
  ),

  route('post', '/hitl/block-reports/:id/decision', ['instructor'], (ctx) =>
    idempotent(ctx, async () => {
      const { db, user, params } = ctx
      const report = db.blockReports.find((r) => r.id === params.id) ?? fail(404, 'NOT_FOUND', '신고를 찾을 수 없습니다.')
      if (!user.courseIds.includes(report.courseId)) {
        addAudit(db, { actorId: user.id, actorName: user.name, actorRole: user.role, action: 'access.denied', target: report.id, approval_id: report.id })
        fail(403, 'NOT_ASSIGNED_COURSE', '담당 과목의 신고만 처리할 수 있습니다.')
      }
      if (report.status !== 'pending_instructor') fail(409, 'ALREADY_DECIDED', '이미 처리된 신고입니다.')
      const req = await ctx.body<BlockReportDecisionRequest>()
      if (!req.reason?.trim()) fail(400, 'EMPTY_REASON', '처리 사유를 입력하세요.')
      report.decision = { action: req.action, reason: req.reason, decidedBy: user.id, decidedByName: user.name, decidedAt: now() }
      const rule = db.rules.find((r) => r.id === report.rule.id)!

      if (req.action === 'false_positive') {
        report.status = 'false_positive'
        rule.confirmedFalsePositives += 1
        if (report.context.mode === 'exam') {
          // 시험 중에는 답하지 않는다. 시험 종료 후 해설과 함께 공개.
          report.releaseAfterExam = true
          const s = db.examSessions.find((x) => x.examSessionId === report.context.examSessionId)
          report.examEnded = s?.status !== 'in_progress'
          if (report.examEnded) {
            const learner = db.users.find((u) => u.id === report.userId)!
            const res = runTutor(db, learner, { courseId: report.courseId, message: report.question, mode: 'study' }, { exceptionRuleId: rule.id, exceptionReportId: report.id })
            report.regenerated = { answer: res.answer, citations: res.citations, request_id: res.request_id, createdAt: now() }
          }
        } else {
          // 신고 ID에 묶인 1회용 예외: 차단했던 규칙만 건너뛰고 나머지 관문은 그대로 거친다
          db.exceptions.push({ reportId: report.id, ruleId: rule.id, used: true })
          const learner = db.users.find((u) => u.id === report.userId)!
          const res = runTutor(db, learner, { courseId: report.courseId, message: report.question, mode: 'study' }, { exceptionRuleId: rule.id, exceptionReportId: report.id })
          report.regenerated = { answer: res.answer, citations: res.citations, request_id: res.request_id, createdAt: now() }
          addAudit(db, { actorId: 'agent', actorName: 'guardrail-graph', actorRole: 'agent', action: 'harness.exception.applied', target: rule.id, approval_id: report.id, request_id: res.request_id, after: { scope: 'single_request', report_id: report.id, status: res.status } })
        }
      } else {
        report.status = 'upheld'
      }
      addAudit(db, { actorId: user.id, actorName: user.name, actorRole: user.role, action: `hitl.block_report.${req.action}`, target: report.id, approval_id: report.id, request_id: ctx.requestId, after: { reason: req.reason, resume: `Command(resume) thread_id=${report.threadId}` } })
      return report
    }),
  { latency: [600, 1100] }),
]
