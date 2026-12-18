import type { ISODateString } from './common'

/** ERD: COURSES */
export interface Course {
  id: string
  title: string
}

export type SectionKind = 'lesson' | 'lab' | 'reference'

/** ERD: SECTIONS */
export interface Section {
  id: string
  sortOrder: number
  title: string
  kind: SectionKind
  /** 간단한 마크다운(문단, '- ' 목록, '## ' 소제목) */
  body: string
  /** 원본 문서 버전 (doc_id·doc_version → DOCUMENT_VERSIONS.title) */
  source: { docId: string; docVersion: number; title: string }
}

/** ERD: UNITS + 내 SECTION_COMPLETIONS */
export interface UnitSummary {
  id: string
  courseId: string
  sortOrder: number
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
  sortOrder: number
  progressRate: number // 0~1
  /** 단원 문제 답안(QUIZ_ATTEMPTS)의 final_score ÷ max_score 평균, 0~1. 답안이 없으면 null */
  quizAccuracy: number | null
  /** 제출한 확인 문제 회차 수 */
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
