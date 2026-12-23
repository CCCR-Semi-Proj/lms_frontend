/**
 * 도메인별 API 함수. 경로와 요청·응답 타입이 백엔드 명세 초안이다.
 * (README의 "API 엔드포인트" 표와 같은 내용)
 */
import { api, newIdempotencyKey } from '../client'
import type * as T from '../types'

export const authApi = {
  login: (body: T.LoginRequest) => api.post<T.LoginResponse>('/auth/login', body),
  me: () => api.get<T.User>('/auth/me'),
  testAccounts: () => api.get<T.TestAccount[]>('/auth/test-accounts'),
}

export const learningApi = {
  courses: () => api.get<T.Course[]>('/courses'),
  units: (courseId: string) => api.get<T.UnitSummary[]>(`/courses/${courseId}/units`),
  unit: (unitId: string) => api.get<T.UnitDetail>(`/units/${unitId}`),
  completeSection: (unitId: string, sectionId: string) =>
    api.post<T.UnitSummary>(`/units/${unitId}/sections/${sectionId}/complete`),
  progress: (userId: string, courseId: string) =>
    api.get<T.ProgressReport>(`/learners/${userId}/progress`, { courseId }),
}

export const tutorApi = {
  ask: (body: T.TutorAskRequest) => api.post<T.TutorResponse>('/tutor/ask', body),
}

export const quizApi = {
  /** 단원별 확인 문제: 새 회차를 시작한다 (최대 20문항) */
  startSession: (unitId: string) => api.post<T.UnitQuizSession>(`/units/${unitId}/quiz-sessions`),
  sessions: () => api.get<T.UnitQuizSessionSummary[]>('/quiz-sessions'),
  session: (sessionId: string) => api.get<T.UnitQuizSession>(`/quiz-sessions/${sessionId}`),
  submit: (sessionId: string, body: T.SubmitUnitQuizRequest) => api.post<T.UnitQuizSession>(`/quiz-sessions/${sessionId}/submit`, body),
  /** 내 답안 기록 (QUIZ_ATTEMPTS) */
  myAttempts: () => api.get<T.QuizAttempt[]>('/quiz-attempts'),
}

export const appealApi = {
  create: (body: T.CreateAppealRequest) =>
    api.post<T.Appeal>('/appeals', body, { idempotencyKey: newIdempotencyKey() }),
  mine: () => api.get<T.Appeal[]>('/appeals'),
}

export const blockReportApi = {
  create: (body: T.CreateBlockReportRequest) =>
    api.post<T.BlockReport>('/block-reports', body, { idempotencyKey: newIdempotencyKey() }),
  mine: () => api.get<T.BlockReport[]>('/block-reports'),
}

export const examApi = {
  start: (body: T.StartExamRequest) => api.post<T.ExamSession>('/exams/sessions', body),
  list: (courseId?: string) => api.get<T.ExamSummary[]>('/exams/sessions', { courseId }),
  current: () => api.get<T.ExamSession | null>('/exams/sessions/current'),
  submit: (examSessionId: string, body: T.SubmitExamRequest) =>
    api.post<T.ExamResult>(`/exams/sessions/${examSessionId}/submit`, body),
  result: (examSessionId: string) => api.get<T.ExamResult>(`/exams/sessions/${examSessionId}/result`),
}

export const visionApi = {
  send: (body: T.VisionMessage) => api.post<{ accepted: boolean }>('/vision/events', body),
}

/** 강사 HITL 승인함 */
export const hitlApi = {
  appeals: (status?: 'pending' | 'done') => api.get<T.Appeal[]>('/hitl/appeals', { status }),
  blockReports: (status?: 'pending' | 'done') => api.get<T.BlockReport[]>('/hitl/block-reports', { status }),
  /** 202: 결정을 기록하고 재개 작업을 등록한다 */
  decideAppeal: (id: string, body: T.AppealDecisionRequest, idempotencyKey: string) =>
    api.post<T.DecisionAccepted<T.Appeal>>(`/hitl/appeals/${id}/decision`, body, { idempotencyKey }),
  decideBlockReport: (id: string, body: T.BlockReportDecisionRequest, idempotencyKey: string) =>
    api.post<T.DecisionAccepted<T.BlockReport>>(`/hitl/block-reports/${id}/decision`, body, { idempotencyKey }),
}

