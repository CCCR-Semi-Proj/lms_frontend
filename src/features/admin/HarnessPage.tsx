import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Info } from 'lucide-react'
import { useState } from 'react'
import { adminApi } from '@/api/endpoints'
import type { HarnessRule, HarnessStage } from '@/api/types'
import { Badge, Card, cn, ErrorBox, Modal, PageHeader, Spinner, Stat, Table, Td } from '@/components/ui'
import { dateTime } from '@/lib/format'

/** 요청이 지나가는 순서대로 묶는다: 호출 전 검사 → 호출 후 검사 → 실행 제한 */
const STAGES: { stage: HarnessStage; label: string; tone: 'blue' | 'violet' | 'amber'; desc: string }[] = [
  { stage: 'pre', label: '호출 전', tone: 'blue', desc: '모델을 부르기 전에 입력을 검사합니다.' },
  { stage: 'post', label: '호출 후', tone: 'violet', desc: '모델 응답을 학습자에게 보내기 전에 검사합니다.' },
  { stage: 'limit', label: '실행 제한', tone: 'amber', desc: '요청 단계 수, 토큰, 학습자별 사용량을 제한합니다.' },
]

/** 0은 흐리게, 0이 아니면 진하게(warn이면 주의색). 값이 있는 칸이 먼저 보이게 한다 */
function Count({ n, warn }: { n: number; warn?: boolean }) {
  return <span className={cn('tabular-nums', n === 0 ? 'text-slate-300' : warn ? 'font-semibold text-amber-600' : 'font-semibold text-slate-800')}>{n}</span>
}

function Toggle({ checked, label, onChange }: { checked: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <label className="relative inline-flex cursor-pointer items-center">
      <input type="checkbox" className="peer sr-only" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <div className="h-5 w-9 rounded-full bg-slate-300 transition peer-checked:bg-brand-600 after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-4" />
    </label>
  )
}

