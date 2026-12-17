/**
 * 백엔드와 합의할 공통 규격.
 * 이 폴더(src/api/types)의 타입이 곧 프론트-백엔드 API 명세 초안이다.
 */

export type Role = 'learner' | 'instructor' | 'admin'

/** 모든 오류 응답의 공통 형식 */
export interface ApiErrorBody {
  code: string
  message: string
  request_id: string
}

/** 추적 식별자 (H-1). 응답에 포함되어 화면에서 확인할 수 있다. */
export interface TraceIds {
  request_id: string
  trace_id: string
  thread_id?: string
  approval_id?: string
  exam_session_id?: string
}

export type ISODateString = string
