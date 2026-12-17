import { useCallback, useEffect, useRef, useState } from 'react'
import { visionApi } from '@/api/endpoints'
import type { ClientSeatState, VisionMessage } from '@/api/types'

const HEARTBEAT_MS = 10_000
const MODEL_VERSION = 'yolo-nano-int8'

/**
 * 응시자 PC 쪽 자리 확인 상태 전송 (V-1).
 * 실제로는 ONNX Runtime Web으로 YOLO person 검출을 돌린다. 프로토타입에서는 검출 결과를 버튼으로 시뮬레이션한다.
 * 영상은 저장·전송하지 않고 상태만 보낸다: 상태가 바뀌면 즉시 state_change, 그와 별도로 10초마다 heartbeat.
 */
export function useSeatReporter(examSessionId: string | undefined) {
  const [seat, setSeatState] = useState<ClientSeatState>('present')
  const [inferenceStalled, setInferenceStalled] = useState(false)
  const [examUiPaused, setExamUiPaused] = useState(false)
  const [log, setLog] = useState<VisionMessage[]>([])

  const stateSince = useRef(new Date().toISOString())
  const lastInferenceAt = useRef(new Date().toISOString())
  const seatRef = useRef(seat)
  const stalledRef = useRef(inferenceStalled)
  const pausedRef = useRef(examUiPaused)
  seatRef.current = seat
  stalledRef.current = inferenceStalled
  pausedRef.current = examUiPaused

  const build = useCallback(
    (source: VisionMessage['source'], type: VisionMessage['type']): VisionMessage => ({
      exam_session_id: examSessionId!,
      source,
      type,
      state: seatRef.current,
      stateSince: stateSince.current,
      modelVersion: MODEL_VERSION,
      fps: stalledRef.current || seatRef.current === 'camera_error' ? 0 : 22 + Math.round(Math.random() * 30) / 10,
      lastInferenceAt: lastInferenceAt.current,
      sentAt: new Date().toISOString(),
      confidence: seatRef.current === 'present' ? 0.82 + Math.round(Math.random() * 15) / 100 : undefined,
    }),
    [examSessionId],
  )

  const send = useCallback(
    (msg: VisionMessage) => {
      setLog((l) => [msg, ...l].slice(0, 6))
      visionApi.send(msg).catch(() => {})
    },
    [],
  )

  // 추론 루프 (1초마다 마지막 추론 시각 갱신)
  useEffect(() => {
    if (!examSessionId) return
    const t = setInterval(() => {
      if (!stalledRef.current && seatRef.current !== 'camera_error') lastInferenceAt.current = new Date().toISOString()
    }, 1000)
    return () => clearInterval(t)
  }, [examSessionId])

  // Heartbeat (추론 쪽 + 시험 화면 쪽 각각)
  useEffect(() => {
    if (!examSessionId) return
    const beat = () => {
      send(build('inference', 'heartbeat'))
      if (!pausedRef.current) send(build('exam_ui', 'heartbeat'))
    }
    beat()
    const t = setInterval(beat, HEARTBEAT_MS)
    return () => clearInterval(t)
  }, [examSessionId, build, send])

  const setSeat = (s: ClientSeatState) => {
    if (s === seatRef.current) return
    seatRef.current = s
    stateSince.current = new Date().toISOString()
    if (s !== 'camera_error') lastInferenceAt.current = stateSince.current
    setSeatState(s)
    if (examSessionId) send(build('inference', 'state_change'))
  }

  return { seat, setSeat, inferenceStalled, setInferenceStalled, examUiPaused, setExamUiPaused, log }
}
