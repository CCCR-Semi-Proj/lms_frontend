import type { ISODateString, WorkflowJob } from './common'
import type { Citation, TutorMode } from './tutor'

/** 오탐 판정 에이전트의 1차 분류 (H-6) */
export type AiClassification = 'violation' | 'false_positive' | 'undecided'

export type BlockReportStatus = 'ai_reviewing' | 'pending_instructor' | 'upheld' | 'false_positive'

/** 차단 당시 문맥 (ERD: BLOCK_REPORTS.context_snapshot) */
export interface BlockContextSnapshot {
  mode: TutorMode
  unitTitle?: string
  examSessionId?: string
  examQuestionId?: string
  examQuestionPrompt?: string
  examRules?: string
}

/** 차단 신고 (ERD: BLOCK_REPORTS) */
export interface BlockReport {
  /** report_id = approval_id */
  id: string
  eventId: string
  threadId: string
  /* 아래 4개는 HARNESS_EVENTS → TUTOR_TURNS → TUTOR_THREADS·USERS 조인 */
  userId: string
  userName: string
  courseId: string
  /** 차단된 질문 (TUTOR_TURNS.safe_message) */
  question: string
  reporterReason: string
  context: BlockContextSnapshot
  /** 적용 규칙 (HARNESS_EVENTS.rule_id·rule_version → HARNESS_RULE_VERSIONS) */
  rule: { id: string; version: number; name: string; description: string }
  aiClassification?: { label: AiClassification; rationale: string; confidence: number }
  status: BlockReportStatus
  decision?: {
    action: 'uphold' | 'false_positive'
    reason: string
    decidedBy: string
    decidedByName: string
    decidedAt: ISODateString
  }
  /** 신고에 묶인 1회용 재생성 예외를 쓴 시각 */
  exceptionConsumedAt?: ISODateString
  /** 재생성 답변을 공개한 시각. 시험 질문은 제출·시간 종료 이후에만 공개 */
  releasedAt?: ISODateString
  /** 공개된 재생성 답변 (regenerated_turn_id → TUTOR_TURNS). releasedAt 전에는 없음 */
  regenerated?: { turnId: string; answer: string; citations: Citation[]; request_id: string; createdAt: ISODateString }
  /** 결정 후 재개 작업 (WORKFLOW_JOBS) */
  job?: WorkflowJob
  createdAt: ISODateString
}

export interface CreateBlockReportRequest {
  eventId: string
  reason: string
}

export interface BlockReportDecisionRequest {
  action: 'uphold' | 'false_positive'
  reason: string
}
