import { useState } from 'react'
import { Badge, Card, cn, Tabs } from '@/components/ui'
import { VISION_MODEL_REPORT as R } from './visionModelReport'

type Tab = 'comparison' | 'photo' | 'webcam'

/** 엣지(응시자 PC) 모델 현황. 운영 모델 요약 → 핵심 지표 → 상세 표(탭) → 측정 조건·유의사항 순으로 보여 준다 */
export function EdgeModelCard({ activeClients }: { activeClients: number }) {
  const [tab, setTab] = useState<Tab>('comparison')
  return (
    <Card title="엣지 모델 현황">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-base font-semibold text-slate-900">{R.model}</span>
        <Badge tone="green">운영 모델</Badge>
        <span className="text-xs text-slate-500">사용 중 응시자 {activeClients}명</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {[...R.runtimeChips, `${R.fileSizeMb} MB`, `sha256 ${R.sha256Prefix}…`].map((c) => (
          <span key={c} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{c}</span>
        ))}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {R.highlights.map((h) => (
          <div key={h.label} className="rounded-lg border border-slate-200 p-3">
            <div className="text-[11px] text-slate-500">{h.label}</div>
            <div className="mt-0.5 text-xl font-bold text-slate-900">{h.value}</div>
            <div className="mt-0.5 text-[11px] text-slate-400">{h.sub}</div>
          </div>
        ))}
      </div>

      <div className="mt-5">
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          items={[
            { value: 'comparison', label: 'FP32 · INT8 비교' },
            { value: 'photo', label: '정지 사진 평가' },
            { value: 'webcam', label: '실시간 웹캠 평가' },
          ]}
        />
        {tab === 'comparison' && <Comparison />}
        {tab === 'photo' && <Rows section={R.photo} />}
        {tab === 'webcam' && <Rows section={R.webcam} />}
      </div>

      <details className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <summary className="cursor-pointer select-none font-medium text-slate-700">측정 조건과 유의사항</summary>
        <div className="mt-2 space-y-2 leading-relaxed">
          <div>
            <div className="font-semibold text-slate-700">운영 설정</div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {R.operatingChips.map((c) => (
                <span key={c} className="rounded-md bg-white px-2 py-0.5 text-[11px] ring-1 ring-inset ring-slate-200">{c}</span>
              ))}
            </div>
          </div>
          <p><span className="font-semibold text-slate-700">정지 사진: </span>{R.photo.note}</p>
          <p><span className="font-semibold text-slate-700">웹캠: </span>{R.webcam.note}</p>
          <p><span className="font-semibold text-slate-700">FP32 · INT8: </span>{R.comparison.note}</p>
          <p className="text-slate-500">{R.notMeasured} 이 PC 결과로 다른 PC·Arm 보드 성능을 단정하지 않습니다.</p>
        </div>
      </details>
    </Card>
  )
}

function Comparison() {
  return (
    <div className="mt-3">
      <p className="mb-2 text-[11px] text-slate-400">{R.comparison.title}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500">
              <th className="px-3 py-2 font-medium">항목</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">FP32 <Badge tone="green" className="ml-1">운영</Badge></th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">INT8</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {R.comparison.rows.map((r) => (
              <tr key={r.label}>
                <td className="px-3 py-2 text-slate-600">{r.label}</td>
                <td className={cn('whitespace-nowrap px-3 py-2', r.better === 'fp32' ? 'bg-emerald-50 font-semibold text-emerald-700' : 'text-slate-700')}>{r.fp32}</td>
                <td className={cn('whitespace-nowrap px-3 py-2', r.better === 'int8' ? 'bg-emerald-50 font-semibold text-emerald-700' : 'text-slate-700')}>{r.int8}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-slate-400">초록: 더 좋은 쪽. 같은 값은 강조하지 않습니다.</p>
    </div>
  )
}

function Rows({ section }: { section: { title: string; rows: readonly { label: string; value: string }[] } }) {
  return (
    <div className="mt-3">
      <p className="mb-2 text-[11px] text-slate-400">{section.title}</p>
      <table className="w-full text-left text-sm">
        <tbody className="divide-y divide-slate-100">
          {section.rows.map((r) => (
            <tr key={r.label}>
              <td className="w-2/5 px-3 py-2 align-top text-slate-600">{r.label}</td>
              <td className="px-3 py-2 font-medium text-slate-800">{r.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
