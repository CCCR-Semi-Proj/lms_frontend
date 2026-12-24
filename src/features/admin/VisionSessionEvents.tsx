import { AlertTriangle, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import type { BoardState, VisionBoard, VisionEvent } from '@/api/types'
import { BOARD_LABEL, BOARD_STYLE } from '@/components/status'
import { Card, cn, Empty, InfoTip, Modal } from '@/components/ui'
import { dateTime } from '@/lib/format'

/** 문제로 보는 상태: 자리 비움과 회색 3종(카메라 오류·추론 장애·연결 끊김) */
const ISSUE: ReadonlySet<BoardState> = new Set(['away', 'camera_error', 'inference_error', 'disconnected'])

interface SessionGroup {
  id: string
  learnerName: string
  courseTitle: string
  /** 오래된 것부터 */
  events: VisionEvent[]
  /** 상태판에 아직 있으면 현재 상태, 없으면 응시가 끝난 세션 */
  current: BoardState | null
  /** 상태별 머문 시간(ms). 다음 변경까지, 진행 중이면 지금까지 */
  durations: Partial<Record<BoardState, number>>
  issues: number
  lastAt: string
}

const fmtDur = (ms: number) => {
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}초`
  const m = Math.floor(s / 60)
  return s % 60 ? `${m}분 ${s % 60}초` : `${m}분`
}

function group(board: VisionBoard, now: number): SessionGroup[] {
  const titles = new Map(board.courses.map((c) => [c.courseId, c.courseTitle]))
  const live = new Map(board.courses.flatMap((c) => c.candidates.map((x) => [x.exam_session_id, x.state] as const)))
  const by = new Map<string, VisionEvent[]>()
  for (const e of board.events) by.set(e.exam_session_id, [...(by.get(e.exam_session_id) ?? []), e])
  return [...by.entries()]
    .map(([id, list]) => {
      const events = [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      const current = live.get(id) ?? null
      const durations: Partial<Record<BoardState, number>> = {}
      events.forEach((e, i) => {
        const end = events[i + 1] ? new Date(events[i + 1].createdAt).getTime() : current ? now : null
        if (end !== null) durations[e.to] = (durations[e.to] ?? 0) + Math.max(0, end - new Date(e.createdAt).getTime())
      })
      const last = events[events.length - 1]
      return {
        id, events, current, durations,
        learnerName: last.learnerName,
        courseTitle: titles.get(last.courseId) ?? last.courseId,
        issues: events.filter((e) => ISSUE.has(e.to)).length,
        lastAt: last.createdAt,
      }
    })
    // 문제가 있었던 세션 → 응시 중 → 최근 변경 순
    .sort((a, b) => Number(b.issues > 0) - Number(a.issues > 0) || Number(!!b.current) - Number(!!a.current) || b.lastAt.localeCompare(a.lastAt))
}

function StateText({ state }: { state: BoardState }) {
  return (
    <span className={cn('inline-flex items-center gap-1 font-medium', BOARD_STYLE[state].text)}>
      <span className={cn('size-2 rounded-full', BOARD_STYLE[state].dot)} /> {BOARD_LABEL[state]}
    </span>
  )
}

/** 상태 변경 이벤트를 응시 세션별로 묶은 요약 목록. 세션을 누르면 타임라인을 본다 */
export function VisionSessionEvents({ board }: { board: VisionBoard }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const now = new Date(board.generatedAt).getTime()
  const sessions = group(board, now)
  const open = sessions.find((s) => s.id === openId)
  return (
    <Card
      title={
        <span className="flex items-center gap-1.5">
          상태 변경 이벤트 · 세션별
          <InfoTip label="이벤트 범위">관제 API가 내려주는 최근 30건을 응시 세션별로 묶었습니다. 변경이 많거나 오래된 세션은 앞부분이 빠져 있을 수 있습니다.</InfoTip>
        </span>
      }
      actions={<span className="text-xs text-slate-400">세션 {sessions.length}개 · 최근 이벤트 {board.events.length}건 기준</span>}
      bodyClassName="p-0"
    >
      {sessions.length ? (
        <ul className="divide-y divide-slate-100">
          {sessions.map((s) => (
            <li key={s.id}>
              <button onClick={() => setOpenId(s.id)} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-slate-50">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{s.learnerName}</span>
                    <span className="truncate text-xs text-slate-400">{s.courseTitle}</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
                    {s.current ? <StateText state={s.current} /> : <span className="text-slate-400">응시 종료</span>}
                    <span>변경 {s.events.length}회</span>
                    {s.issues > 0 && (
                      <span className="flex items-center gap-1 font-medium text-rose-600">
                        <AlertTriangle className="size-3.5" /> 문제 상태 {s.issues}회
                        {s.durations.away ? ` · 자리 비움 ${fmtDur(s.durations.away)}` : ''}
                      </span>
                    )}
                  </div>
                </div>
                <span className="shrink-0 text-[11px] text-slate-400">마지막 변경 {dateTime(s.lastAt)}</span>
                <ChevronRight className="size-4 shrink-0 text-slate-300" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="p-4"><Empty>실제 응시자의 상태 변경이 여기에 기록됩니다.</Empty></div>
      )}

      <Modal open={!!open} onClose={() => setOpenId(null)} title={open ? `${open.learnerName} · 상태 변경 타임라인` : ''} width="max-w-xl">
        {open && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>{open.courseTitle}</span>
              <span>· {open.current ? <>현재 <StateText state={open.current} /></> : '응시 종료'}</span>
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold text-slate-500">상태별 머문 시간</div>
              <div className="flex flex-wrap gap-2">
                {(Object.entries(open.durations) as [BoardState, number][]).map(([st, ms]) => (
                  <span key={st} className={cn('rounded-md px-2 py-1 text-xs ring-1 ring-inset', ISSUE.has(st) ? 'bg-rose-50 ring-rose-200' : 'bg-slate-50 ring-slate-200')}>
                    <StateText state={st} /> <span className="ml-1 text-slate-600">{fmtDur(ms)}</span>
                  </span>
                ))}
              </div>
            </div>
            <ol className="relative space-y-3 border-l border-slate-200 pl-4">
              {open.events.map((e) => (
                <li key={e.id} className="relative">
                  <span className={cn('absolute -left-[21px] top-1 size-2.5 rounded-full ring-2 ring-white', BOARD_STYLE[e.to].dot)} />
                  <div className="text-xs text-slate-400">{dateTime(e.createdAt)}</div>
                  <div className="text-sm">
                    <span className="text-slate-500">{e.from ? BOARD_LABEL[e.from] : '시작'}</span> → <StateText state={e.to} />
                  </div>
                </li>
              ))}
            </ol>
            <p className="text-[11px] text-slate-400">최근 이벤트 {open.events.length}건만 보여 줍니다. 응시 세션 <span className="font-mono">{open.id}</span></p>
          </div>
        )}
      </Modal>
    </Card>
  )
}
