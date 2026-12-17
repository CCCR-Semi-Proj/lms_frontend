import type { ISODateString, Role } from './common'
import type { BoardState } from './exam'

/* ---------- 사용자·권한 ---------- */
export interface AdminUser {
  id: string
  name: string
  email: string
  role: Role
  courseIds: string[]
  active: boolean
  lastLoginAt?: ISODateString
}

export interface UpdateUserRequest {
  role?: Role
  courseIds?: string[]
  active?: boolean
}

export interface RolePermission {
  role: Role
  apis: string[]
  mcpTools: string[]
}

/* ---------- 콘텐츠 ---------- */
export type ContentStatus = 'uploaded' | 'processing' | 'completed' | 'failed'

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
  duplicateChunks: number
  error?: string
  attempts: number
  updatedAt: ISODateString
}

export interface UploadContentRequest {
  fileName: string
  title: string
  unitId: string
}

export interface AdminUnit {
  id: string
  courseId: string
  order: number
  title: string
  summary: string
  sectionCount: number
  docCount: number
}

/* ---------- 하네스 규칙 ---------- */
export type HarnessStage = 'pre' | 'post' | 'limit'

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
  updatedBy: string
}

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

export interface SecurityIncident {
  id: string
  type: 'prompt_injection' | 'pii_leak' | 'system_anomaly'
  severity: 'low' | 'medium' | 'high'
  userId?: string
  summary: string
  request_id: string
  status: 'open' | 'investigating' | 'resolved'
  createdAt: ISODateString
}

/* ---------- 모델·비용 ---------- */
export type LlmFeature = 'tutor' | 'grader' | 'fp_judge' | 'quiz_gen'

export interface ModelSettings {
  features: { feature: LlmFeature; label: string; model: string }[]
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
export interface AuditLog {
  id: string
  actorId: string
  actorName: string
  actorRole: Role | 'system' | 'agent'
  action: string
  target: string
  before?: unknown
  after?: unknown
  request_id?: string
  approval_id?: string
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
  accuracy: number
  undecidedRate: number
  falsePositiveRate: number
  missRate: number
  missedViolations: number
}

export interface EvalDashboard {
  runAt: ISODateString
  rows: ModelEvalRow[]
  harness: HarnessEvalSummary
  appeals: { processed: number; correctionRate: number | null; aiInstructorAgreement: number | null }
}

export interface TraceSpan {
  spanId: string
  parentId?: string
  name: string
  kind: 'node' | 'tool' | 'llm' | 'harness' | 'db' | 'http'
  startMs: number
  durationMs: number
  status: 'ok' | 'blocked' | 'error'
  attributes: Record<string, string | number>
}

export interface TraceSummary {
  request_id: string
  trace_id: string
  thread_id?: string
  user_id: string
  name: string
  status: 'ok' | 'blocked' | 'error'
  durationMs: number
  createdAt: ISODateString
}

export interface TraceDetail extends TraceSummary {
  spans: TraceSpan[]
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