export const adminApi = {
  courses: () => api.get<T.Course[]>('/admin/courses'),
  users: () => api.get<T.AdminUser[]>('/admin/users'),
  createUser: (body: T.CreateUserRequest) => api.post<T.AdminUser>('/admin/users', body),
  updateUser: (id: string, body: T.UpdateUserRequest) => api.patch<T.AdminUser>(`/admin/users/${id}`, body),
  permissions: () => api.get<T.RolePermission[]>('/admin/permissions'),

  units: () => api.get<T.AdminUnit[]>('/admin/units'),
  createUnit: (body: T.CreateUnitRequest) => api.post<T.AdminUnit>('/admin/units', body),
  updateUnit: (id: string, body: Partial<Pick<T.AdminUnit, 'title' | 'summary'>>) =>
    api.patch<T.AdminUnit>(`/admin/units/${id}`, body),
  deactivateUnit: (id: string) => api.delete<void>(`/admin/units/${encodeURIComponent(id)}`),
  unitSections: (unitId: string) => api.get<T.AdminSection[]>(`/admin/units/${unitId}/sections`),
  importSections: (unitId: string, body: T.ImportSectionsRequest) =>
    api.post<T.ImportSectionsResult>(`/admin/units/${unitId}/sections:import`, body),
  importQuestions: (unitId: string, questions: unknown[]) =>
    api.post<T.ImportSectionsResult>(`/admin/units/${unitId}/questions:import`, questions),
  unitQuestions: (unitId: string) => api.get<T.AdminQuestion[]>(`/admin/units/${encodeURIComponent(unitId)}/questions`),
  unitQuestion: (unitId: string, questionId: string) =>
    api.get<T.AdminQuestionDetail>(`/admin/units/${encodeURIComponent(unitId)}/questions/${encodeURIComponent(questionId)}`),
  deactivateQuestion: (unitId: string, questionId: string) =>
    api.delete<void>(`/admin/units/${encodeURIComponent(unitId)}/questions/${encodeURIComponent(questionId)}`),
  contents: () => api.get<T.ContentDocument[]>('/admin/contents'),
  upload: (req: T.UploadContentRequest) => {
    const form = new FormData()
    form.append('file', req.file)
    form.append('unitId', req.unitId)
    if (req.title) form.append('title', req.title)
    return api.post<T.ContentDocument>('/admin/contents', form)
  },
  reprocess: (docId: string) => api.post<T.ContentDocument>(`/admin/contents/${docId}/reprocess`),

  rules: () => api.get<T.HarnessRule[]>('/admin/harness/rules'),
  updateRule: (id: string, body: T.UpdateRuleRequest) => api.patch<T.HarnessRule>(`/admin/harness/rules/${id}`, body),
  ruleVersions: (id: string) => api.get<T.HarnessRuleVersion[]>(`/admin/harness/rules/${id}/versions`),
  ruleReviewQueue: () => api.get<T.RuleReviewItem[]>('/admin/harness/review-queue'),
  incidents: () => api.get<T.SecurityIncident[]>('/admin/harness/incidents'),

  modelSettings: () => api.get<T.ModelSettings>('/admin/models/settings'),
  updateModelSettings: (body: T.UpdateModelSettingsRequest) => api.put<T.ModelSettings>('/admin/models/settings', body),

  auditLogs: () => api.get<T.AuditLog[]>('/admin/audit-logs'),
  evals: () => api.get<T.EvalDashboard>('/admin/evals/dashboard'),
  traces: () => api.get<T.TraceSummary[]>('/admin/traces'),
  trace: (requestId: string) => api.get<T.TraceDetail>(`/admin/traces/${requestId}`),
  system: () => api.get<T.SystemStatus>('/admin/system/status'),
  visionBoard: () => api.get<T.VisionBoard>('/admin/vision/board'),
}
