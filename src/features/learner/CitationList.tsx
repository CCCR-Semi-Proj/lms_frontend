import { FileText } from 'lucide-react'
import { useMemo, useState } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Citation } from '@/api/types'
import { Modal, proseComponents } from '@/components/ui'

/** 같은 단원·섹션에서 나온 청크는 한 항목으로 묶는다. 번호는 묶인 항목 기준(1부터) */
export interface CitationGroup {
  n: number
  unitTitle: string
  title: string
  excerpts: string[]
  sourceUrl?: string
}

export function groupCitations(citations: Citation[]): CitationGroup[] {
  const map = new Map<string, CitationGroup>()
  for (const c of citations) {
    const key = `${c.unitId}\u0000${c.title}`
    let g = map.get(key)
    if (!g) {
      g = { n: map.size + 1, unitTitle: c.unitTitle, title: c.title, excerpts: [], sourceUrl: c.sourceUrl }
      map.set(key, g)
    }
    const ex = c.excerpt.trim()
    if (ex && !g.excerpts.includes(ex)) g.excerpts.push(ex)
  }
  return [...map.values()]
}

const MARKER = /\[(\d{1,2})\]/g
const CITE_PREFIX = '#cite-'

/** 말풍선용: 제목은 본문 크기에 가깝게 줄이고, 단락 간격은 좁게 둔다 */
const heading = ({ children }: { children?: React.ReactNode }) => <p className="pt-1 font-semibold text-slate-900">{children}</p>
const bubbleComponents: Components = {
  ...proseComponents,
  h1: heading,
  h2: heading,
  h3: heading,
  h4: heading,
  ul: ({ children }) => <ul className="list-disc space-y-0.5 pl-5 marker:text-brand-500">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal space-y-0.5 pl-5 marker:text-slate-500">{children}</ol>,
}

/** 유효한 [n] → 마크다운 링크 [n](#cite-n). 그대로 두면 일반 텍스트 [n]이다 */
function linkMarkers(text: string, valid: Set<number>): string {
  return text.replace(MARKER, (m, d) => (valid.has(Number(d)) ? `[${d}](${CITE_PREFIX}${d})` : m))
}

/** 마크다운은 한 줄 바꿈을 무시하므로, 단독 줄바꿈은 강제 줄바꿈(공백 2칸)으로 바꿔 모델이 쓴 줄 구분을 지킨다 */
function keepLineBreaks(text: string): string {
  return text.replace(/(?<!\n)\n(?!\n)/g, '  \n')
}

/**
 * 답변 본문(마크다운) + 근거 번호 칩 + 근거 모달.
 * 본문에 `[1]` 같은 마커가 있고 해당 번호의 근거가 있으면 클릭 가능한 칩으로 바꾼다. 없으면 본문은 그대로 둔다.
 */
export function AnswerWithCitations({ answer, citations }: { answer: string; citations: Citation[] }) {
  const groups = useMemo(() => groupCitations(citations), [citations])
  const [openN, setOpenN] = useState<number | null>(null)
  const valid = useMemo(() => new Set(groups.map((g) => g.n)), [groups])
  const source = useMemo(() => keepLineBreaks(linkMarkers(answer, valid)), [answer, valid])
  const components = useMemo<Components>(
    () => ({
      ...bubbleComponents,
      a: ({ href, children }) =>
        href?.startsWith(CITE_PREFIX) ? (
          <button onClick={() => setOpenN(Number(href.slice(CITE_PREFIX.length)))} className="mx-0.5 inline-flex size-4 -translate-y-0.5 items-center justify-center rounded-full bg-brand-100 align-middle text-[10px] font-semibold text-brand-700 hover:bg-brand-200" aria-label={`근거 ${children} 보기`}>
            {children}
          </button>
        ) : (
          <a href={href} target="_blank" rel="noopener noreferrer" className="text-brand-600 underline underline-offset-2 hover:text-brand-700">
            {children}
          </a>
        ),
    }),
    [],
  )

  return (
    <>
      <div className="space-y-2 text-sm leading-relaxed text-slate-800">
        <Markdown remarkPlugins={[remarkGfm]} components={components}>
          {source}
        </Markdown>
      </div>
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
              {g.sourceUrl?.startsWith('https://docs.aws.amazon.com/') && (
                <a href={g.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-1 block text-xs text-brand-700 underline underline-offset-2">AWS 공식 문서 보기</a>
              )}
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
