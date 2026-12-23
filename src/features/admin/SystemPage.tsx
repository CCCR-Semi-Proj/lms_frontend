import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, ExternalLink, TriangleAlert } from 'lucide-react'
import { adminApi } from '@/api/endpoints'
import type { SecurityIncident, SystemStatus } from '@/api/types'
import { Badge, Card, cn, ErrorBox, Modal, PageHeader, ProgressBar, Spinner, Stat } from '@/components/ui'
import { useState } from 'react'
import { dateTime, usd } from '@/lib/format'

const SEVERITY = { high: ['높음', 'red'], medium: ['중간', 'amber'], low: ['낮음', 'gray'] } as const
const INCIDENT_TYPE = { prompt_injection: '프롬프트 인젝션', pii_leak: '개인정보 노출', system_anomaly: '시스템 이상' } as const
const INCIDENT_STATUS = { open: ['미처리', 'amber'], investigating: ['조사 중', 'blue'], resolved: ['해결됨', 'green'] } as const
const SEVERITY_RANK = { high: 0, medium: 1, low: 2 } as const
/** ap-northeast-2a → 2a */
const shortAz = (az: string) => az.replace(/^.*-(\d[a-z])$/, '$1')

type Service = SystemStatus['services'][number]

/** 서비스 이름을 사람이 읽는 이름으로. 모르는 서비스는 원래 이름을 쓴다 */
const SERVICE_LABEL: Record<string, string> = { web: '웹 화면', api: 'API 서버', 'mcp-learning': 'MCP 학습 도구', litellm: 'LLM 게이트웨이' }

export function SystemPage() {
  const sys = useQuery({ queryKey: ['admin', 'system'], queryFn: adminApi.system })
  const ms = useQuery({ queryKey: ['admin', 'models'], queryFn: adminApi.modelSettings })
  const inc = useQuery({ queryKey: ['admin', 'incidents'], queryFn: adminApi.incidents })
  if (sys.isLoading) return <Spinner />
  if (sys.error) return <ErrorBox error={sys.error} />
  const s = sys.data!

  const pods = s.services.flatMap((v) => v.pods)
  const unhealthyPods = pods.filter((p) => p.status !== 'Running').length
  const notReady = s.services.filter((v) => v.replicas.ready !== v.replicas.desired)
  const healthy = unhealthyPods === 0 && notReady.length === 0

  const apiAzs = [...new Set(s.services.find((x) => x.name === 'api')?.pods.map((p) => p.az))].sort()
  const used = ms.data && ms.data.dailyBudgetUsd > 0 ? ms.data.todaySpendUsd / ms.data.dailyBudgetUsd : 0
  const incidents = [...(inc.data ?? [])].sort(
    (a, b) => Number(a.status === 'resolved') - Number(b.status === 'resolved') || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.createdAt.localeCompare(a.createdAt),
  )
  const openIncidents = incidents.filter((i) => i.status !== 'resolved').length

  return (
    <>
      <PageHeader title="시스템 상태" desc="배포 버전과 파드 배치, 모니터링 바로가기" />

      <div className={cn('mb-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm', healthy ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800')}>
        {healthy ? <CheckCircle2 className="size-4 shrink-0" /> : <TriangleAlert className="size-4 shrink-0" />}
        {healthy ? (
          <span className="font-medium">모든 서비스 정상 <span className="font-normal opacity-80">· 파드 {pods.length}개 실행 중</span></span>
        ) : (
          <span className="font-medium">
            확인이 필요합니다 <span className="font-normal opacity-80">· 실행 중이 아닌 파드 {unhealthyPods}개{notReady.length ? ` · 준비 안 된 서비스 ${notReady.map((v) => v.name).join(', ')}` : ''}</span>
          </span>
        )}
        {openIncidents > 0 && <Badge tone="amber" className="ml-auto">미해결 이상 {openIncidents}건</Badge>}
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <Stat label="배포 버전" value={s.version} sub={`image ${s.imageTag} · ${dateTime(s.deployedAt)}`} />
        <Stat label="운영 설정 버전" value={`v${s.configVersion}`} sub="DB 운영값 기준 (모든 API 파드 동일)" />
        <Stat
          label="API 파드 배치"
          value={apiAzs.length ? apiAzs.map(shortAz).join(' · ') : '-'}
          tone={apiAzs.length >= 2 ? 'green' : 'red'}
          sub={apiAzs.length >= 2 ? `${apiAzs.length}개 AZ에 분산` : 'AZ 한 곳에 몰려 있음'}
        />
        <Stat
          label="오늘 LLM 비용"
          value={ms.data ? usd(ms.data.todaySpendUsd) : '-'}
          tone={used > 0.8 ? 'red' : undefined}
          sub={
            ms.data ? (
              <div className="mt-1">
                <ProgressBar value={used} tone={used > 0.8 ? 'red' : 'green'} />
                <div className="mt-1">일 예산 {usd(ms.data.dailyBudgetUsd)} · {Math.round(used * 100)}%</div>
              </div>
            ) : undefined
          }
        />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Card title="모니터링 바로가기">
          <div className="space-y-2">
            {s.links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm hover:border-brand-500 hover:bg-slate-50">
                {l.label} <ExternalLink className="size-3.5 text-slate-400" />
              </a>
            ))}
          </div>
        </Card>
        <Card title={<span className="flex items-center gap-2">보안 위반·시스템 이상 {openIncidents > 0 && <Badge tone="amber">미해결 {openIncidents}</Badge>}</span>}>
          <IncidentList incidents={incidents} />
        </Card>
      </div>

      <h2 className="mb-2 mt-6 text-sm font-semibold text-slate-700">서비스</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {s.services.map((svc) => (
          <ServiceCard key={svc.name} svc={svc} />
        ))}
      </div>
    </>
  )
}

