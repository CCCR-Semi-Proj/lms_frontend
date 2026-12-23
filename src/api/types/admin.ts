import type { ISODateString, Role } from './common'
import type { BoardState } from './exam'

/* ---------- 사용자·권한 ---------- */
/** ERD: USERS (+ COURSE_MEMBERSHIPS). password_hash는 응답에 넣지 않는다 */
export interface AdminUser {
  id: string
  name: string
  email: string
  role: Role
  /** COURSE_MEMBERSHIPS에서 계산: 수강생은 수강 과목, 강사는 담당 과목 */
  courseIds: string[]
  active: boolean
  lastLoginAt?: ISODateString
}

export interface UpdateUserRequest {
  /** 주면 COURSE_MEMBERSHIPS를 이 목록으로 바꾼다 */
  courseIds?: string[]
  active?: boolean
}

export interface CreateUserRequest {
  name: string
  email: string
  password: string
  role: 'learner' | 'instructor'
  courseIds: string[]
}

export interface RolePermission {
  role: Role
  apis: string[]
  mcpTools: string[]
}

/* ---------- 콘텐츠 ---------- */
export type ContentStatus = 'uploaded' | 'pending' | 'processing' | 'completed' | 'failed'

/** 문서 버전 한 건 (ERD: DOCUMENTS + DOCUMENT_VERSIONS, chunkCount = DOCUMENT_CHUNKS 수) */
export interface ContentDocument {
  docId: string
  fileName: string
  title: string
  courseId: string
  unitId: string
  unitTitle: string
  version: number
  s3Key: string
  status: ContentStatus
  chunkCount: number
  error?: string
  attempts: number
  updatedAt: ISODateString
}

/** multipart/form-data로 보낸다. .pdf·.md·.markdown, 최대 10 MiB(마크다운은 UTF-8, 500,000자 이하) */
export interface UploadContentRequest {
  file: File
  unitId: string
  /** 생략하면 서버가 파일 이름을 쓴다 */
  title?: string
}

/** POST /admin/units */
export interface CreateUnitRequest {
  courseId: string
  title: string
  summary?: string
  sortOrder: number
}

/** 섹션 일괄 등록 항목. (unit_id, key)로 upsert한다 (ERD: SECTIONS.key) */
export interface ImportSectionItem {
  key: string
  title: string
  kind: 'lesson' | 'lab' | 'reference'
  body: string
}

/** GET /admin/units/{id}/sections 항목 (ERD: SECTIONS) */
export interface AdminSection {
  id: string
  key: string
  sortOrder: number
  title: string
  kind: 'lesson' | 'lab' | 'reference'
  body: string
}

export interface ImportSectionsRequest {
  sections: ImportSectionItem[]
}

export interface ImportSectionsResult {
  created: number
  updated: number
}

export interface AdminUnit {
  id: string
  courseId: string
  sortOrder: number
  title: string
  summary: string
  sectionCount: number
  docCount: number
  questionCount: number
  isActive: boolean
}

export interface AdminQuestion {
  id: string
  questionType: 'mcq' | 'essay'
  prompt: string
  difficulty: 'easy' | 'medium' | 'hard' | null
  isActive: boolean
  maxScore: number
}

export interface AdminQuestionDetail extends AdminQuestion {
  choices: string[] | null
  correctChoice: number | null
  explanation: string | null
  rubric: unknown[] | null
}

/* ---------- 하네스 규칙 ---------- */
export type HarnessStage = 'pre' | 'post' | 'limit'

/**
 * 규칙의 현재 버전 (ERD: HARNESS_RULES + 최신 HARNESS_RULE_VERSIONS).
 * blockCount·falsePositiveCount·confirmedFalsePositives는 저장 값이 아니라
 * HARNESS_EVENTS·BLOCK_REPORTS를 rule_id로(버전 구분 없이) 집계한 값이다.
 */
export interface HarnessRule {
  id: string
  stage: HarnessStage
  name: string
  description: string
  enabled: boolean
  threshold?: { label: string; value: number; unit?: string }
  blockCount: number
  falsePositiveCount: number
  /** 강사가 오탐 확정한 건수 (반복 오탐 판단) */
  confirmedFalsePositives: number
  version: number
  updatedAt: ISODateString
  /** 변경한 관리자 이름. 시스템 초기값이면 system */
  updatedBy: string
}

/** 규칙 변경 이력 한 건 (ERD: HARNESS_RULE_VERSIONS) */
export interface HarnessRuleVersion {
  ruleId: string
  version: number
  stage: HarnessStage
  name: string
  description: string
  enabled: boolean
  threshold?: { label: string; value: number; unit?: string }
  updatedAt: ISODateString
  updatedBy: string
}

/** 수정하면 기존 행을 바꾸지 않고 새 버전을 추가한다 */
export interface UpdateRuleRequest {
  enabled?: boolean
  thresholdValue?: number
}

export interface RuleReviewItem {
  ruleId: string
  ruleName: string
  confirmedFalsePositives: number
  recentReports: { reportId: string; question: string; decidedAt: ISODateString }[]
}

