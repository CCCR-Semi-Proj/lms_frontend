import type { ISODateString } from './common'

/** 서술형 문항의 채점 기준 항목 (출제 시 문제와 함께 저장, 최초 채점·재평가에 같은 기준 적용) */
export interface RubricItem {
  id: string
  criterion: string
  points: number
}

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
  /** 이 서술형 답안이 제출된 문제 세트 */
  setId?: string
  /** 정답 = 최종 점수가 만점. 이의신청으로 만점이 되면 정답으로 바뀐다. 출제 시 뒤로 미루는 기준 */
  correct: boolean
  appealId?: string
  submittedAt: ISODateString
}

/* ---------- 단원 문제 풀기 (문제은행 20문제 세트) ---------- */

/** 객관식 문항. 정답·해설은 세트 제출 후 결과에만 담긴다 */
export interface ChoiceQuestion {
  id: string
  courseId: string
  unitId: string
  unitTitle: string
  tags: string[]
  prompt: string
  choices: string[]
}

export type QuizSetItem =
  | { no: number; type: 'choice'; question: ChoiceQuestion }
  | { no: number; type: 'essay'; question: EssayQuestion }

export type QuizSetItemResult =
  | {
      no: number
      type: 'choice'
      questionId: string
      /** 고른 보기 (0부터). 답하지 않았으면 null */
      chosen: number | null
      answer: number
      correct: boolean
      explanation: string
    }
  | {
      no: number
      type: 'essay'
      questionId: string
      /** 서술형은 QuizAttempt로 저장된다. 이의신청은 이 attemptId로 한다 */
      attemptId: string
      /** 이의신청 정정을 반영한 최종 점수 */
      finalScore: number
      maxScore: number
      correct: boolean
    }

export interface QuizSetResult {
  choice: { total: number; correct: number }
  essay: { total: number; score: number; maxScore: number }
  /** (객관식 정답 수 + 서술형 최종 점수/배점 합) ÷ 문항 수, 0~1 */
  accuracy: number
  items: QuizSetItemResult[]
}

export interface QuizSet {
  id: string
  courseId: string
  unitId: string
  unitTitle: string
  status: 'in_progress' | 'submitted'
  items: QuizSetItem[]
  /** 출제 범위 문항 수와 그중 이미 맞힌 수 (출제 시점 기준) */
  pool: { total: number; correct: number }
  createdAt: ISODateString
  submittedAt?: ISODateString
  /** 제출 후에만 있음. 서술형 점수는 조회할 때 최종 점수로 다시 계산한다 */
  result?: QuizSetResult
}

export interface QuizSetSummary {
  id: string
  unitId: string
  unitTitle: string
  status: 'in_progress' | 'submitted'
  itemCount: number
  createdAt: ISODateString
  submittedAt?: ISODateString
  accuracy?: number
}

export interface SubmitQuizSetRequest {
  /** 문항 ID → 객관식은 고른 보기 번호(0부터), 서술형은 답안 문자열. 빈 문항은 생략 */
  answers: Record<string, number | string>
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
