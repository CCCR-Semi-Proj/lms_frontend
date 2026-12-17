import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { adminApi } from '@/api/endpoints'
import type { TraceSpan } from '@/api/types'
import { Badge, Card, cn, Empty, PageHeader, Spinner, Stat, Table, Td } from '@/components/ui'
import { dateTime, pct, usd } from '@/lib/format'

export function EvalsPage() {
  const ev = useQuery({ queryKey: ['admin', 'evals'], queryFn: adminApi.evals })
  const traces = useQuery({ queryKey: ['admin', 'traces'], queryFn: adminApi.traces, refetchInterval: 10_000 })
  const [sel, setSel] = useState<string>()
  const selected = sel ?? traces.data?.[0]?.request_id
  const trace = useQuery({ queryKey: ['admin', 'trace', selected], queryFn: () => adminApi.trace(selected!), enabled: !!selected })

  if (ev.isLoading) return <Spinner />
  const d = ev.data!
  const chart = d.rows.map((r) => ({ name: r.model.replace(/^(bedrock|openai)\//, ''), 정답률: +(r.accuracy * 100).toFixed(1), 근거일치: +(r.citationMatch * 100).toFixed(1) }))

  return (
    <>
      <PageHeader title="모델 비교·트레이스" desc={`평가 문제 ${d.rows[0]?.questions ?? 0}개 · LiteLLM 경유 · 실행 ${dateTime(d.runAt)} (목 데이터)`} />

      <div className="grid gap-3 md:grid-cols-6">
        <Stat label="오탐 판정 정확도" value={pct(d.harness.accuracy)} sub={`이벤트 ${d.harness.totalEvents}개 · 보류율 ${pct(d.harness.undecidedRate)}`} />
        <Stat label="오탐률" value={pct(d.harness.falsePositiveRate)} />
        <Stat label="미탐률" value={pct(d.harness.missRate)} />
        <Stat label="놓친 위반 수" value={d.harness.missedViolations} tone={d.harness.missedViolations ? 'red' : 'green'} />
        <Stat label="성적 정정률" value={pct(d.appeals.correctionRate)} sub={`처리 완료 ${d.appeals.processed}건`} />
        <Stat label="AI·강사 일치율" value={pct(d.appeals.aiInstructorAgreement)} sub={d.appeals.processed ? '' : '분모 0 → N/A'} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card title="모델별 비교" bodyClassName="p-0">
          <Table head={['모델', '프롬프트', '정답률', '근거 일치', '평균 지연', 'p95', '토큰(in/out)', '100건 비용', '차단률']}>
            {d.rows.map((r) => (
              <tr key={r.model}>
                <Td>
                  <div className="font-mono text-xs">{r.model}</div>
                  <Badge tone={r.provider === 'bedrock' ? 'amber' : 'gray'}>{r.provider}</Badge>
                </Td>
                <Td className="text-xs">{r.promptVersion}</Td>
                <Td className="font-semibold">{pct(r.accuracy, 1)}</Td>
                <Td>{pct(r.citationMatch, 1)}</Td>
                <Td>{r.avgLatencyMs}ms</Td>
                <Td>{r.p95LatencyMs}ms</Td>
                <Td className="text-xs">{r.avgInputTokens}/{r.avgOutputTokens}</Td>
                <Td>{usd(r.costPer100Usd)}</Td>
                <Td>{pct(r.blockRate, 1)}</Td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="정답률·근거 일치">
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={chart}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis unit="%" domain={[0, 100]} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={36} />
                <Tooltip formatter={(v) => `${v}%`} />
                <Bar dataKey="정답률" fill="#3b6cf6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="근거일치" fill="#a78bfa" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <Card title="최근 요청" bodyClassName="p-0">
          {traces.data?.length ? (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {traces.data.map((t) => (
                <li key={t.request_id}>
                  <button onClick={() => setSel(t.request_id)} className={cn('w-full px-4 py-2 text-left hover:bg-slate-50', selected === t.request_id && 'bg-brand-50')}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">{t.name}</span>
                      <Badge tone={t.status === 'ok' ? 'green' : t.status === 'blocked' ? 'red' : 'amber'}>{t.status}</Badge>
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">{t.request_id} · {t.durationMs}ms · {dateTime(t.createdAt)}</div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-4"><Empty>학습자로 튜터에게 질문하면 트레이스가 쌓입니다.</Empty></div>
          )}
        </Card>
        <Card title="요청 하나의 트레이스">
          {trace.data ? (
            <>
              <div className="mb-3 flex flex-wrap gap-x-3 font-mono text-[11px] text-slate-500">
                <span>request_id={trace.data.request_id}</span>
                <span>trace_id={trace.data.trace_id.slice(0, 16)}</span>
                <span>thread_id={trace.data.thread_id}</span>
                <span>user_id={trace.data.user_id}</span>
              </div>
              <Waterfall spans={trace.data.spans} total={trace.data.durationMs} />
            </>
          ) : (
            <Empty>요청을 선택하세요.</Empty>
          )}
        </Card>
      </div>
    </>
  )
}

const KIND_COLOR: Record<TraceSpan['kind'], string> = {
  http: 'bg-slate-400',
  node: 'bg-sky-500',
  tool: 'bg-teal-500',
  llm: 'bg-brand-500',
  harness: 'bg-violet-500',
  db: 'bg-amber-500',
}

function Waterfall({ spans, total }: { spans: TraceSpan[]; total: number }) {
  return (
    <div className="space-y-1">
      {spans.map((s) => (
        <div key={s.spanId} className="grid grid-cols-[240px_minmax(0,1fr)_60px] items-center gap-2 text-xs">
          <div className="truncate font-mono" title={JSON.stringify(s.attributes)}>
            {s.status === 'blocked' && <span className="mr-1 text-rose-600">⛔</span>}
            {s.name}
          </div>
          <div className="relative h-4 rounded bg-slate-100">
            <div
              className={cn('absolute h-4 rounded', s.status === 'blocked' ? 'bg-rose-500' : KIND_COLOR[s.kind])}
              style={{ left: `${(s.startMs / total) * 100}%`, width: `${Math.max(0.8, (s.durationMs / total) * 100)}%` }}
            />
          </div>
          <div className="text-right text-slate-500">{s.durationMs}ms</div>
        </div>
      ))}
    </div>
  )
}
