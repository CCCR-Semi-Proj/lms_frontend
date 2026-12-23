import { useQuery } from '@tanstack/react-query'
import { BellRing, CameraOff, Cpu, WifiOff } from 'lucide-react'
import { Fragment } from 'react'
import { adminApi } from '@/api/endpoints'
import type { BoardState } from '@/api/types'
import { BOARD_LABEL, BOARD_STYLE } from '@/components/status'
import { Badge, Card, cn, Empty, ErrorBox, PageHeader, Spinner, Table, Td } from '@/components/ui'
import { dateTime, pct, secondsAgo } from '@/lib/format'
import { VISION_MODEL_REPORT as R } from './visionModelReport'

/** 상태 표시. 회색 3종은 점 대신 서로 다른 아이콘으로 구분하고, 글자는 항상 함께 쓴다 */
function StateMark({ state }: { state: BoardState }) {
  const tone = BOARD_STYLE[state].text
  if (state === 'camera_error') return <CameraOff className={cn('size-3.5', tone)} aria-hidden />
  if (state === 'inference_error') return <Cpu className={cn('size-3.5', tone)} aria-hidden />
  if (state === 'disconnected') return <WifiOff className={cn('size-3.5', tone)} aria-hidden />
  return <span className={cn('size-2.5 rounded-full', BOARD_STYLE[state].dot)} />
}

const ORDER: BoardState[] = ['active', 'away', 'camera_error', 'inference_error', 'disconnected']

/** 관리자 화면이 상태판을 다시 읽는 주기. 응시자 PC의 전송 주기(이벤트 즉시 + 10초 Heartbeat)와는 별개다 */
const POLL_MS = 2_000

export function VisionPage() {
  const q = useQuery({ queryKey: ['admin', 'vision'], queryFn: adminApi.visionBoard, refetchInterval: POLL_MS })
  if (q.isLoading) return <Spinner />
  if (q.error) return <ErrorBox error={q.error} />
  const b = q.data!
  const activeClients = b.courses.reduce((n, c) => n + c.candidates.filter((x) => x.modelVersion === R.modelVersion).length, 0)
  return (
    <>
      <PageHeader
        title="비전 관제"
        desc="응시자 PC에서 YOLO로 판단한 상태만 수신합니다 (영상 없음). 진도·점수는 표시하지 않습니다."
        actions={<span className="text-xs text-slate-500">{POLL_MS / 1000}초마다 갱신 · {dateTime(b.generatedAt)}</span>}
      />
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {ORDER.map((st) => (
          <span key={st} className="flex items-center gap-1.5">
            <StateMark state={st} /> {BOARD_LABEL[st]}
          </span>
        ))}
        <details className="text-slate-400">
          <summary className="cursor-pointer select-none hover:text-slate-600">판정 기준</summary>
          <p className="mt-1 max-w-3xl">자리 비움 10초 · 추론 장애 15초 · 연결 끊김 30초 기준. 이석 확인 중·판정 보류는 자리 비움으로 세지 않습니다. 자동 감점·실격은 없습니다.</p>
        </details>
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
                {c.candidates.map((x) => {
                  const model = x.modelVersion ? x.modelVersion.replace(/^yolox?-nano-/, '').toUpperCase() : '-'
                  return (
                    <div key={x.exam_session_id} title={x.exam_session_id} className={cn('rounded-lg border-2 p-3', BOARD_STYLE[x.state].bg)}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium">{x.learnerName}</span>
                        <span className={cn('flex shrink-0 items-center gap-1 text-xs font-semibold', BOARD_STYLE[x.state].text)}>
                          <StateMark state={x.state} /> {x.stateLabel}
                        </span>
                      </div>
                      {x.state === 'active' ? (
                        // 정상일 때는 한 줄 요약. 문제가 있는 카드만 자세한 수치를 펼쳐 보여 준다
                        <div className="mt-1.5 text-[11px] text-slate-500">
                          {secondsAgo(x.lastHeartbeatAt)} 수신 · <span className="font-mono">{model}</span> · {x.fps}fps
                        </div>
                      ) : (
                        <div className="mt-2 grid grid-cols-2 gap-x-2 text-[11px] text-slate-600">
                          <span>마지막 수신</span><span className="text-right font-medium">{secondsAgo(x.lastHeartbeatAt)}</span>
                          <span>마지막 추론</span><span className="text-right font-medium">{secondsAgo(x.lastInferenceAt)}</span>
                          <span>모델 · FPS</span><span className="text-right font-mono">{model} · {x.fps}</span>
                        </div>
                      )}
                    </div>
                  )
                })}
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
        <Card title="엣지 모델 현황" bodyClassName="p-0">
          <div className="space-y-3 p-4 text-xs text-slate-600">
            <div>
              <div className="font-semibold text-slate-800">{R.model}</div>
              <div>{R.runtime} · {R.fileSizeMb} MB (sha256 {R.sha256Prefix}…)</div>
              <div>{R.operating}</div>
              <div className="mt-1">사용 중 응시자 {activeClients}명 (현재 이 모델 버전으로 보고하는 세션)</div>
            </div>
            {[R.photo, R.webcam, R.comparison].map((sec) => (
              <div key={sec.title}>
                <div className="mb-1 font-semibold text-slate-700">{sec.title}</div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                  {sec.rows.map((r) => (
                    <Fragment key={r.label}>
                      <dt className="text-slate-500">{r.label}</dt>
                      <dd className="text-right font-medium text-slate-700">{r.value}</dd>
                    </Fragment>
                  ))}
                </dl>
                <p className="mt-1 text-[11px] text-slate-400">{sec.note}</p>
              </div>
            ))}
            <p className="text-[11px] text-slate-400">{R.notMeasured} 이 PC 결과로 다른 PC·Arm 보드 성능을 단정하지 않습니다.</p>
          </div>
          {b.models.length > 0 && (
            <>
              <div className="border-t border-slate-100 px-4 pt-3 text-[11px] font-semibold text-slate-500">API 제공 값 (/admin/vision/board models){import.meta.env.VITE_API_MODE === 'mock' ? ' — 목 데이터 예시, 실측 아님' : ''}</div>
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
            </>
          )}
        </Card>
      </div>
    </>
  )
}
