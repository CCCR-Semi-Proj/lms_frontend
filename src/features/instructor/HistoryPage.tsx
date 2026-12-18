import { useQuery } from '@tanstack/react-query'
import { hitlApi } from '@/api/endpoints'
import { AppealStatusBadge, ReportStatusBadge } from '@/components/status'
import { Card, Empty, Ids, PageHeader, Spinner, Table, Td } from '@/components/ui'
import { dateTime } from '@/lib/format'
import { useAuth } from '@/stores/auth'

export function HistoryPage() {
  const user = useAuth((s) => s.user)!
  const appeals = useQuery({ queryKey: ['hitl', 'appeals', 'done'], queryFn: () => hitlApi.appeals('done') })
  const reports = useQuery({ queryKey: ['hitl', 'reports', 'done'], queryFn: () => hitlApi.blockReports('done') })
  if (appeals.isLoading || reports.isLoading) return <Spinner />

  const rows = [
    ...(appeals.data ?? []).filter((a) => a.decision?.decidedBy === user.id).map((a) => ({
      id: a.id, thread: a.threadId, type: '평가', who: a.userName, subject: a.question.prompt,
      status: <AppealStatusBadge status={a.status} />,
      result: `${a.originalScore} → ${a.decision!.decisionScore}점 (AI 제안 ${a.aiReview?.suggestedScore})${a.status === 'pending_instructor' ? ' · 반영 중' : ''}`,
      reason: a.decision!.reason, at: a.decision!.decidedAt,
    })),
    ...(reports.data ?? []).filter((r) => r.decision?.decidedBy === user.id).map((r) => ({
      id: r.id, thread: r.threadId, type: '가드레일', who: r.userName, subject: `"${r.question}"`,
      status: <ReportStatusBadge status={r.status} />,
      result: `${r.rule.id} v${r.rule.version} · AI ${r.aiClassification?.label}${r.status === 'pending_instructor' ? ' · 반영 중' : ''}`,
      reason: r.decision!.reason, at: r.decision!.decidedAt,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at))

  return (
    <>
      <PageHeader title="본인 처리 이력" desc="내가 결정한 이의신청과 차단 신고입니다." />
      <Card bodyClassName="p-0">
        {rows.length ? (
          <Table head={['구분', '신청자', '내용', '결과', '사유', '처리 시각']}>
            {rows.map((r) => (
              <tr key={r.id}>
                <Td>{r.type}</Td>
                <Td>{r.who}</Td>
                <Td className="max-w-xs">
                  <div className="truncate">{r.subject}</div>
                  <Ids ids={{ approval_id: r.id, thread_id: r.thread }} />
                </Td>
                <Td>
                  {r.status}
                  <div className="mt-1 text-xs text-slate-500">{r.result}</div>
                </Td>
                <Td className="max-w-xs text-xs text-slate-600">{r.reason}</Td>
                <Td className="whitespace-nowrap text-xs text-slate-500">{dateTime(r.at)}</Td>
              </tr>
            ))}
          </Table>
        ) : (
          <div className="p-4"><Empty>처리한 요청이 없습니다.</Empty></div>
        )}
      </Card>
    </>
  )
}
