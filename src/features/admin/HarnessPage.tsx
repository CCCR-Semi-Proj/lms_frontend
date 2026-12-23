import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import { adminApi } from '@/api/endpoints'
import type { HarnessStage } from '@/api/types'
import { Badge, Card, cn, Empty, ErrorBox, PageHeader, Spinner, Table, Td } from '@/components/ui'
import { dateTime } from '@/lib/format'

const STAGE: Record<HarnessStage, [string, 'blue' | 'violet' | 'amber']> = {
  pre: ['호출 전', 'blue'],
  post: ['호출 후', 'violet'],
  limit: ['실행 제한', 'amber'],
}

/** 0은 흐리게, 0이 아니면 진하게(warn이면 주의색). 표에서 값이 있는 칸이 먼저 보이게 한다 */
function Count({ n, warn }: { n: number; warn?: boolean }) {
  return <span className={cn('tabular-nums', n === 0 ? 'text-slate-300' : warn ? 'font-semibold text-amber-600' : 'font-semibold text-slate-800')}>{n}</span>
}

export function HarnessPage() {
  const qc = useQueryClient()
  const rules = useQuery({ queryKey: ['admin', 'rules'], queryFn: adminApi.rules })
  const ms = useQuery({ queryKey: ['admin', 'models'], queryFn: adminApi.modelSettings })
  const queue = useQuery({ queryKey: ['admin', 'review-queue'], queryFn: adminApi.ruleReviewQueue })
  const upd = useMutation({
    mutationFn: ({ id, ...body }: { id: string; enabled?: boolean; thresholdValue?: number }) => adminApi.updateRule(id, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'rules'] })
      qc.invalidateQueries({ queryKey: ['admin', 'audit'] })
    },
  })
  // LIM-USER-01 상한은 규칙이 아니라 모델 설정(MODEL_CONFIGS)에 저장된다. 같은 설정 API로 저장하고 규칙 표에서 편집한다
  const updLimit = useMutation({
    mutationFn: (limit: number) => adminApi.updateModelSettings({ perLearnerDailyTokenLimit: limit }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'models'] })
      qc.invalidateQueries({ queryKey: ['admin', 'audit'] })
    },
  })
  if (rules.isLoading) return <Spinner />
  return (
    <>
      <PageHeader title="하네스 규칙" desc="초기 규칙은 Helm 값으로 등록되고, 이후 운영값은 DB에 저장됩니다. 변경하면 다음 요청부터 모든 API 파드에 같은 설정 버전이 적용됩니다." />
      <Card title="규칙" bodyClassName="p-0">
        <Table head={['규칙', '단계', '사용', '기준값', '차단', 'AI 오탐', '오탐 확정', '버전', '변경']}>
          {rules.data?.map((r) => (
            <tr key={r.id} className={cn(!r.enabled && 'bg-slate-50 text-slate-400', r.enabled && r.confirmedFalsePositives > 0 && 'bg-amber-50/50')}>
              <Td>
                <div className="font-mono text-xs font-semibold">{r.id}</div>
                <div className="font-medium">{r.name}</div>
                <div className="max-w-md text-xs leading-relaxed text-slate-500">{r.description}</div>
              </Td>
              <Td><Badge tone={STAGE[r.stage][1]} className="whitespace-nowrap">{STAGE[r.stage][0]}</Badge></Td>
              <Td>
                <label className="relative inline-flex cursor-pointer items-center">
                  <input type="checkbox" className="peer sr-only" checked={r.enabled} onChange={(e) => upd.mutate({ id: r.id, enabled: e.target.checked })} />
                  <div className="h-5 w-9 rounded-full bg-slate-300 transition peer-checked:bg-brand-600 after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-4" />
                </label>
              </Td>
              <Td>
                {r.threshold ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      step={r.threshold.value < 1 ? 0.05 : 1}
                      defaultValue={r.threshold.value}
                      key={r.version}
                      onBlur={(e) => Number(e.target.value) !== r.threshold!.value && upd.mutate({ id: r.id, thresholdValue: Number(e.target.value) })}
                      className="w-20 rounded border border-slate-300 px-2 py-1 text-sm"
                    />
                    <span className="text-[11px] text-slate-400">{r.threshold.unit ?? r.threshold.label}</span>
                  </div>
                ) : r.id === 'LIM-USER-01' ? (
                  ms.data ? (
                    <div>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          step={1000}
                          defaultValue={ms.data.perLearnerDailyTokenLimit}
                          key={ms.data.configVersion}
                          onBlur={(e) => {
                            const v = Math.floor(Number(e.target.value))
                            if (Number.isFinite(v) && v >= 0 && v !== ms.data!.perLearnerDailyTokenLimit) updLimit.mutate(v)
                          }}
                          className="w-24 rounded border border-slate-300 px-2 py-1 text-sm"
                        />
                        <span className="whitespace-nowrap text-[11px] text-slate-400">tokens/일</span>
                      </div>
                      {ms.data.perLearnerDailyTokenLimit === 0 && <div className="mt-0.5 max-w-40 text-[11px] text-rose-600">0이면 모든 학습자 요청이 차단됩니다</div>}
                    </div>
                  ) : (
                    <span className="text-xs text-slate-300">-</span>
                  )
                ) : (
                  <span className="text-xs text-slate-300">-</span>
                )}
              </Td>
              <Td><Count n={r.blockCount} /></Td>
              <Td><Count n={r.falsePositiveCount} warn /></Td>
              <Td>{r.confirmedFalsePositives >= 2 ? <Badge tone="red">{r.confirmedFalsePositives}</Badge> : <Count n={r.confirmedFalsePositives} warn />}</Td>
              <Td>v{r.version}</Td>
              <Td className="whitespace-nowrap text-xs">
                {r.updatedBy}
                <div className="text-slate-400">{dateTime(r.updatedAt)}</div>
              </Td>
            </tr>
          ))}
        </Table>
        <ErrorBox error={upd.error ?? updLimit.error} className="m-3" />
      </Card>

      <Card className="mt-4" title={<span className="flex items-center gap-1.5"><AlertTriangle className="size-4 text-amber-500" /> 규칙 개선 검토 목록 (오탐 확정 2회 이상)</span>}>
        {queue.data?.length ? (
          <div className="space-y-3">
            {queue.data.map((q) => (
              <div key={q.ruleId} className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                <div className="font-medium">{q.ruleId} · {q.ruleName} <Badge tone="red">오탐 확정 {q.confirmedFalsePositives}건</Badge></div>
                <ul className="mt-2 space-y-1 text-xs text-slate-600">
                  {q.recentReports.map((r) => <li key={r.reportId}>· "{r.question}" ({r.reportId}, {dateTime(r.decidedAt)})</li>)}
                </ul>
                <p className="mt-2 text-xs text-slate-500">규칙은 자동으로 바뀌지 않습니다. 기준값을 조정하거나 규칙을 끈 뒤, 같은 정상 질문과 위반 질문으로 다시 확인하세요.</p>
              </div>
            ))}
          </div>
        ) : (
          <Empty>검토가 필요한 규칙이 없습니다.</Empty>
        )}
      </Card>
    </>
  )
}
