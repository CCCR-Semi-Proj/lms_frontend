import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { appealApi, blockReportApi } from '@/api/endpoints'
import type { BlockReport } from '@/api/types'
import { AiLabelBadge, ReportStatusBadge } from '@/components/status'
import { Badge, Card, Empty, Ids, PageHeader, Spinner, Tabs } from '@/components/ui'
import { dateTime } from '@/lib/format'
import { AppealStatus } from './QuizPage'

export function MyRequestsPage() {
  const [tab, setTab] = useState<'appeal' | 'report'>('appeal')
  const appeals = useQuery({ queryKey: ['appeals'], queryFn: appealApi.mine, refetchInterval: 10_000 })
  const reports = useQuery({ queryKey: ['block-reports'], queryFn: blockReportApi.mine, refetchInterval: 10_000 })
  return (
    <>
      <PageHeader title="이의신청·신고 내역" desc="강사의 최종 판단과 사유를 확인합니다." />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'appeal', label: `서술형 이의신청 (${appeals.data?.length ?? 0})` },
          { value: 'report', label: `차단 신고 (${reports.data?.length ?? 0})` },
        ]}
      />
      <div className="mt-4 space-y-3">
        {tab === 'appeal' &&
          (appeals.isLoading ? <Spinner /> : appeals.data?.length ? appeals.data.map((a) => (
            <Card key={a.id} title={a.question.prompt} actions={<span className="text-xs text-slate-400">{dateTime(a.createdAt)}</span>}>
              <AppealStatus appeal={a} />
            </Card>
          )) : <Empty>이의신청 내역이 없습니다.</Empty>)}
        {tab === 'report' &&
          (reports.isLoading ? <Spinner /> : reports.data?.length ? reports.data.map((r) => <ReportCard key={r.id} r={r} />) : <Empty>신고 내역이 없습니다.</Empty>)}
      </div>
    </>
  )
}

function ReportCard({ r }: { r: BlockReport }) {
  return (
    <Card title={`"${r.question}"`} actions={<ReportStatusBadge status={r.status} />}>
      <div className="space-y-2 text-sm">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Badge tone={r.context.mode === 'exam' ? 'red' : 'blue'}>{r.context.mode === 'exam' ? '모의시험 중' : '학습 중'}</Badge>
          <span>적용 규칙: {r.rule.id} {r.rule.name}</span>
          <span>· {dateTime(r.createdAt)}</span>
        </div>
        <div className="text-slate-600">신고 사유: {r.reporterReason}</div>
        {r.aiClassification && (
          <div className="flex items-start gap-2 text-xs text-slate-500">
            <AiLabelBadge label={r.aiClassification.label} /> <span>{r.aiClassification.rationale}</span>
          </div>
        )}
        {r.status === 'pending_instructor' && <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">담당 강사가 검토 중입니다. 검토 중에는 차단이 유지됩니다.</div>}
        {r.decision && (
          <div className={r.decision.action === 'false_positive' ? 'rounded-lg bg-emerald-50 p-3' : 'rounded-lg bg-rose-50 p-3'}>
            <div className="font-medium">{r.decision.action === 'false_positive' ? '오탐 확정' : '차단 유지'}</div>
            <div className="mt-1 text-xs text-slate-600">강사 사유: {r.decision.reason}</div>
            <div className="text-[11px] text-slate-400">{r.decision.decidedByName} · {dateTime(r.decision.decidedAt)}</div>
          </div>
        )}
        {r.regenerated && (
          <div className="rounded-lg border border-emerald-200 p-3">
            <div className="mb-1 text-xs font-semibold text-emerald-700">
              {r.context.mode === 'exam' ? '시험 종료 후 공개된 답변' : '다시 생성된 답변'} (이 신고 한 건에만 예외 적용)
            </div>
            <p className="whitespace-pre-wrap text-slate-700">{r.regenerated.answer}</p>
            <Ids ids={{ request_id: r.regenerated.request_id }} />
          </div>
        )}
        {r.decision && r.status === 'pending_instructor' && (
          <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">강사 결정을 반영하는 중입니다. 잠시 뒤 다시 확인하세요.</div>
        )}
        {r.status === 'false_positive' && r.context.mode === 'exam' && !r.releasedAt && (
          <div className="rounded-lg bg-slate-100 p-3 text-xs text-slate-600">모의시험 중에는 답하지 않습니다. 시험이 끝난 뒤 해설과 함께 공개됩니다.</div>
        )}
        <Ids ids={{ approval_id: r.id, thread_id: r.threadId, event_id: r.eventId }} />
      </div>
    </Card>
  )
}
