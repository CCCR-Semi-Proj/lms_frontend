import type { ISODateString, WorkflowJob } from './common'

/* ---------- 공통 문제은행 (ERD: QUESTIONS) ---------- */

export type QuestionType = 'mcq' | 'essay'
export type Difficulty = 'easy' | 'medium' | 'hard'

/** 서술형 채점 항목 (ERD: QUESTIONS.rubric 항목). 인정 조건(acceptedAnswer)은 서버 전용이라 응답에 넣지 않는다 */
export interface RubricItem {
  rubricId: string
  criterion: string
  points: number
}

/** 출제 근거 (ERD: QUESTIONS.source_refs 항목) */
export interface SourceRef {
  docId: string
  docVersion: number
  unitId: string
  chunkNo: number
  excerpt: string
}

interface QuestionBase {
  /** question_id */
  id: string
  unitId: string
  /** UNITS.title (조인) */
  unitTitle: string
  prompt: string
  difficulty?: Difficulty
  maxScore: number
  sourceRefs: SourceRef[]
}

/** 객관식. correctChoice·explanation은 답안 제출 후(또는 시험 결과)에만 채워진다 */
export interface McqQuestion extends QuestionBase {
  questionType: 'mcq'
  choices: string[]
  correctChoice?: number
  explanation?: string
}

export interface EssayQuestion extends QuestionBase {
  questionType: 'essay'
  rubric: RubricItem[]
}

export type Question = McqQuestion | EssayQuestion

/* ---------- 단원별 확인 문제 (ERD: UNIT_QUIZ_SESSIONS · UNIT_QUIZ_SESSION_ITEMS · QUIZ_ATTEMPTS) ---------- */

/** 서술형 채점 항목별 결과 (ERD: QUIZ_ATTEMPTS.graded_items 항목) */
export interface GradedItem {
  rubricId: string
  criterion: string
  points: number
  earned: number
  rationale: string
  evidence?: { answerSentence?: string; source: string }
}

/** 서술형 응시 상태. 객관식은 항상 graded */
export type AttemptStatus = 'graded' | 'appealed' | 'corrected' | 'maintained'

/** 문항 하나의 답안 (ERD: QUIZ_ATTEMPTS). 객관식·서술형 모두 한 행. 답하지 않은 문항은 행이 없다 */
export interface QuizAttempt {
  /** attempt_id */
  id: string
  sessionId: string
  userId: string
  question: Question
  /** 서술형 답안 (객관식이면 없음) */
  answer?: string
  /** 객관식에서 고른 보기, 0부터 (서술형이면 없음) */
  chosenChoice?: number
  /** 서술형 최초 채점 항목 (객관식이면 없음) */
  gradedItems?: GradedItem[]
  /** 최초 채점 총점. 객관식은 정답 1 · 오답 0 */
  totalScore: number
  maxScore: number
  /** 진도 집계에 쓰는 최종 점수. 강사 정정 승인 시 갱신 */
  finalScore: number
  status: AttemptStatus
  /** 이 답안에 대한 이의신청 ID (서술형만) */
  appealId?: string
  submittedAt: ISODateString
}

/** 정답 여부는 저장하지 않고 최종 점수 = 배점으로 판단한다 */
export const isFullScore = (a: Pick<QuizAttempt, 'finalScore' | 'maxScore'>) => a.finalScore === a.maxScore

export interface UnitQuizSessionItem {
  /** 1부터 시작하는 표시 순번 */
  position: number
  question: Question
}

export interface UnitQuizResult {
  mcq: { total: number; correct: number }
  essay: { total: number; score: number; maxScore: number }
  /** 답한 문항 수 (답안 행 수) */
  answered: number
  /** (객관식 최종 점수 합 + Σ 서술형 최종 점수/배점) ÷ 출제 문항 수, 0~1. 미응답은 0 */
  accuracy: number
}

/** 단원별 확인 문제 회차 (ERD: UNIT_QUIZ_SESSIONS) */
export interface UnitQuizSession {
  /** session_id */
  id: string
  unitId: string
  unitTitle: string
  courseId: string
  /** 학습자·단원별 1부터 증가 */
  roundNo: number
  startedAt: ISODateString
  /** 진행 중이면 없음 */
  submittedAt?: ISODateString
  items: UnitQuizSessionItem[]
  /** 제출 후에만: 이 회차의 답안 행 */
  attempts?: QuizAttempt[]
  /** 제출 후에만: 결과 요약 (서술형은 이의신청 정정을 반영해 조회할 때 계산) */
  result?: UnitQuizResult
}

export interface UnitQuizSessionSummary {
  id: string
  unitId: string
  unitTitle: string
  roundNo: number
  itemCount: number
  startedAt: ISODateString
  submittedAt?: ISODateString
  accuracy?: number
}

/** 답안 하나. 객관식은 chosenChoice, 서술형은 answer 중 정확히 하나 */
export interface SubmitAnswerItem {
  questionId: string
  chosenChoice?: number
  answer?: string
}

export interface SubmitUnitQuizRequest {
  /** 답한 문항만 보낸다. 보내지 않은 문항은 미응답(행 없음, 0점) */
  answers: SubmitAnswerItem[]
}

/* ---------- 이의신청 (ERD: APPEALS, A-4 HITL) ---------- */

export type AppealStatus = 'ai_reviewing' | 'pending_instructor' | 'corrected' | 'maintained'

/** AI 재평가 항목 (ERD: APPEALS.ai_review_items 항목) */
export interface AiReviewItem {
  rubricId: string
  criterion: string
  points: number
  originalEarned: number
  suggestedEarned: number
  matchedSentence?: string
  source: string
  rationale: string
}

export interface AppealDecision {
  /** 정정 승인(correct) 또는 기존 점수 유지(maintain). 재개 작업 payload의 액션 */
  action: 'correct' | 'maintain'
  /** decision_score: 유지면 최초 총점, 정정이면 승인 점수 */
  decisionScore: number
  /** decision_reason */
  reason: string
  decidedBy: string
  decidedByName: string
  decidedAt: ISODateString
}

export interface Appeal {
  /** appeal_id = approval_id */
  id: string
  attemptId: string
  threadId: string
  /* 아래 5개는 QUIZ_ATTEMPTS·QUESTIONS·USERS 조인 */
  userId: string
  userName: string
  courseId: string
  question: EssayQuestion
  answer: string
  /** 최초 채점 항목 (QUIZ_ATTEMPTS.graded_items) */
  gradedItems: GradedItem[]
  /** 최초 총점 (QUIZ_ATTEMPTS.total_score) */
  originalScore: number
  /** 현재 최종 점수 (QUIZ_ATTEMPTS.final_score) */
  finalScore: number
  reason: string
  status: AppealStatus
  /** ai_review_items, ai_suggested_score */
  aiReview?: { items: AiReviewItem[]; suggestedScore: number }
  /** 강사가 결정했으면 있음. 재개 작업이 끝나기 전에는 status가 아직 pending_instructor다 */
  decision?: AppealDecision
  /** 결정 후 재개 작업 (WORKFLOW_JOBS) */
  job?: WorkflowJob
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

/** 결정 API 응답 (202): 재개 작업이 등록됐다 */
export interface DecisionAccepted<T> {
  job: WorkflowJob
  item: T
}
