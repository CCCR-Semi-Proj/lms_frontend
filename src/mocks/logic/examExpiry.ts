/**
 * 모의시험 시간 제한. 백엔드 app/backend/assessment/expiry.py와 같은 규칙이다.
 * 화면이 종료 시각에 자동 제출한 요청은 SUBMIT_GRACE_MS 안에 오면 받는다.
 * 그 뒤에도 제출이 없으면 세션을 expired로 닫고 비전 세션도 닫는다(상태판에서 빠진다).
 */
import type { MockDb } from '../db'
import { releaseExamAnswers } from './jobs'

export const SUBMIT_GRACE_MS = 30_000

export function expireOverdueExams(db: MockDb, userId?: string) {
  const t = Date.now()
  for (const s of db.examSessions) {
    if (s.status !== 'in_progress' || (userId && s.userId !== userId)) continue
    if (new Date(s.endsAt).getTime() + SUBMIT_GRACE_MS > t) continue
    s.status = 'expired'
    const v = db.visionSessions.find((x) => x.exam_session_id === s.examSessionId)
    if (v && !v.closed) {
      v.closed = true
      v.closedAt = s.endsAt
    }
    // 시험이 끝났으므로 오탐 확정된 시험 질문의 답변을 공개한다
    releaseExamAnswers(db, s.examSessionId)
  }
}