/** 서비스 하나의 상태: 준비된 파드 수, 파드별 상태·AZ·노드, 단일 장애 지점 여부 */
function ServiceCard({ svc }: { svc: Service }) {
  const ok = svc.replicas.ready === svc.replicas.desired && svc.pods.every((p) => p.status === 'Running')
  const single = svc.replicas.desired === 1
  return (
    <section className={cn('flex flex-col rounded-xl border bg-white p-4 shadow-sm', ok ? 'border-slate-200' : 'border-rose-300 bg-rose-50/30')}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-semibold text-slate-900">{svc.name}</div>
          <div className="text-[11px] text-slate-400">{SERVICE_LABEL[svc.name] ?? ''}</div>
        </div>
        <div className="text-right">
          <div className={cn('text-2xl font-bold leading-none', ok ? 'text-emerald-600' : 'text-rose-600')}>{svc.replicas.ready}<span className="text-base font-semibold text-slate-400">/{svc.replicas.desired}</span></div>
          <div className="mt-1 text-[11px] text-slate-400">준비된 파드</div>
        </div>
      </div>

      <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
        {svc.pods.map((p) => (
          <li key={p.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-xs">
            <span className={cn('size-2 shrink-0 rounded-full', p.status === 'Running' ? 'bg-emerald-500' : 'bg-rose-500')} />
            <span className="min-w-0 flex-1 truncate font-mono text-sm text-slate-800" title={p.name}>{p.name}</span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-600" title={p.az}>{shortAz(p.az)}</span>
            <span className="font-mono text-slate-400">{p.node}</span>
            <Badge tone={p.status === 'Running' ? 'green' : 'amber'}>{p.status}</Badge>
          </li>
        ))}
      </ul>

      {single && (
        <div className="mt-auto pt-3">
          <Badge tone="amber">단일 파드 · 단일 장애 지점</Badge>
        </div>
      )}
    </section>
  )
}

/** 미해결 건은 한 줄 요약으로 상시 보여 주고, 해결된 건은 접는다. 누르면 상세를 모달로 본다 */
function IncidentList({ incidents }: { incidents: SecurityIncident[] }) {
  const [open, setOpen] = useState<SecurityIncident | null>(null)
  const [showResolved, setShowResolved] = useState(false)
  const active = incidents.filter((i) => i.status !== 'resolved')
  const resolved = incidents.filter((i) => i.status === 'resolved')
  if (!incidents.length) return <p className="text-xs text-slate-400">기록된 이상이 없습니다.</p>
  return (
    <div className="space-y-1.5">
      {active.map((i) => <IncidentRow key={i.id} i={i} onOpen={() => setOpen(i)} />)}
      {!active.length && <p className="flex items-center gap-1 text-xs text-emerald-700"><CheckCircle2 className="size-3.5" /> 미해결 이상이 없습니다.</p>}
      {resolved.length > 0 && (
        <button onClick={() => setShowResolved((v) => !v)} className="text-xs text-slate-500 hover:text-slate-700">
          {showResolved ? '해결된 이상 접기' : `해결된 이상 ${resolved.length}건 보기`}
        </button>
      )}
      {showResolved && resolved.map((i) => <IncidentRow key={i.id} i={i} onOpen={() => setOpen(i)} />)}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? INCIDENT_TYPE[open.type] : ''}>
        {open && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={SEVERITY[open.severity][1]}>심각도 {SEVERITY[open.severity][0]}</Badge>
              <Badge tone={INCIDENT_STATUS[open.status][1]}>{INCIDENT_STATUS[open.status][0]}</Badge>
              <span className="text-xs text-slate-400">{dateTime(open.createdAt)}</span>
            </div>
            <p className="text-slate-700">{open.summary}</p>
            <dl className="grid grid-cols-[100px_minmax(0,1fr)] gap-y-1 rounded-lg bg-slate-50 p-3 text-xs">
              <dt className="text-slate-500">request_id</dt><dd className="break-all font-mono">{open.request_id}</dd>
              {open.eventId && (<><dt className="text-slate-500">event_id</dt><dd className="break-all font-mono">{open.eventId}</dd></>)}
              {open.userId && (<><dt className="text-slate-500">user_id</dt><dd className="break-all font-mono">{open.userId}</dd></>)}
              <dt className="text-slate-500">incident</dt><dd className="break-all font-mono">{open.id}</dd>
            </dl>
            <p className="text-[11px] text-slate-400">request_id로 모델 비교·트레이스 화면과 감사 로그에서 같은 요청을 찾을 수 있습니다.</p>
          </div>
        )}
      </Modal>
    </div>
  )
}

function IncidentRow({ i, onOpen }: { i: SecurityIncident; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className={cn('block w-full rounded-lg border px-2.5 py-2 text-left text-xs hover:border-brand-500', i.status === 'resolved' ? 'border-slate-200 opacity-70' : 'border-amber-200 bg-amber-50/40')}>
      <div className="flex items-center gap-2">
        <Badge tone={SEVERITY[i.severity][1]} className="shrink-0">{SEVERITY[i.severity][0]}</Badge>
        <span className="shrink-0 font-medium">{INCIDENT_TYPE[i.type]}</span>
        <span className="flex-1 text-right text-[11px] text-slate-400">{dateTime(i.createdAt)}</span>
        <Badge tone={INCIDENT_STATUS[i.status][1]} className="shrink-0">{INCIDENT_STATUS[i.status][0]}</Badge>
      </div>
      <div className="mt-1 truncate text-slate-500">{i.summary}</div>
    </button>
  )
}
