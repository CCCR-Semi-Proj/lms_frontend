import { useQuery } from '@tanstack/react-query'
import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { adminApi } from '@/api/endpoints'
import type { AuditLog } from '@/api/types'
import { Badge, Card, cn, Empty, Input, PageHeader, Spinner, Table, Td } from '@/components/ui'
import { dateTime, secondsAgo } from '@/lib/format'
import { diffAudit } from './auditDiff'

type Category = 'all' | 'settings' | 'content' | 'hitl' | 'denied' | 'agent'

const CATEGORY: Record<Category, string> = {
  all: '전체',
  settings: '설정·계정',
  content: '콘텐츠',
  hitl: '승인·판정',
  denied: '접근 거부',
  agent: '에이전트',
}

/** 알려진 행위 코드의 한글 이름과 분류. 모르는 코드는 원문을 그대로 보여 준다 */
const ACTIONS: Record<string, [label: string, cat: Exclude<Category, 'all'>]> = {
  'model.settings.update': ['모델·비용 설정 변경', 'settings'],
  'harness.rule.update': ['하네스 규칙 변경', 'settings'],
  'harness.exception.applied': ['오탐 확정 예외 적용', 'hitl'],
  'config.seed': ['초기 설정 등록', 'settings'],
  'user.create': ['계정 생성', 'settings'],
  'user.update': ['계정 변경', 'settings'],
  'unit.create': ['단원 생성', 'content'],
  'unit.update': ['단원 수정', 'content'],
  'unit.deactivate': ['단원 비활성화', 'content'],
  'section.import': ['섹션 일괄 등록', 'content'],
  'question.import': ['문제 일괄 등록', 'content'],
  'question.deactivate': ['문제 비활성화', 'content'],
  'content.upload': ['자료 업로드', 'content'],
  'content.reprocess': ['자료 재처리', 'content'],
  'access.denied': ['접근 거부', 'denied'],
  'hitl.interrupt': ['승인 대기로 중단', 'hitl'],
  'mcp.grade.correct_score': ['성적 정정 실행', 'hitl'],
}

const ROLE: Record<AuditLog['actorRole'], [string, 'gray' | 'blue' | 'amber' | 'violet']> = {
  admin: ['관리자', 'gray'],
  instructor: ['강사', 'blue'],
  learner: ['수강생', 'amber'],
  system: ['시스템', 'gray'],
  agent: ['에이전트', 'violet'],
}

const categoryOf = (a: AuditLog): Exclude<Category, 'all'> => {
  if (ACTIONS[a.action]) return ACTIONS[a.action][1]
  if (a.action.includes('denied')) return 'denied'
  if (a.actorRole === 'agent') return 'agent'
  return 'settings'
}

const MAX_LINES = 5

