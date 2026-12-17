import type { ISODateString, TraceIds } from './common'

export type TutorMode = 'study' | 'exam'

export interface TutorAskRequest {
  courseId: string
  /** 새 대화면 생략 → 서버가 thread_id 발급 */
  threadId?: string
  /** 지금 보고 있는 단원. 검색 범위 = 완료 단원 + 현재 단원 */
  unitId?: string
  message: string
  mode: TutorMode
  examSessionId?: string
  examQuestionId?: string
}

export interface Citation {
  docId: string
  docVersion: number
  unitId: string
  unitTitle: string
  sectionTitle: string
  snippet: string
  score: number
}

export interface BlockInfo {
  /** 하네스 이벤트 ID. 오탐 신고 시 사용 */
  eventId: string
  ruleId: string
  ruleName: string
  stage: 'pre' | 'post' | 'limit'
  reason: string
}

export interface TutorUsage {
  model: string
  inputTokens: number
  outputTokens: number
  latencyMs: number
  costUsd: number
}

export interface TutorResponse extends TraceIds {
  thread_id: string
  status: 'answered' | 'not_found' | 'blocked'
  answer: string
  citations: Citation[]
  block?: BlockInfo
  /** 개인정보 마스킹이 적용됐을 때 모델에 전달된 질문 */
  maskedMessage?: string
  usage?: TutorUsage
  createdAt: ISODateString
}

export interface TutorMessage {
  role: 'user' | 'assistant'
  content: string
  response?: TutorResponse
}
