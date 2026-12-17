import type { ISODateString } from './common'
import type { Citation, TutorMode } from './tutor'

/** 오탐 판정 에이전트의 1차 분류 (H-6) */
export type AiClassification = 'violation' | 'false_positive' | 'undecided'

export type BlockReportStatus =
  | 'ai_reviewing'
  | 'pending_instructor'
  | 'upheld'
  | 'false_positive'

export interface BlockReport {
  /** approval_id */
  id: string
  threadId: string
  eventId: string
  userId: string
  userName: string
  courseId: string
  question: string
  reporterReason: string
  context: {
    mode: TutorMode
    unitTitle?: string
    examSessionId?: string
    examQuestionPrompt?: string
    examRules?: string
  }
  rule: { id: string; name: string; description: string }
  aiClassification?: { label: AiClassification; rationale: string; confidence: number }
  status: BlockReportStatus
  decision?: {
    action: 'uphold' | 'false_positive'
    reason: string
    decidedBy: string
    decidedByName: string
    decidedAt: ISODateString
  }
  /** 일반 학습 오탐 확정 시: 해당 규칙만 예외로 한 번 재생성한 답변 */
  regenerated?: { answer: string; citations: Citation[]; request_id: string; createdAt: ISODateString }
  /** 모의시험 오탐 확정 시: 시험 종료 후 공개 */
  releaseAfterExam?: boolean
  examEnded?: boolean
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
