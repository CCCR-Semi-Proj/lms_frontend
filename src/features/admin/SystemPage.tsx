import { useQuery } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { adminApi } from '@/api/endpoints'
import { Badge, Card, ErrorBox, PageHeader, Spinner, Stat, Table, Td } from '@/components/ui'
import { dateTime, usd } from '@/lib/format'

const SEVERITY = { high: ['높음', 'red'], medium: ['중간', 'amber'], low: ['낮음', 'gray'] } as const
const INCIDENT_TYPE = { prompt_injection: '프롬프트 인젝션', pii_leak: '개인정보 노출', system_anomaly: '시스템 이상' } as const
const INCIDENT_STATUS = { open: ['미처리', 'amber'], investigating: ['조사 중', 'blue'], resolved: ['해결됨', 'green'] } as const
/** ap-northeast-2a → 2a */
const shortAz = (az: string) => az.replace(/^.*-(\d[a-z])$/, '$1')

export function SystemPage() {
  const sys = useQuery({ queryKey: ['admin', 'system'], queryFn: adminApi.system })
  const ms = useQuery({ queryKey: ['admin', 'models'], queryFn: adminApi.modelSettings })
  const inc = useQuery({ queryKey: ['admin', 'incidents'], queryFn: adminApi.incidents })
  if (sys.isLoading) return <Spinner />
  if (sys.error) return <ErrorBox error={sys.error} />
  const s = sys.data!
  const azs = new Set(s.services.find((x) => x.name === 'api')?.pods.map((p) => p.az))
  return (
    <>
      <PageHeader title="시스템 상태" desc="배포 버전과 파드 배치, 모니터링 바로가기" />
      <div className="grid gap-3 md:grid-cols-4">
        <Stat label="배포 버전" value={s.version} sub={`image ${s.imageTag} · ${dateTime(s.deployedAt)}`} />
        <Stat label="운영 설정 버전" value={`v${s.configVersion}`} sub="DB 운영값 기준 (모든 API 파드 동일)" />
        <Stat label="API 파드 AZ 분산" value={`${azs.size}개 AZ`} tone={azs.size >= 2 ? 'green' : 'red'} />
        <Stat label="오늘 LLM 비용" value={ms.data ? usd(ms.data.todaySpendUsd) : '-'} sub={ms.data ? `일 예산 ${usd(ms.data.dailyBudgetUsd)}` : ''} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card title="서비스와 파드 배치" bodyClassName="p-0">
          <Table head={['서비스', 'Ready', '파드', '노드', 'AZ', '상태']}>
            {s.services.flatMap((svc) =>
              svc.pods.map((p, i) => (
                <tr key={p.name}>
                  <Td className="font-medium">{i === 0 ? svc.name : ''}</Td>
                  <Td>{i === 0 && <Badge tone={svc.replicas.ready === svc.replicas.desired ? 'green' : 'red'}>{svc.replicas.ready}/{svc.replicas.desired}</Badge>}</Td>
                  <Td className="whitespace-nowrap font-mono text-xs">{p.name}</Td>
                  <Td className="whitespace-nowrap font-mono text-xs">{p.node}</Td>
                  <Td className="whitespace-nowrap" ><span title={p.az}>{shortAz(p.az)}</span></Td>
                  <Td><Badge tone={p.status === 'Running' ? 'green' : 'amber'}>{p.status}</Badge></Td>
                </tr>
              )),
            )}
          </Table>
          <p className="px-4 py-3 text-xs text-slate-500">web·MCP·LiteLLM은 단일 파드(단일 장애 지점). API는 2개 AZ에 분산 배치.</p>
        </Card>
        <div className="space-y-4">
          <Card title="모니터링 바로가기">
            <div className="space-y-2">
              {s.links.map((l) => (
                <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
                  {l.label} <ExternalLink className="size-3.5 text-slate-400" />
                </a>
              ))}
            </div>
          </Card>
          <Card title="보안 위반·시스템 이상">
            <div className="space-y-2">
              {inc.data?.map((i) => (
                <div key={i.id} className="rounded-lg border border-slate-200 p-2 text-xs">
                  <div className="flex items-center gap-1.5">
                    <Badge tone={SEVERITY[i.severity][1]}>심각도 {SEVERITY[i.severity][0]}</Badge>
                    <span className="font-medium">{INCIDENT_TYPE[i.type]}</span>
                    <Badge tone={INCIDENT_STATUS[i.status][1]} className="ml-auto">{INCIDENT_STATUS[i.status][0]}</Badge>
                  </div>
                  <div className="mt-1 text-slate-600">{i.summary}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{dateTime(i.createdAt)} · <span className="font-mono" title={i.request_id}>{i.request_id.slice(0, 12)}</span></div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </>
  )
}