export function HarnessPage() {
  const qc = useQueryClient()
  const [detail, setDetail] = useState<HarnessRule | null>(null)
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
  const all = rules.data ?? []
  const review = queue.data ?? []
  const sum = (pick: (r: HarnessRule) => number) => all.reduce((n, r) => n + pick(r), 0)

  const thresholdCell = (r: HarnessRule) => {
    if (r.threshold) {
      return (
        <div className="flex items-center gap-1 whitespace-nowrap">
          <input
            type="number"
            step={r.threshold.value < 1 ? 0.05 : 1}
            defaultValue={r.threshold.value}
            key={r.version}
            aria-label={`${r.name} ${r.threshold.label}`}
            onBlur={(e) => Number(e.target.value) !== r.threshold!.value && upd.mutate({ id: r.id, thresholdValue: Number(e.target.value) })}
            className="w-20 rounded border border-slate-300 px-2 py-1 text-sm"
          />
          <span className="text-[11px] text-slate-400">{r.threshold.unit ?? r.threshold.label}</span>
        </div>
      )
    }
    if (r.id === 'LIM-USER-01') {
      if (!ms.data) return <span className="text-xs text-slate-300">-</span>
      return (
        <div>
          <div className="flex items-center gap-1 whitespace-nowrap">
            <input
              type="number"
              min={0}
              step={1000}
              defaultValue={ms.data.perLearnerDailyTokenLimit}
              key={ms.data.configVersion}
              aria-label="학습자별 일일 토큰 상한"
              onBlur={(e) => {
                const v = Math.floor(Number(e.target.value))
                if (Number.isFinite(v) && v >= 0 && v !== ms.data!.perLearnerDailyTokenLimit) updLimit.mutate(v)
              }}
              className="w-24 rounded border border-slate-300 px-2 py-1 text-sm"
            />
            <span className="text-[11px] text-slate-400">tokens/일</span>
          </div>
          {ms.data.perLearnerDailyTokenLimit === 0 && <div className="mt-0.5 max-w-44 text-[11px] text-rose-600">0이면 모든 학습자 요청이 차단됩니다</div>}
        </div>
      )
    }
    return <span className="text-xs text-slate-300">-</span>
  }

  return (
    <>
      <PageHeader title="하네스 규칙" desc="초기 규칙은 Helm 값으로 등록되고, 이후 운영값은 DB에 저장됩니다. 변경하면 다음 요청부터 모든 API 파드에 같은 설정 버전이 적용됩니다." />

      <div className="grid gap-3 md:grid-cols-4">
        <Stat label="사용 중인 규칙" value={`${all.filter((r) => r.enabled).length} / ${all.length}`} tone={all.some((r) => !r.enabled) ? undefined : 'green'} sub={all.some((r) => !r.enabled) ? `꺼진 규칙 ${all.filter((r) => !r.enabled).length}개` : '모두 켜짐'} />
        <Stat label="누적 차단" value={sum((r) => r.blockCount)} />
        <Stat label="AI가 오탐으로 본 건" value={sum((r) => r.falsePositiveCount)} sub={`강사 확정 ${sum((r) => r.confirmedFalsePositives)}건`} />
        <Stat label="규칙 개선 검토" value={review.length} tone={review.length ? 'red' : undefined} sub={review.length ? '오탐 확정 2회 이상' : '검토할 규칙 없음'} />
      </div>

      {review.length > 0 && (
        <Card className="mt-4 border-amber-300" title={<span className="flex items-center gap-1.5"><AlertTriangle className="size-4 text-amber-500" /> 규칙 개선 검토가 필요합니다 (오탐 확정 2회 이상)</span>}>
          <div className="space-y-3">
            {review.map((q) => (
              <div key={q.ruleId} className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                <div className="font-medium">{q.ruleId} · {q.ruleName} <Badge tone="red">오탐 확정 {q.confirmedFalsePositives}건</Badge></div>
                <ul className="mt-2 space-y-1 text-xs text-slate-600">
                  {q.recentReports.map((r) => <li key={r.reportId}>· "{r.question}" ({r.reportId}, {dateTime(r.decidedAt)})</li>)}
                </ul>
                <p className="mt-2 text-xs text-slate-500">규칙은 자동으로 바뀌지 않습니다. 기준값을 조정하거나 규칙을 끈 뒤, 같은 정상 질문과 위반 질문으로 다시 확인하세요.</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      <ErrorBox error={upd.error ?? updLimit.error} className="mt-4" />

      <div className="mt-4 space-y-4">
        {STAGES.map((g) => {
          const rows = all.filter((r) => r.stage === g.stage)
          if (!rows.length) return null
          return (
            <Card
              key={g.stage}
              bodyClassName="p-0"
              title={<span className="flex flex-wrap items-center gap-2"><Badge tone={g.tone} className="whitespace-nowrap">{g.label}</Badge><span className="text-xs font-normal text-slate-500">{g.desc}</span></span>}
            >
              <Table head={['사용', '규칙', '기준값', '차단', '오탐 (AI / 확정)', '최근 변경']}>
                {rows.map((r) => (
                  <tr key={r.id} className={cn(!r.enabled && 'bg-slate-50 text-slate-400', r.enabled && r.confirmedFalsePositives > 0 && 'bg-amber-50/50')}>
                    <Td className="w-16"><Toggle checked={r.enabled} label={`${r.name} 사용`} onChange={(v) => upd.mutate({ id: r.id, enabled: v })} /></Td>
                    <Td className="w-full">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span className="font-medium">{r.name}</span>
                        <span className="font-mono text-[11px] text-slate-400">{r.id}</span>
                        <button
                          type="button"
                          onClick={() => setDetail(r)}
                          aria-label={`${r.name} 설명 보기`}
                          title="규칙 설명 보기"
                          className="rounded p-0.5 text-slate-300 hover:bg-slate-100 hover:text-brand-600"
                        >
                          <Info className="size-3.5" />
                        </button>
                      </div>
                    </Td>
                    <Td className="w-44">{thresholdCell(r)}</Td>
                    <Td className="w-14"><Count n={r.blockCount} /></Td>
                    <Td className="w-28 whitespace-nowrap">
                      <Count n={r.falsePositiveCount} warn /> <span className="text-slate-300">/</span>{' '}
                      {r.confirmedFalsePositives >= 2 ? <Badge tone="red">{r.confirmedFalsePositives}</Badge> : <Count n={r.confirmedFalsePositives} warn />}
                    </Td>
                    <Td className="w-36 whitespace-nowrap text-xs">
                      <div className="text-slate-600">v{r.version} · {r.updatedBy}</div>
                      <div className="text-slate-400">{dateTime(r.updatedAt)}</div>
                    </Td>
                  </tr>
                ))}
              </Table>
            </Card>
          )
        })}
      </div>

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `${detail.name}` : ''}>
        {detail && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-slate-500">{detail.id}</span>
              <Badge tone={STAGES.find((g) => g.stage === detail.stage)?.tone ?? 'gray'}>{STAGES.find((g) => g.stage === detail.stage)?.label}</Badge>
              <Badge tone={detail.enabled ? 'green' : 'gray'}>{detail.enabled ? '사용 중' : '꺼짐'}</Badge>
            </div>
            <p className="leading-relaxed text-slate-700">{detail.description}</p>
            <dl className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3 text-center text-xs">
              <div><dt className="text-slate-500">차단</dt><dd className="mt-0.5 text-lg font-semibold text-slate-800">{detail.blockCount}</dd></div>
              <div><dt className="text-slate-500">AI 오탐</dt><dd className="mt-0.5 text-lg font-semibold text-amber-600">{detail.falsePositiveCount}</dd></div>
              <div><dt className="text-slate-500">오탐 확정</dt><dd className="mt-0.5 text-lg font-semibold text-amber-600">{detail.confirmedFalsePositives}</dd></div>
            </dl>
            <p className="text-xs text-slate-400">v{detail.version} · {detail.updatedBy} · {dateTime(detail.updatedAt)}</p>
          </div>
        )}
      </Modal>
    </>
  )
}
