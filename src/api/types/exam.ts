import type { ISODateString } from './common'

export interface ExamQuestion {
  id: string
  prompt: string
  choices: string[]
}

export interface ExamSession {
  examSessionId: string
  courseId: string
  userId: string
  title: string
  rules: string
  questions: ExamQuestion[]
  status: 'in_progress' | 'submitted' | 'expired'
  startedAt: ISODateString
  endsAt: ISODateString
}

export interface StartExamRequest {
  courseId: string
  /** 응시자 PC가 확인한 카메라 상태 (V-2: 켜져야 시작) */
  camera: { ready: boolean; error?: string }
}

export interface SubmitExamRequest {
  answers: Record<string, number>
}

export interface ExamResult {
  examSessionId: string
  score: number
  total: number
  items: { questionId: string; prompt: string; chosen: number | null; correct: number; explanation: string }[]
  /** 오탐 확정되어 시험 종료 후 공개된 튜터 답변 */
  releasedAnswers: { reportId: string; question: string; answer: string }[]
}

/* ---------- 자리 확인 (V-1) ---------- */

/** 응시자 PC가 보고하는 원시 상태 */
export type ClientSeatState = 'present' | 'absent' | 'camera_error'

export interface VisionMessage {
  exam_session_id: string
  source: 'inference' | 'exam_ui'
  type: 'state_change' | 'heartbeat'
  state: ClientSeatState
  /** state가 바뀐 시각 (자리 비움 지속 시간 판단용) */
  stateSince: ISODateString
  modelVersion: string
  fps: number
  lastInferenceAt: ISODateString
  sentAt: ISODateString
  confidence?: number
}

/** 서버가 판단한 관제 상태 */
export type BoardState = 'active' | 'away' | 'camera_error' | 'inference_error' | 'disconnected'