export function AuditPage() {
  const q = useQuery({ queryKey: ['admin', 'audit'], queryFn: adminApi.auditLogs, refetchInterval: 10_000 })
  const [filter, setFilter] = useState('')
  const [cat, setCat] = useState<Category>('all')
  if (q.isLoading) return <Spinner />
  const all = q.data ?? []
  const counts = all.reduce<Record<string, number>>((m, a) => ({ ...m, [categoryOf(a)]: (m[categoryOf(a)] ?? 0) + 1 }), {})
  const rows = all.filter((a) => (cat === 'all' || categoryOf(a) === cat) && (!filter || JSON.stringify(a).toLowerCase().includes(filter.toLowerCase())))

  return (
    <>
      <PageHeader title="감사 로그" desc="누가 언제 무엇을 바꿨는지, 승인·거절 이력, 에이전트의 주요 행위. 비밀값은 남기지 않습니다." actions={<Input className="w-64" placeholder="검색 (행위, 대상, 이름…)" value={filter} onChange={(e) => setFilter(e.target.value)} />} />
      <div className="mb-3 flex flex-wrap gap-1.5">
        {(Object.keys(CATEGORY) as Category[]).map((c) => (
          <button
            key={c}
            onClick={() => setCat(c)}
            className={cn('rounded-full border px-3 py-1 text-xs', cat === c ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-brand-500')}
          >
            {CATEGORY[c]} <span className={cn('ml-0.5', cat === c ? 'text-brand-100' : 'text-slate-400')}>{c === 'all' ? all.length : (counts[c] ?? 0)}</span>
          </button>
        ))}
      </div>
      <Card bodyClassName="p-0">
        {rows.length ? (
          <Table head={['시각', '작업자', '행위', '변경 내용']}>
            {rows.map((a) => (
              <AuditRow key={a.id} a={a} />
            ))}
          </Table>
        ) : (
          <div className="p-6"><Empty>조건에 맞는 기록이 없습니다.</Empty></div>
        )}
      </Card>
    </>
  )
}

function AuditRow({ a }: { a: AuditLog }) {
  const known = ACTIONS[a.action]
  const denied = a.action.includes('denied')
  const lines = diffAudit(a.before, a.after)
  const [role, tone] = ROLE[a.actorRole] ?? [a.actorRole, 'gray' as const]
  return (
    <tr className={cn(denied && 'bg-rose-50/40')}>
      <Td className="whitespace-nowrap">
        <div className="text-xs text-slate-700">{dateTime(a.createdAt)}</div>
        <div className="text-[11px] text-slate-400">{secondsAgo(a.createdAt)}</div>
      </Td>
      <Td className="whitespace-nowrap">
        <div className="text-sm">{a.actorName}</div>
        <Badge tone={tone}>{role}</Badge>
      </Td>
      <Td>
        <div className={cn('font-medium', denied && 'text-rose-700')}>{known ? known[0] : a.action}</div>
        <div className="font-mono text-[11px] text-slate-400">{known ? a.action : ''}</div>
        {(a.targetType || a.targetId) && (
          <div className="mt-0.5 text-xs text-slate-500">
            {a.targetType} {a.targetId && <span className="font-mono">{a.targetId}</span>}
          </div>
        )}
      </Td>
      <Td className="w-full min-w-72">
        {lines.length ? (
          <ul className="space-y-0.5 text-xs">
            {lines.slice(0, MAX_LINES).map((l, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-1.5">
                <span className="text-slate-500">{l.label}</span>
                {l.kind === 'changed' && (
                  <>
                    <span className="text-slate-400 line-through">{l.before}</span>
                    <ArrowRight className="size-3 self-center text-slate-300" />
                    <span className="font-semibold text-slate-800">{l.after}</span>
                  </>
                )}
                {l.kind === 'added' && <span className="font-semibold text-emerald-700">{l.after}</span>}
                {l.kind === 'removed' && <span className="text-slate-400 line-through">{l.before}</span>}
              </li>
            ))}
            {lines.length > MAX_LINES && <li className="text-slate-400">외 {lines.length - MAX_LINES}건</li>}
          </ul>
        ) : (
          <span className="text-xs text-slate-300">-</span>
        )}
        {(a.before !== undefined || a.after !== undefined || a.request_id || a.approval_id) && (
          <details className="mt-1.5 text-[11px] text-slate-400">
            <summary className="cursor-pointer select-none hover:text-slate-600">원문·추적 ID</summary>
            <div className="mt-1 space-y-1 font-mono">
              {a.before !== undefined && <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-50 p-2 text-slate-500">전: {JSON.stringify(a.before, null, 1)}</pre>}
              {a.after !== undefined && <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-50 p-2 text-slate-600">후: {JSON.stringify(a.after, null, 1)}</pre>}
              <div>
                {a.request_id && <span className="mr-3">request_id={a.request_id}</span>}
                {a.approval_id && <span>approval_id={a.approval_id}</span>}
              </div>
            </div>
          </details>
        )}
      </Td>
    </tr>
  )
}