/** ERD: SECURITY_INCIDENTS */
export interface SecurityIncident {
  id: string
  /** 관련 HARNESS_EVENTS.event_id */
  eventId?: string
  type: 'prompt_injection' | 'pii_leak' | 'system_anomaly'
  severity: 'low' | 'medium' | 'high'
  userId?: string
  summary: string
  request_id: string
  status: 'open' | 'investigating' | 'resolved'
  createdAt: ISODateString
}

/* ---------- 모델·비용 ---------- */
export type LlmFeature = 'tutor' | 'tutor_rewrite' | 'tutor_rerank' | 'grader' | 'fp_judge' | 'quiz_gen'

export interface ModelSettings {
  // 서버는 기능 전체를 내려준다. 아직 모델을 고르지 않은 기능은 model이 null이다.
  features: { feature: LlmFeature; label: string; model: string | null }[]
  availableModels: { id: string; provider: 'bedrock' | 'openai'; inputPer1k: number; outputPer1k: number }[]
  perLearnerDailyTokenLimit: number
  dailyBudgetUsd: number
  todaySpendUsd: number
  configVersion: number
}

export interface UpdateModelSettingsRequest {
  features?: { feature: LlmFeature; model: string }[]
  perLearnerDailyTokenLimit?: number
}

/* ---------- 감사 로그 ---------- */
/** ERD: AUDIT_LOGS. before/after에는 비밀번호 등 비밀값을 넣지 않는다 */
export interface AuditLog {
  id: string
  /** 실제 사용자면 USERS.user_id, 시스템·에이전트면 없음 */
  actorUserId?: string
  actorName: string
  actorRole: Role | 'system' | 'agent'
  action: string
  targetType?: string
  targetId?: string
  before?: unknown
  after?: unknown
  request_id: string
  trace_id?: string
  thread_id?: string
  exam_session_id?: string
  approval_id?: string
  approvalType?: 'appeal' | 'block_report'
  /** 강사 결정으로 그래프를 재개할 때 전달한 액션 요약 */
  resume?: { action: string; thread_id: string; subjectId: string }
  createdAt: ISODateString
}

/* ---------- 모델 비교·트레이스 ---------- */
export interface ModelEvalRow {
  model: string
  provider: 'bedrock' | 'openai'
  promptVersion: string
  questions: number
  accuracy: number
  citationMatch: number
  avgLatencyMs: number
  p95LatencyMs: number
  avgInputTokens: number
  avgOutputTokens: number
  costPer100Usd: number
  blockRate: number
}

export interface HarnessEvalSummary {
  totalEvents: number
  /** 평가 결과가 없으면 null */
  accuracy: number | null
  undecidedRate: number | null
  falsePositiveRate: number | null
  missRate: number | null
  missedViolations: number | null
}

export interface EvalDashboard {
  runAt: ISODateString | null
  rows: ModelEvalRow[]
  harness: HarnessEvalSummary
  appeals: { processed: number; correctionRate: number | null; aiInstructorAgreement: number | null }
}

/** DB에 남은 기록 하나. name은 kind에 따라 튜터 모드·모델 ID·규칙 ID·감사 action이다 */
export interface TraceEvent {
  kind: 'tutor_turn' | 'model_call' | 'harness_check' | 'audit'
  name: string
  status: string | null
  createdAt: ISODateString
  durationMs: number | null
}

export interface TraceSummary {
  request_id: string
  trace_id: string
  startedAt: ISODateString
  updatedAt: ISODateString
  eventCount: number
  grafanaUrl?: string | null
}

export interface TraceDetail extends TraceSummary {
  events: TraceEvent[]
}

/* ---------- 시스템 상태 ---------- */
export interface SystemStatus {
  version: string
  imageTag: string
  gitCommit: string
  deployedAt: ISODateString
  configVersion: number
  services: { name: string; replicas: { ready: number; desired: number }; pods: { name: string; node: string; az: string; status: string }[] }[]
  links: { label: string; url: string }[]
}

/* ---------- 비전 관제 ---------- */
export interface VisionCandidate {
  exam_session_id: string
  userId: string
  learnerName: string
  state: BoardState
  stateLabel: string
  lastHeartbeatAt: ISODateString
  lastInferenceAt: ISODateString
  modelVersion: string
  fps: number
  confidence?: number
}

export interface VisionCourseBoard {
  courseId: string
  courseTitle: string
  candidates: VisionCandidate[]
  counts: Record<BoardState, number>
  alarm: { threshold: number; triggered: boolean; channel: string }
}

export interface VisionEvent {
  id: string
  exam_session_id: string
  learnerName: string
  courseId: string
  from: BoardState | null
  to: BoardState
  createdAt: ISODateString
}

export interface EdgeModelStat {
  version: string
  precision: 'FP32' | 'INT8'
  fileSizeMb: number
  latencyMs: number
  fps: number
  memoryMb: number
  precisionMetric: number
  recall: number
  missedSeated: number
  activeClients: number
}

export interface VisionBoard {
  generatedAt: ISODateString
  refreshSec: number
  courses: VisionCourseBoard[]
  events: VisionEvent[]
  models: EdgeModelStat[]
}
