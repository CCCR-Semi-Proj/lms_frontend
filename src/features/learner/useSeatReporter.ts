import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ApiError } from '@/api/client'
import { visionApi } from '@/api/endpoints'
import type { ClientSeatState, VisionMessage } from '@/api/types'
import { VisionReportState, type ReportSnapshot } from './vision/monitor.js'
import type { EdgeSeatRuntime } from './vision/runtime'

const HEARTBEAT_MS = 10_000
/** 시연용 가상 카메라는 실제 모델 결과가 아니므로 모델 버전을 따로 표시한다 */
const DEMO_MODEL_VERSION = 'demo-virtual-camera'

/** 시연용 가상 카메라를 쓸 수 있는지: 목 모드이거나 VITE_VISION_DEMO=true일 때만 (운영에서 가상 카메라로 대체 금지) */
export const VISION_DEMO_ALLOWED = import.meta.env.VITE_API_MODE === 'mock' || import.meta.env.VITE_VISION_DEMO === 'true'

const noopSubscribe = () => () => {}
const nullSnapshot = () => null

/**
 * 응시자 PC 쪽 자리 확인 상태 전송 (V-1).
 * - runtime이 있으면 실제 YOLO 판정(E-Single·E·E-2) 결과를 보낸다.
 * - runtime이 null이면 시연용 가상 카메라: 버튼으로 상태를 흉내 낸다 (VISION_DEMO_ALLOWED일 때만 화면에 노출).
 * 영상은 저장·전송하지 않고 상태만 보낸다: 전송 상태가 바뀌면 즉시 state_change, 그와 별도로 inference·exam_ui 각각 10초마다 heartbeat.
 * 서버가 409 SESSION_CLOSED를 주거나 화면이 닫히면 더 보내지 않는다.
 */
export function useSeatReporter(examSessionId: string | undefined, runtime: EdgeSeatRuntime | null) {
  const demo = runtime === null
  const [log, setLog] = useState<VisionMessage[]>([])
  const [closed, setClosed] = useState(false)
  const reportRef = useRef<VisionReportState | null>(null)

  // 시연용 시뮬레이션 상태
  const [seat, setSeatState] = useState<ClientSeatState>('present')
  const [inferenceStalled, setInferenceStalled] = useState(false)
  const [examUiPaused, setExamUiPaused] = useState(false)
  const demoRef = useRef({ seat, stalled: inferenceStalled, paused: examUiPaused, lastInferenceAt: Date.now() })
  demoRef.current.seat = seat
  demoRef.current.stalled = inferenceStalled
  demoRef.current.paused = examUiPaused

  const live = useSyncExternalStore(runtime?.subscribe ?? noopSubscribe, runtime?.getSnapshot ?? nullSnapshot)

  const snapshot = useCallback((): ReportSnapshot => {
    if (runtime) return runtime.report()
    const d = demoRef.current
    const stopped = d.stalled || d.seat === 'camera_error'
    return { apiState: d.seat, fps: stopped ? 0 : 1, lastInferenceAt: d.lastInferenceAt, confidence: d.seat === 'present' ? 0.9 : null }
  }, [runtime])

  const send = useCallback((msg: VisionMessage | null) => {
    if (!msg) return
    setLog((l) => [msg, ...l].slice(0, 6))
    visionApi.send(msg).catch((e) => {
      // 종료된(제출·만료) 세션: 더 보내지 않는다
      if (e instanceof ApiError && e.status === 409 && reportRef.current) {
        reportRef.current.closed = true
        setClosed(true)
      }
    })
  }, [])

  // 세션마다 전송 상태를 새로 만든다. 화면이 닫히면 closed로 막아 늦게 끝나는 콜백도 보내지 못하게 한다.
  useEffect(() => {
    if (!examSessionId) return
    const r = new VisionReportState(examSessionId, demo ? DEMO_MODEL_VERSION : undefined)
    reportRef.current = r
    setClosed(false)
    send(r.update(snapshot(), Date.now()))
    return () => {
      r.closed = true
      if (reportRef.current === r) reportRef.current = null
    }
  }, [examSessionId, demo, snapshot, send])

  // 실제 판정: 전송 상태가 바뀌면 즉시 state_change, 추론이 끊겼다가 다시 성공하면 최신 추론 시각을 바로 보낸다
  useEffect(() => {
    if (!live || !reportRef.current) return
    send(reportRef.current.observe(snapshot(), Date.now()))
  }, [live, snapshot, send])

  // 시연용: 1초마다 마지막 추론 시각 갱신 (멈춤·카메라 오류 흉내 중에는 갱신 안 함)
  useEffect(() => {
    if (!examSessionId || !demo) return
    const t = setInterval(() => {
      const d = demoRef.current
      if (!d.stalled && d.seat !== 'camera_error') d.lastInferenceAt = Date.now()
    }, 1000)
    return () => clearInterval(t)
  }, [examSessionId, demo])

  // Heartbeat (추론 쪽 + 시험 화면 쪽 각각 10초)
  useEffect(() => {
    if (!examSessionId) return
    const beat = () => {
      const r = reportRef.current
      if (!r) return
      const snap = snapshot()
      send(r.heartbeat('inference', snap, Date.now()))
      if (!demoRef.current.paused || !demo) send(r.heartbeat('exam_ui', snap, Date.now()))
    }
    const t = setInterval(beat, HEARTBEAT_MS)
    return () => clearInterval(t)
  }, [examSessionId, demo, snapshot, send])

  const setSeat = (s: ClientSeatState) => {
    if (s === demoRef.current.seat) return
    demoRef.current.seat = s
    if (s !== 'camera_error') demoRef.current.lastInferenceAt = Date.now()
    setSeatState(s)
    if (reportRef.current) send(reportRef.current.update(snapshot(), Date.now()))
  }

  return {
    log,
    closed,
    demo: demo ? { seat, setSeat, inferenceStalled, setInferenceStalled, examUiPaused, setExamUiPaused } : null,
  }
}
