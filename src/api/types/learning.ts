import type { ISODateString } from './common'

export interface Course {
  id: string
  title: string
  code: string
}

export type SectionKind = 'lesson' | 'lab' | 'reference'

export interface Section {
  id: string
  title: string
  kind: SectionKind
  /** 간단한 마크다운(문단, '- ' 목록, '## ' 소제목) */
  body: string
  /** 근거로 표시할 원본 문서 */
  source: { docId: string; docVersion: number; title: string; url?: string }
}

export interface UnitSummary {
  id: string
  courseId: string
  order: number
  title: string
  summary: string
  sectionCount: number
  completedSectionIds: string[]
  /** 모든 섹션을 완료하면 단원 완료 (완료 기준) */
  completed: boolean
}

export interface UnitDetail extends UnitSummary {
  sections: Section[]
}

export interface UnitProgress {
  unitId: string
  title: string
  order: number
  progressRate: number // 0~1
  quizAccuracy: number | null // 0~1, 응시 기록 없으면 null
  quizAttempts: number
  completed: boolean
}

export interface CoachSuggestion {
  id: string
  title: string
  detail: string
  unitId?: string
}

export interface ProgressReport {
  userId: string
  courseId: string
  overallProgress: number
  completedUnits: number
  totalUnits: number
  quizAccuracy: number | null
  studyStreakDays: number
  units: UnitProgress[]
  weakUnitIds: string[]
  /** 조별 학습 기능 자리: 약점 분석·학습 코치 */
  coach: CoachSuggestion[]
  updatedAt: ISODateString
}
