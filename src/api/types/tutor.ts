import type { ISODateString, TraceIds } from './common'

export type TutorMode = 'study' | 'exam'

export interface TutorAskRequest {
  courseId: string
  /** 새 대화면 생략 → 서버가 thread_id 발급 (ERD: TUTOR_THREADS) */
  threadId?: string
  /** 지금 보고 있는 단원. 검색 범위 = 완료 단원 + 현재 단원 */
  unitId?: string
  message: string
  mode: TutorMode
  /** mode=exam이면 필수 */
  examSessionId?: string
  /** 시험 중 보고 있는 문항. 회차 안의 ID (EXAM_SESSION_QUESTIONS.exam_question_id) */
  examQuestionId?: string
}

/** 인용 (ERD: TUTOR_TURNS.citations 항목). 생성 당시 발췌문을 보존한다 */
export interface Citation {
  unitId: string
  /** UNITS.title (조인) */
  unitTitle: string
  sectionId: string
  /** SECTIONS.title (조인) */
  sectionTitle: string
  docId: string
  docVersion: number
  /** 문서 버전 제목 (DOCUMENT_VERSIONS.title) */
  title: string
  excerpt: string
  score: number
}

export interface BlockInfo {
  /** HARNESS_EVENTS.event_id. 오탐 신고 시 사용 */
  eventId: string
  ruleId: string
  ruleVersion: number
  ruleName: string
  stage: 'pre' | 'post' | 'limit'
  reason: string
}

/** LLM_USAGE에서 이 요청(request_id)의 호출을 합산한 값 */
export interface TutorUsage {
  model: string
  inputTokens: number
  outputTokens: number
  latencyMs: number
  costUsd: number
}

/** 튜터 질문 한 건의 처리 결과 (ERD: TUTOR_TURNS) */
export interface TutorResponse extends TraceIds {
  /** turn_id */
  turnId: string
  thread_id: string
  status: 'answered' | 'not_found' | 'blocked'
  /** 개인정보 마스킹 등을 적용해 저장·모델 전달에 쓴 질문 (safe_message) */
  safeMessage: string
  answer: string
  citations: Citation[]
  block?: BlockInfo
  usage?: TutorUsage
  createdAt: ISODateString
}

export interface TutorMessage {
  role: 'user' | 'assistant'
  content: string
  response?: TutorResponse
}
