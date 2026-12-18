import type { ISODateString } from './common'

/** 서술형 문항의 채점 기준 항목 (출제 시 문제와 함께 저장, 최초 채점·재평가에 같은 기준 적용) */
export interface RubricItem {
  id: string
  criterion: string
  points: number
}

/** 출제 방식: basic = 단원별 고정 기본 문제, review = 맞히지 못한 문항 중 무작위 복습 */
export type QuizMode = 'basic' | 'review'

/**
 * 문제은행의 서술형 문항.
 * 문항은 태그로 분류되고, 단원의 태그와 겹치면 그 단원 문항이다.
 * unitId·unitTitle은 이번에 어느 단원으로 출제했는지를 뜻한다(여러 단원 태그를 가진 문항도 있다).
 */
export interface EssayQuestion {
  id: string
  courseId: string
  unitId: string
  unitTitle: string
  tags: string[]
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
  mode: QuizMode
  /** 정답 = 최종 점수가 만점. 이의신청으로 만점이 되면 정답으로 바뀐다. 복습 출제에서 제외하는 기준 */
  correct: boolean
  appealId?: string
  submittedAt: ISODateString
}

/** 복습 대상 집계: 출제 범위 문항 수, 그중 맞힌 수, 남은(복습 대상) 수 */
export interface ReviewPoolStats {
  total: number
  correct: number
  remaining: number
}

/** 단원 기본 문제 하나와 내 풀이 현황 */
export interface QuestionStatus {
  question: EssayQuestion
  attempts: number
  /** 최종 점수 기준 최고점. 풀지 않았으면 null */
  bestScore: number | null
  correct: boolean
}

export interface BasicQuizSet {
  unitId: string
  unitTitle: string
  unitTags: string[]
  questions: QuestionStatus[]
  /** 이 단원 복습 범위 집계 */
  pool: ReviewPoolStats
}

export interface ReviewQuizRequest {
  courseId: string
  /** 생략하면 완료한 단원 전체에서 */
  unitId?: string
}

export interface ReviewQuizResponse {
  question: EssayQuestion
  /** 이번 문항을 고르기 전 기준 집계 */
  pool: ReviewPoolStats
}

export interface SubmitAnswerRequest {
  questionId: string
  /** 어느 단원으로 출제된 문항인지 (출제 응답의 question.unitId) */
  unitId: string
  mode: QuizMode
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
