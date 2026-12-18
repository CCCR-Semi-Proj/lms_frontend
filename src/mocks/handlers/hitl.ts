/**
 * 강사 HITL 승인함.
 * 결정 API는 강사 권한·대기 상태를 확인하고 결정을 기록한 뒤, 재개 작업(WORKFLOW_JOBS)을 등록하고 202로 응답한다.
 * 점수 정정·답변 재생성은 작업이 같은 thread_id로 그래프를 재개해 처리한다(logic/jobs.ts).
 */
import type { AppealDecisionRequest, BlockReportDecisionRequest, DecisionAccepted } from '@/api/types'
import { addAudit, now, type MockDb, type WorkflowJobRow } from '../db'
import { fail, idempotent, route } from './util'

/** 목: 결정 후 1.5초 뒤 작업이 처리된다 */
const JOB_DELAY_MS = 1500

function enqueue(db: MockDb, job: Omit<WorkflowJobRow, 'status' | 'attempts' | 'createdAt' | 'updatedAt' | 'runAfter'>): WorkflowJobRow {
  const row: WorkflowJobRow = { ...job, status: 'queued', attempts: 0, createdAt: now(), updatedAt: now(), runAfter: Date.now() + JOB_DELAY_MS }
  // (job_type, subject_id) 복합 PK: 신청·신고별 재개 작업은 하나뿐
  if (db.jobs.some((j) => j.jobType === row.jobType && j.subjectId === row.subjectId)) fail(409, 'ALREADY_DECIDED', '이미 결정이 접수된 건입니다.')
  db.jobs.push(row)
  return row
}

const publicJob = ({ payload: _p, request_id: _r, runAfter: _a, ...job }: WorkflowJobRow) => job

export const hitlHandlers = [
  route('get', '/hitl/appeals', ['instructor'], ({ db, user, url }) => {
    const status = url.searchParams.get('status')
    return db.appeals
      .filter((a) => user.courseIds.includes(a.courseId))
      .filter((a) => (status === 'pending' ? !a.decision : status === 'done' ? !!a.decision : true))
      .map((a) => ({ ...a, job: db.jobs.find((j) => j.jobType === 'resume_appeal' && j.subjectId === a.id) && publicJob(db.jobs.find((j) => j.jobType === 'resume_appeal' && j.subjectId === a.id)!) }))
  }),

  route('get', '/hitl/block-reports', ['instructor'], ({ db, user, url }) => {
    const status = url.searchParams.get('status')
    return db.blockReports
      .filter((r) => user.courseIds.includes(r.courseId))
      .filter((r) => (status === 'pending' ? !r.decision : status === 'done' ? !!r.decision : true))
      .map((r) => ({ ...r, job: db.jobs.find((j) => j.jobType === 'resume_block_report' && j.subjectId === r.id) && publicJob(db.jobs.find((j) => j.jobType === 'resume_block_report' && j.subjectId === r.id)!) }))
  }),

  route('post', '/hitl/appeals/:id/decision', ['instructor'], (ctx) =>
    idempotent(ctx, async () => {
      const { db, user, params } = ctx
      const appeal = db.appeals.find((a) => a.id === params.id) ?? fail(404, 'NOT_FOUND', '이의신청을 찾을 수 없습니다.')
      if (!user.courseIds.includes(appeal.courseId)) {
        addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'access.denied', targetType: 'appeal', targetId: appeal.id, approval_id: appeal.id, approvalType: 'appeal', request_id: ctx.requestId })
        fail(403, 'NOT_ASSIGNED_COURSE', '담당 과목의 배정 건만 처리할 수 있습니다.')
      }
      // 이미 처리한(또는 결정이 접수된) 요청은 다시 실행하지 않는다
      if (appeal.decision || appeal.status !== 'pending_instructor') fail(409, 'ALREADY_DECIDED', '이미 처리된 이의신청입니다. 점수는 다시 바뀌지 않습니다.')
      const req = await ctx.body<AppealDecisionRequest>()
      if (!req.reason?.trim()) fail(400, 'EMPTY_REASON', '처리 사유를 입력하세요.')
      const max = appeal.question.maxScore
      if (req.action === 'correct' && (req.finalScore === undefined || req.finalScore < 0 || req.finalScore > max)) fail(400, 'INVALID_SCORE', `정정 점수는 0~${max}점이어야 합니다.`)
      const job = enqueue(db, { jobType: 'resume_appeal', subjectId: appeal.id, thread_id: appeal.threadId, payload: { appeal: req, actorUserId: user.id, actorName: user.name }, request_id: ctx.requestId })
      appeal.decision = {
        action: req.action,
        decisionScore: req.action === 'correct' ? req.finalScore! : appeal.originalScore,
        reason: req.reason,
        decidedBy: user.id,
        decidedByName: user.name,
        decidedAt: now(),
      }
      return { job: publicJob(job), item: { ...appeal, job: publicJob(job) } } satisfies DecisionAccepted<unknown>
    }, 202),
  ),

  route('post', '/hitl/block-reports/:id/decision', ['instructor'], (ctx) =>
    idempotent(ctx, async () => {
      const { db, user, params } = ctx
      const report = db.blockReports.find((r) => r.id === params.id) ?? fail(404, 'NOT_FOUND', '신고를 찾을 수 없습니다.')
      if (!user.courseIds.includes(report.courseId)) {
        addAudit(db, { actorUserId: user.id, actorName: user.name, actorRole: user.role, action: 'access.denied', targetType: 'block_report', targetId: report.id, approval_id: report.id, approvalType: 'block_report', request_id: ctx.requestId })
        fail(403, 'NOT_ASSIGNED_COURSE', '담당 과목의 신고만 처리할 수 있습니다.')
      }
      if (report.decision || report.status !== 'pending_instructor') fail(409, 'ALREADY_DECIDED', '이미 처리된 신고입니다.')
      const req = await ctx.body<BlockReportDecisionRequest>()
      if (!req.reason?.trim()) fail(400, 'EMPTY_REASON', '처리 사유를 입력하세요.')
      const job = enqueue(db, { jobType: 'resume_block_report', subjectId: report.id, thread_id: report.threadId, payload: { report: req, actorUserId: user.id, actorName: user.name }, request_id: ctx.requestId })
      report.decision = { action: req.action, reason: req.reason, decidedBy: user.id, decidedByName: user.name, decidedAt: now() }
      return { job: publicJob(job), item: { ...report, job: publicJob(job) } } satisfies DecisionAccepted<unknown>
    }, 202),
  ),
]
