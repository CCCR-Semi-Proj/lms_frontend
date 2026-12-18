/**
 * 백엔드와 합의할 공통 규격.
 * 이 폴더(src/api/types)의 타입이 곧 프론트-백엔드 API 명세 초안이다.
 * 필드는 ERD 컬럼을 camelCase로 옮긴 이름을 쓴다. 단, 각 객체의 기본 키는 `id`로 내려준다(예: Appeal.id = appeal_id).
 * 추적 식별자만 ERD·로그와 같은 snake_case를 쓴다(request_id, trace_id, thread_id, approval_id, exam_session_id).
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

/**
 * 강사 결정 후 LangGraph 재개 작업 (ERD: WORKFLOW_JOBS).
 * 결정 API는 작업을 등록하고 바로 202로 응답한다. 점수 정정·답변 재생성은 작업이 끝나야 반영된다.
 */
export type WorkflowJobStatus = 'queued' | 'running' | 'succeeded' | 'retryable_failed' | 'needs_check'

export interface WorkflowJob {
  jobType: 'resume_appeal' | 'resume_block_report'
  subjectId: string
  thread_id: string
  status: WorkflowJobStatus
  attempts: number
  lastError?: string
  createdAt: ISODateString
  updatedAt: ISODateString
}
