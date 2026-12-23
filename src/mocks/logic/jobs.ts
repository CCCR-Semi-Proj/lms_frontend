/**
 * 강사 결정 후 LangGraph 재개 작업 (ERD: WORKFLOW_JOBS) 처리기 흉내.
 * 실제로는 작업자가 job을 가져가 같은 thread_id로 Command(resume=...)를 보내고,
 * 그래프가 성적 정정 MCP 도구 실행·답변 재생성을 한 번만 수행한다.
 */
import { addAudit, now, type MockDb, type WorkflowJobRow } from '../db'
import { runTutor } from './tutor'

/** 시험 질문 오탐 확정 건: 시험이 끝났으면 답변을 재생성해 공개한다 (시험 제출 시에도 호출) */
export function releaseExamAnswers(db: MockDb, examSessionId: string) {
  for (const r of db.blockReports.filter((x) => x.context.examSessionId === examSessionId && x.status === 'false_positive' && !x.exceptionConsumedAt)) {
    regenerate(db, r.id, r.rule.id)
  }
}

function regenerate(db: MockDb, reportId: string, ruleId: string, requestId?: string) {
  const r = db.blockReports.find((x) => x.id === reportId)!
  if (r.regenerated || r.exceptionConsumedAt) return
  const learner = { id: r.userId }
  // 신고 ID에 묶인 1회용 예외: 차단했던 규칙만 건너뛰고 나머지 관문은 그대로 거친다
  const res = runTutor(db, learner, { courseId: r.courseId, message: r.question, mode: 'study' }, { exceptionRuleId: ruleId, exceptionReportId: r.id, requestId })
  // 백엔드(rerun_store)와 같게: 재실행 결과는 항상 소비 처리하고, 답변이 나온 경우(answered)에만 공개한다
  r.exceptionConsumedAt = now()
  // 백엔드 rerun 값과 같게: 답변이면 공개, 근거 없음·다시 차단은 그 상태로
  r.rerun = res.status === 'answered' ? 'released' : res.status === 'not_found' ? 'not_found' : 'blocked'
  if (res.status === 'answered') {
    r.regenerated = { turnId: res.turnId, answer: res.answer, citations: res.citations, request_id: res.request_id, createdAt: now() }
    r.releasedAt = now()
  }
  addAudit(db, { actorName: 'guardrail-graph', actorRole: 'agent', action: 'harness.exception.applied', targetType: 'harness_rule', targetId: ruleId, approval_id: r.id, approvalType: 'block_report', thread_id: r.threadId, request_id: res.request_id, trace_id: res.trace_id, after: { scope: 'single_request', report_id: r.id, turn_id: res.turnId, status: res.status } })
}

function runJob(db: MockDb, job: WorkflowJobRow) {
  const resume = { action: '', thread_id: job.thread_id, subjectId: job.subjectId }
  if (job.jobType === 'resume_appeal') {
    const appeal = db.appeals.find((a) => a.id === job.subjectId)!
    const attempt = db.attempts.find((a) => a.id === appeal.attemptId)!
    const req = job.payload.appeal!
    resume.action = req.action
    if (req.action === 'correct') {
      // 성적 정정 MCP 도구 1회 실행
      attempt.finalScore = req.finalScore!
      attempt.status = 'corrected'
      appeal.status = 'corrected'
      appeal.finalScore = req.finalScore!
      addAudit(db, { actorName: 'appeal-graph', actorRole: 'agent', action: 'mcp.grade.correct_score', targetType: 'quiz_attempt', targetId: attempt.id, approval_id: appeal.id, approvalType: 'appeal', thread_id: appeal.threadId, request_id: job.request_id, before: { score: appeal.originalScore }, after: { score: req.finalScore } })
    } else {
      attempt.status = 'maintained'
      appeal.status = 'maintained'
    }
    addAudit(db, { actorUserId: job.payload.actorUserId, actorName: job.payload.actorName, actorRole: 'instructor', action: `hitl.appeal.${req.action}`, targetType: 'appeal', targetId: appeal.id, approval_id: appeal.id, approvalType: 'appeal', thread_id: appeal.threadId, request_id: job.request_id, before: { score: appeal.originalScore }, after: { score: appeal.decision!.decisionScore, reason: req.reason }, resume })
  } else {
    const report = db.blockReports.find((r) => r.id === job.subjectId)!
    const req = job.payload.report!
    resume.action = req.action
    const rule = db.rules.find((r) => r.id === report.rule.id)!
    if (req.action === 'false_positive') {
      report.status = 'false_positive'
      report.rerun = report.context.mode === 'exam' ? 'waiting_exam' : 'running'
      rule.confirmedFalsePositives += 1
      if (report.context.mode === 'exam') {
        // 시험 중에는 답하지 않는다. 시험이 끝났으면 바로, 아니면 제출할 때 공개
        const s = db.examSessions.find((x) => x.examSessionId === report.context.examSessionId)
        if (s && s.status !== 'in_progress') regenerate(db, report.id, rule.id)
      } else {
        regenerate(db, report.id, rule.id)
      }
    } else {
      report.status = 'upheld'
    }
    addAudit(db, { actorUserId: job.payload.actorUserId, actorName: job.payload.actorName, actorRole: 'instructor', action: `hitl.block_report.${req.action}`, targetType: 'block_report', targetId: report.id, approval_id: report.id, approvalType: 'block_report', thread_id: report.threadId, request_id: job.request_id, after: { reason: req.reason }, resume })
  }
  job.status = 'succeeded'
  job.attempts += 1
  job.updatedAt = now()
}

/** 실행 시각이 지난 대기 작업을 처리한다 */
export function runDueJobs(db: MockDb) {
  if (!db.jobs) return
  const t = Date.now()
  for (const job of db.jobs.filter((j) => j.status === 'queued' && j.runAfter <= t)) runJob(db, job)
}
