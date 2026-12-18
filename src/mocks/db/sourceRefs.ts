import { UNITS } from './content'

/** 출제 근거 (ERD: QUESTIONS.source_refs 항목) */
export interface SourceRef {
  docId: string
  docVersion: number
  unitId: string
  chunkNo: number
  excerpt: string
}

/** 단원 첫 섹션의 원본 문서를 출제 근거로 쓴다 (목) */
export function defaultSourceRefs(unitId: string): SourceRef[] {
  const unit = UNITS.find((u) => u.id === unitId)!
  const sec = unit.sections.find((s) => s.source)
  if (!sec?.source) return []
  const excerpt = sec.body.split('\n').find((l) => l.trim() && !l.startsWith('## '))?.replace(/^- /, '') ?? sec.title
  return [{ docId: sec.source.docId, docVersion: sec.source.docVersion, unitId, chunkNo: 1, excerpt }]
}

