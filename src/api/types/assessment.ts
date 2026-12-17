import type { ISODateString } from './common'

/** 서술형 문항의 채점 기준 항목 (출제 시 문제와 함께 저장, 최초 채점·재평가에 같은 기준 적용) */
export interface RubricItem {
  id: string
  criterion: string
  points: number
}

export interface EssayQuestion {
  id: string
  courseId: string
  unitId: string
  unitTitle: string
  prompt: string
  maxScore: number
  rubric: RubricItem[]
}

export interface GradedItem {
  rubricId: string
  criterion: string
  points: number
  earned: number
  rationale: string
  evidence?: { answerSentence?: string; source: string }
}

export type AttemptStatus = 'graded' | 'appealed' | 'corrected' | 'maintained'

export interface QuizAttempt {
  id: string
  userId: string
  question: EssayQuestion
  answer: string
  items: GradedItem[]
  totalScore: number
  maxScore: number
  /** 이의신청으로 정정되면 최종 점수, 아니면 totalScore와 같음 */
  finalScore: number
  status: AttemptStatus
  appealId?: string
  submittedAt: ISODateString
}

export interface GenerateQuizRequest {
  courseId: string
  unitId?: string
}

export interface SubmitAnswerRequest {
  questionId: string
  answer: string
}

/* ---------- 이의신청 (A-4 HITL) ---------- */

export type AppealStatus =
  | 'ai_reviewing'
  | 'pending_instructor'
  | 'corrected'
  | 'maintained'

export interface AiReviewItem {
  rubricId: string
  criterion: string
  points: number
  originalEarned: number
  suggestedEarned: number
  matchedSentence?: string
  source: string
  reason: string
}

export interface AppealDecision {
  action: 'correct' | 'maintain'
  finalScore: number
  reason: string
  decidedBy: string
  decidedByName: string
  decidedAt: ISODateString
}

export interface Appeal {
  /** approval_id */
  id: string
  threadId: string
  attemptId: string
  userId: string
  userName: string
  courseId: string
  question: EssayQuestion
  answer: string
  originalItems: GradedItem[]
  originalScore: number
  reason: string
  status: AppealStatus
  aiReview?: { items: AiReviewItem[]; suggestedScore: number; summary: string }
  decision?: AppealDecision
  createdAt: ISODateString
}

export interface CreateAppealRequest {
  attemptId: string
  reason: string
}

export interface AppealDecisionRequest {
  action: 'correct' | 'maintain'
  /** action=correct일 때 0~maxScore */
  finalScore?: number
  reason: string
}
