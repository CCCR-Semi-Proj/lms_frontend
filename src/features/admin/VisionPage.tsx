import { useQuery } from '@tanstack/react-query'
import { BellRing } from 'lucide-react'
import { adminApi } from '@/api/endpoints'
import type { BoardState } from '@/api/types'
import { BOARD_LABEL, BOARD_STYLE } from '@/components/status'
import { Badge, Card, cn, Empty, ErrorBox, PageHeader, Spinner, Table, Td } from '@/components/ui'
import { dateTime, pct, secondsAgo } from '@/lib/format'

const ORDER: BoardState[] = ['active', 'away', 'camera_error', 'inference_error', 'disconnected']

export function VisionPage() {
  const q = useQuery({ queryKey: ['admin', 'vision'], queryFn: adminApi.visionBoard, refetchInterval: 5_000 })
  if (q.isLoading) return <Spinner />
  if (q.error) return <ErrorBox error={q.error} />
  const b = q.data!
  return (
    <>
      <PageHeader
        title="비전 관제"
        desc="응시자 PC에서 YOLO로 판단한 상태만 수신합니다 (영상 없음). 진도·점수는 표시하지 않습니다."
        actions={<span className="text-xs text-slate-500">{b.refreshSec}초마다 갱신 · {dateTime(b.generatedAt)}</span>}
      />
      <div className="mb-3 flex flex-wrap gap-3 text-xs">
        {ORDER.map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className={cn('size-2.5 rounded-full', BOARD_STYLE[s].dot)} /> {BOARD_LABEL[s]}
          </span>
        ))}
        <span className="text-slate-400">· 자리 비움 10초 · 추론 장애 15초 · 연결 끊김 30초 기준</span>
      </div>

      <div className="space-y-4">
        {b.courses.map((c) => (
          <Card
            key={c.courseId}
            title={c.courseTitle}
            actions={
              <div className="flex items-center gap-2 text-xs">
                {ORDER.map((s) => c.counts[s] > 0 && <span key={s} className={BOARD_STYLE[s].text}>{BOARD_LABEL[s]} {c.counts[s]}</span>)}
                {c.alarm.triggered ? (
                  <Badge tone="red"><BellRing className="size-3" /> 알람 발송 ({c.alarm.channel})</Badge>
                ) : (
                  <Badge>알람 기준: 자리 비움 {c.alarm.threshold}명 이상</Badge>
                )}
              </div>
            }
          >
            {c.candidates.length ? (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {c.candidates.map((x) => (
                  <div key={x.exam_session_id} className={cn('rounded-lg border-2 p-3', BOARD_STYLE[x.state].bg)}>
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{x.learnerName}</span>
                      <span className={cn('flex items-center gap-1 text-xs font-semibold', BOARD_STYLE[x.state].text)}>
                        <span className={cn('size-2.5 rounded-full', BOARD_STYLE[x.state].dot)} /> {x.stateLabel}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-x-2 text-[11px] text-slate-500">
                      <span>마지막 수신</span><span className="text-right">{secondsAgo(x.lastHeartbeatAt)}</span>
                      <span>마지막 추론</span><span className="text-right">{secondsAgo(x.lastInferenceAt)}</span>
                      <span>모델</span><span className="text-right font-mono">{x.modelVersion.replace('yolo-nano-', '').toUpperCase()}</span>
                      <span>FPS</span><span className="text-right">{x.fps}</span>
                    </div>
                    <div className="mt-1 truncate font-mono text-[9px] text-slate-400">{x.exam_session_id}</div>
                  </div>
                ))}
              </div>
            ) : (
              <Empty>응시 중인 수강생이 없습니다.</Empty>
            )}
          </Card>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="상태 변경 이벤트" bodyClassName="p-0">
          {b.events.length ? (
            <Table head={['시각', '응시자', '변경', '세션']}>
              {b.events.map((e) => (
                <tr key={e.id}>
                  <Td className="whitespace-nowrap text-xs text-slate-500">{dateTime(e.createdAt)}</Td>
                  <Td>{e.learnerName}</Td>
                  <Td className="text-xs">
                    {e.from ? BOARD_LABEL[e.from] : '시작'} → <span className={cn('font-semibold', BOARD_STYLE[e.to].text)}>{BOARD_LABEL[e.to]}</span>
                  </Td>
                  <Td className="font-mono text-[10px] text-slate-400">{e.exam_session_id}</Td>
                </tr>
              ))}
            </Table>
          ) : (
            <div className="p-4"><Empty>실제 응시자의 상태 변경이 여기에 기록됩니다.</Empty></div>
          )}
        </Card>
        <Card title="엣지 모델 현황 (PC CPU 측정값 예시)" bodyClassName="p-0">
          <Table head={['모델', '크기', '지연', 'FPS', '메모리', '정밀도', '재현율', '놓친 착석', '사용 중']}>
            {b.models.map((m) => (
              <tr key={m.version}>
                <Td><Badge tone={m.precision === 'INT8' ? 'violet' : 'blue'}>{m.precision}</Badge></Td>
                <Td>{m.fileSizeMb}MB</Td>
                <Td>{m.latencyMs}ms</Td>
                <Td>{m.fps}</Td>
                <Td>{m.memoryMb}MB</Td>
                <Td>{pct(m.precisionMetric, 1)}</Td>
                <Td>{pct(m.recall, 1)}</Td>
                <Td>{m.missedSeated}</Td>
                <Td>{m.activeClients}</Td>
              </tr>
            ))}
          </Table>
          <p className="px-4 py-2 text-[11px] text-slate-400">V-4 측정 결과가 나오면 실제 값으로 교체합니다. PC 결과로 Arm 보드 성능을 단정하지 않습니다.</p>
        </Card>
      </div>
    </>
  )
}
