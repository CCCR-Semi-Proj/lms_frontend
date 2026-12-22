import type { ISODateString } from './common'

/** 시험 회차에 배정된 문항 (ERD: EXAM_SESSION_QUESTIONS + QUESTIONS의 prompt·choices만) */
export interface ExamQuestion {
  /** 회차 안의 문항 ID. 답안과 튜터 질문이 이 ID를 쓴다 */
  examQuestionId: string
  sortOrder: number
  prompt: string
  choices: string[]
}

/** 모의시험 응시 세션 (ERD: EXAM_SESSIONS) */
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
  submittedAt?: ISODateString
}

export interface StartExamRequest {
  courseId: string
  /** 응시자 PC가 확인한 카메라 상태 (V-2: 켜져야 시작) */
  camera: { ready: boolean; error?: string }
}

export interface SubmitExamRequest {
  /** examQuestionId → 고른 보기(0부터). 미응답 문항은 넣지 않는다 (ERD: EXAM_ANSWERS 행 없음) */
  answers: Record<string, number>
}

/** 끝난 모의시험 한 건 (GET /exams/sessions). 문항별 결과는 GET /exams/sessions/{id}/result */
export interface ExamSummary {
  examSessionId: string
  courseId: string
  title: string
  status: 'submitted' | 'expired'
  startedAt: string
  endsAt: string
  /** expired면 null */
  submittedAt: string | null
  score: number
  total: number
}

export interface ExamResult {
  examSessionId: string
  /** submitted: 학습자가 제출(시간 종료 시 자동 제출 포함) · expired: 제출 없이 시간이 끝나 서버가 닫음 */
  status: 'submitted' | 'expired'
  score: number
  total: number
  items: {
    examQuestionId: string
    /** 원본 문제은행 문항 (QUESTIONS.question_id) */
    questionId: string
    prompt: string
    choices: string[]
    /** EXAM_ANSWERS.chosen_choice. 미응답이면 null */
    chosenChoice: number | null
    correctChoice: number
    explanation: string
  }[]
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
  /** 마지막으로 실제 추론에 성공한 시각. 아직 한 번도 성공하지 못했으면 보내지 않는다 (서버 스키마상 선택) */
  lastInferenceAt?: ISODateString
  sentAt: ISODateString
  /** 착석 근거 박스의 검출 점수(0~1). 착석이 아닐 때는 보내지 않는다. 확률·정확도가 아니다 */
  confidence?: number
}

/** 서버가 판단한 관제 상태 */
export type BoardState = 'active' | 'away' | 'camera_error' | 'inference_error' | 'disconnected'
