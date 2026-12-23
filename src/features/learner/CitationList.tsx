import { FileText } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import type { Citation } from '@/api/types'
import { Modal } from '@/components/ui'

/** 같은 단원·섹션에서 나온 청크는 한 항목으로 묶는다. 번호는 묶인 항목 기준(1부터) */
export interface CitationGroup {
  n: number
  unitTitle: string
  title: string
  excerpts: string[]
}

export function groupCitations(citations: Citation[]): CitationGroup[] {
  const map = new Map<string, CitationGroup>()
  for (const c of citations) {
    const key = `${c.unitId}\u0000${c.title}`
    let g = map.get(key)
    if (!g) {
      g = { n: map.size + 1, unitTitle: c.unitTitle, title: c.title, excerpts: [] }
      map.set(key, g)
    }
    const ex = c.excerpt.trim()
    if (ex && !g.excerpts.includes(ex)) g.excerpts.push(ex)
  }
  return [...map.values()]
}

const MARKER = /\[(\d{1,2})\]/g

/**
 * 답변 본문 + 근거 번호 칩 + 근거 모달.
 * 본문에 `[1]` 같은 마커가 있고 해당 번호의 근거가 있으면 클릭 가능한 칩으로 바꾼다. 없으면 본문은 그대로 둔다.
 */
export function AnswerWithCitations({ answer, citations }: { answer: string; citations: Citation[] }) {
  const groups = useMemo(() => groupCitations(citations), [citations])
  const [openN, setOpenN] = useState<number | null>(null)
  const valid = new Set(groups.map((g) => g.n))

  const parts: (string | number)[] = []
  let last = 0
  for (const m of answer.matchAll(MARKER)) {
    const n = Number(m[1])
    if (!valid.has(n)) continue
    parts.push(answer.slice(last, m.index), n)
    last = m.index + m[0].length
  }
  parts.push(answer.slice(last))

  return (
    <>
      <p className="whitespace-pre-wrap text-slate-800">
        {parts.map((p, i) =>
          typeof p === 'number' ? (
            <button key={i} onClick={() => setOpenN(p)} className="mx-0.5 inline-flex size-4 -translate-y-0.5 items-center justify-center rounded-full bg-brand-100 align-middle text-[10px] font-semibold text-brand-700 hover:bg-brand-200" aria-label={`근거 ${p} 보기`}>
              {p}
            </button>
          ) : (
            <Fragment key={i}>{p}</Fragment>
          ),
        )}
      </p>
      {groups.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-500">근거 {groups.length}건</span>
          {groups.map((g) => (
            <button key={g.n} onClick={() => setOpenN(g.n)} className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:border-brand-500 hover:text-brand-700">
              <span className="font-semibold text-brand-700">{g.n}</span>
              <span className="truncate">{g.title}</span>
            </button>
          ))}
        </div>
      )}
      <Modal open={openN !== null} onClose={() => setOpenN(null)} title="답변 근거" width="max-w-2xl">
        <div className="max-h-[70vh] space-y-3 overflow-y-auto">
          {groups.map((g) => (
            <section key={g.n} ref={(el) => { if (el && g.n === openN) el.scrollIntoView({ block: 'nearest' }) }} className={g.n === openN ? 'rounded-lg border border-brand-500 bg-brand-50/40 p-3' : 'rounded-lg border border-slate-200 p-3'}>
              <div className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
                <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">{g.n}</span>
                <FileText className="size-3.5 shrink-0 text-slate-400" />
                <span className="min-w-0">
                  {g.unitTitle} › {g.title}
                </span>
              </div>
              <div className="mt-2 space-y-2">
                {g.excerpts.map((e, i) => (
                  <p key={i} className="whitespace-pre-wrap border-l-2 border-slate-200 pl-3 text-xs leading-relaxed text-slate-600">
                    {e}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </Modal>
    </>
  )
}
