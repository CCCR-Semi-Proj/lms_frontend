import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { adminApi } from '@/api/endpoints'
import type { LlmFeature } from '@/api/types'
import { Badge, Button, Card, ErrorBox, Input, Label, PageHeader, ProgressBar, Select, Spinner, Stat, Table, Td } from '@/components/ui'
import { usd } from '@/lib/format'

export function ModelsPage() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['admin', 'models'], queryFn: adminApi.modelSettings })
  const [limit, setLimit] = useState<number>()
  const upd = useMutation({
    mutationFn: adminApi.updateModelSettings,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'models'] }),
  })
  if (q.isLoading) return <Spinner />
  const s = q.data!
  const used = s.todaySpendUsd / s.dailyBudgetUsd

  return (
    <>
      <PageHeader title="모델·비용 설정" desc="LiteLLM에 등록된 모델 중에서 기능별 모델을 선택합니다. 운영 튜터는 Bedrock, OpenAI는 모델 비교용입니다." />
      <div className="grid gap-3 md:grid-cols-3">
        <Stat label="오늘 LLM 비용" value={usd(s.todaySpendUsd)} sub={`일 예산 ${usd(s.dailyBudgetUsd)}`} tone={used > 0.8 ? 'red' : undefined} />
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">예산 사용률</div>
          <div className="mt-2"><ProgressBar value={used} tone={used > 0.8 ? 'red' : 'green'} /></div>
          <div className="mt-1 text-xs text-slate-400">{Math.round(used * 100)}% · 80% 초과 시 n8n 알림</div>
        </div>
        <Stat label="설정 버전" value={`v${s.configVersion}`} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="기능별 모델">
          <div className="space-y-3">
            {s.features.map((f) => (
              <div key={f.feature} className="grid grid-cols-[140px_minmax(0,1fr)] items-center gap-3">
                <span className="text-sm font-medium">{f.label}</span>
                <Select value={f.model ?? ''} onChange={(e) => upd.mutate({ features: [{ feature: f.feature as LlmFeature, model: e.target.value }] })}>
                  {f.model === null && <option value="" disabled>선택 안 함</option>}
                  {s.availableModels.map((m) => (
                    <option key={m.id} value={m.id}>{m.id} {m.provider === 'openai' ? '(비교용)' : ''}</option>
                  ))}
                </Select>
              </div>
            ))}
          </div>
          <ErrorBox error={upd.error} className="mt-3" />
        </Card>
        <Card title="사용량 상한">
          <Label>학습자별 일일 토큰 상한 (LIM-USER-01)</Label>
          <div className="flex gap-2">
            <Input type="number" defaultValue={s.perLearnerDailyTokenLimit} onChange={(e) => setLimit(Number(e.target.value))} />
            <Button disabled={!limit} loading={upd.isPending} onClick={() => upd.mutate({ perLearnerDailyTokenLimit: limit })}>저장</Button>
          </div>
          <p className="mt-2 text-xs text-slate-500">값을 작게(예: 1000) 바꾸고 학습자로 질문하면 실행 제한 차단을 확인할 수 있습니다.</p>
        </Card>
      </div>
      <Card title="LiteLLM 등록 모델 단가 (1K 토큰)" className="mt-4" bodyClassName="p-0">
        <Table head={['모델', '제공자', '입력', '출력']}>
          {s.availableModels.map((m) => (
            <tr key={m.id}>
              <Td className="font-mono text-xs">{m.id}</Td>
              <Td><Badge tone={m.provider === 'bedrock' ? 'amber' : 'gray'}>{m.provider}</Badge></Td>
              <Td>${m.inputPer1k}</Td>
              <Td>${m.outputPer1k}</Td>
            </tr>
          ))}
        </Table>
        <p className="px-4 py-2 text-[11px] text-slate-400">목 단가입니다. 실제 값은 평가 기획 시 합의한 단가 기준을 따릅니다.</p>
      </Card>
    </>
  )
}
