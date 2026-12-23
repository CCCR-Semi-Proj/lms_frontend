import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, ExternalLink, TriangleAlert } from 'lucide-react'
import { adminApi } from '@/api/endpoints'
import type { SecurityIncident, SystemStatus } from '@/api/types'
import { Badge, Card, cn, ErrorBox, PageHeader, ProgressBar, Spinner, Stat, Table, Td } from '@/components/ui'
import { dateTime, usd } from '@/lib/format'

const SEVERITY = { high: ['높음', 'red'], medium: ['중간', 'amber'], low: ['낮음', 'gray'] } as const
const INCIDENT_TYPE = { prompt_injection: '프롬프트 인젝션', pii_leak: '개인정보 노출', system_anomaly: '시스템 이상' } as const
const INCIDENT_STATUS = { open: ['미처리', 'amber'], investigating: ['조사 중', 'blue'], resolved: ['해결됨', 'green'] } as const
const SEVERITY_RANK = { high: 0, medium: 1, low: 2 } as const
/** ap-northeast-2a → 2a */
const shortAz = (az: string) => az.replace(/^.*-(\d[a-z])$/, '$1')

type Service = SystemStatus['services'][number]

/** 서비스의 파드를 AZ별로 센다. 실행 중이 아닌 파드는 따로 표시하려고 상태도 함께 센다 */
function byAz(svc: Service) {
  const m = new Map<string, { ok: number; bad: number }>()
  for (const p of svc.pods) {
    const e = m.get(p.az) ?? { ok: 0, bad: 0 }
    if (p.status === 'Running') e.ok++
    else e.bad++
    m.set(p.az, e)
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
}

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

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Card title="서비스 배치" bodyClassName="p-0">
            <Table head={['서비스', 'Ready', '배치 (AZ별 파드)', '']}>
              {s.services.map((svc) => (
                <tr key={svc.name}>
                  <Td className="whitespace-nowrap font-medium">{svc.name}</Td>
                  <Td><Badge tone={svc.replicas.ready === svc.replicas.desired ? 'green' : 'red'}>{svc.replicas.ready}/{svc.replicas.desired}</Badge></Td>
                  <Td>
                    <div className="flex flex-wrap gap-1.5">
                      {byAz(svc).map(([az, c]) => (
                        <span key={az} title={az} className={cn('rounded-md px-2 py-0.5 text-xs ring-1 ring-inset', c.bad ? 'bg-rose-50 text-rose-700 ring-rose-200' : 'bg-slate-50 text-slate-700 ring-slate-200')}>
                          <span className="font-semibold">{shortAz(az)}</span> × {c.ok + c.bad}{c.bad ? ` (이상 ${c.bad})` : ''}
                        </span>
                      ))}
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap">{svc.replicas.desired === 1 && <Badge tone="amber">단일 파드 · 단일 장애 지점</Badge>}</Td>
                </tr>
              ))}
            </Table>
            <details className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
              <summary className="cursor-pointer select-none font-medium text-slate-600 hover:text-slate-800">파드 상세 ({pods.length}개)</summary>
              <div className="-mx-4 mt-2">
                <Table head={['서비스', '파드', '노드', 'AZ', '상태']}>
                  {s.services.flatMap((svc) =>
                    svc.pods.map((p) => (
                      <tr key={p.name}>
                        <Td className="font-medium">{svc.name}</Td>
                        <Td className="whitespace-nowrap font-mono text-xs">{p.name}</Td>
                        <Td className="whitespace-nowrap font-mono text-xs">{p.node}</Td>
                        <Td className="whitespace-nowrap"><span title={p.az}>{shortAz(p.az)}</span></Td>
                        <Td><Badge tone={p.status === 'Running' ? 'green' : 'amber'}>{p.status}</Badge></Td>
                      </tr>
                    )),
                  )}
                </Table>
              </div>
            </details>
          </Card>
        </div>

        <div className="space-y-4">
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
            <div className="space-y-2">
              {incidents.map((i) => <Incident key={i.id} i={i} />)}
              {!incidents.length && <p className="text-xs text-slate-400">기록된 이상이 없습니다.</p>}
            </div>
          </Card>
        </div>
      </div>
    </>
  )
}

function Incident({ i }: { i: SecurityIncident }) {
  return (
    <div className={cn('rounded-lg border p-2 text-xs', i.status === 'resolved' ? 'border-slate-200 opacity-70' : 'border-amber-200 bg-amber-50/40')}>
      <div className="flex items-center gap-1.5">
        <Badge tone={SEVERITY[i.severity][1]}>심각도 {SEVERITY[i.severity][0]}</Badge>
        <span className="font-medium">{INCIDENT_TYPE[i.type]}</span>
        <Badge tone={INCIDENT_STATUS[i.status][1]} className="ml-auto">{INCIDENT_STATUS[i.status][0]}</Badge>
      </div>
      <div className="mt-1 text-slate-600">{i.summary}</div>
      <div className="mt-0.5 text-[11px] text-slate-400">{dateTime(i.createdAt)} · <span className="font-mono" title={i.request_id}>{i.request_id.slice(0, 12)}</span></div>
    </div>
  )
}
