import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { adminApi } from '@/api/endpoints'
import { Badge, Card, Input, PageHeader, Spinner, Table, Td } from '@/components/ui'
import { dateTime } from '@/lib/format'

const fmt = (v: unknown) => (v === undefined ? '' : JSON.stringify(v))

export function AuditPage() {
  const q = useQuery({ queryKey: ['admin', 'audit'], queryFn: adminApi.auditLogs, refetchInterval: 10_000 })
  const [filter, setFilter] = useState('')
  if (q.isLoading) return <Spinner />
  const rows = (q.data ?? []).filter((a) => !filter || JSON.stringify(a).toLowerCase().includes(filter.toLowerCase()))
  return (
    <>
      <PageHeader title="감사 로그" desc="누가 언제 무엇을 바꿨는지, 승인·거절 이력, 에이전트의 주요 행위. 비밀값은 남기지 않습니다." actions={<Input className="w-64" placeholder="검색 (action, id, 이름…)" value={filter} onChange={(e) => setFilter(e.target.value)} />} />
      <Card bodyClassName="p-0">
        <Table head={['시각', '작업자', '행위', '대상', '변경 전', '변경 후', 'ID']}>
          {rows.map((a) => (
            <tr key={a.id}>
              <Td className="whitespace-nowrap text-xs text-slate-500">{dateTime(a.createdAt)}</Td>
              <Td>
                <div className="text-sm">{a.actorName}</div>
                <Badge tone={a.actorRole === 'agent' ? 'violet' : a.actorRole === 'admin' ? 'gray' : a.actorRole === 'instructor' ? 'blue' : 'amber'}>{a.actorRole}</Badge>
              </Td>
              <Td className="font-mono text-xs">{a.action.includes('denied') ? <span className="text-rose-600">{a.action}</span> : a.action}</Td>
              <Td className="font-mono text-xs">{a.targetType && <span className="text-slate-400">{a.targetType} </span>}{a.targetId}</Td>
              <Td className="max-w-56 break-all font-mono text-[10px] text-slate-500">{fmt(a.before)}</Td>
              <Td className="max-w-72 break-all font-mono text-[10px] text-slate-600">{fmt(a.after)}</Td>
              <Td className="font-mono text-[10px] text-slate-400">
                {a.request_id && <div>{a.request_id}</div>}
                {a.approval_id && <div>{a.approval_id}</div>}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  )
}
