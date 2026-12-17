/**
 * 비전 관제 상태 판단 (3장 (13) "응시 상태 판단 기준").
 * 서버는 응시자 PC가 알릴 수 없는 상황(브라우저 종료·네트워크 단절·추론 멈춤)을 시간 기준으로 판단한다.
 */
import type { BoardState, EdgeModelStat, VisionBoard, VisionCandidate, VisionCourseBoard } from '@/api/types'
import { COURSES } from '../db/content'
import { nextId, now, type MockDb, type VisionSessionRow } from '../db'

export const AWAY_SEC = 10
export const INFERENCE_STALE_SEC = 15
export const DISCONNECT_SEC = 30
export const ALARM_THRESHOLD = 2
const HEARTBEAT_SEC = 10

export const STATE_LABEL: Record<BoardState, string> = {
  active: '응시 중',
  away: '자리 비움',
  camera_error: '카메라 오류',
  inference_error: '추론 장애',
  disconnected: '연결 끊김',
}

export function deriveState(v: VisionSessionRow, at = Date.now()): BoardState {
  const sec = (iso: string) => (at - new Date(iso).getTime()) / 1000
  if (sec(v.lastExamUiHeartbeatAt) > DISCONNECT_SEC || sec(v.lastInferenceHeartbeatAt) > DISCONNECT_SEC) return 'disconnected'
  if (v.state === 'camera_error') return 'camera_error'
  // 추론 장애: Heartbeat는 오는데, 그 Heartbeat가 알려 준 마지막 추론 시각이 15초 넘게 멈춰 있다.
  // (Heartbeat 자체가 끊긴 경우는 위의 연결 끊김으로 판단한다)
  const inferenceLagSec = (new Date(v.lastInferenceHeartbeatAt).getTime() - new Date(v.lastInferenceAt).getTime()) / 1000
  const heartbeatFresh = sec(v.lastInferenceHeartbeatAt) <= HEARTBEAT_SEC + 2
  if (inferenceLagSec > INFERENCE_STALE_SEC || (heartbeatFresh && sec(v.lastInferenceAt) > INFERENCE_STALE_SEC)) return 'inference_error'
  if (v.state === 'absent' && sec(v.stateSince) >= AWAY_SEC) return 'away'
  return 'active'
}

/** 실제 응시자 외에 관제 화면을 채우는 가상 응시자 */
const SIMULATED: { id: string; name: string; courseId: string; scenario: BoardState; model: string }[] = [
  { id: 'exs-sim-a', name: '가상 응시자 A', courseId: 'saa', scenario: 'active', model: 'yolo-nano-int8' },
  { id: 'exs-sim-b', name: '가상 응시자 B', courseId: 'saa', scenario: 'active', model: 'yolo-nano-int8' },
  { id: 'exs-sim-c', name: '가상 응시자 C', courseId: 'saa', scenario: 'away', model: 'yolo-nano-fp32' },
  { id: 'exs-sim-d', name: '가상 응시자 D', courseId: 'saa', scenario: 'inference_error', model: 'yolo-nano-int8' },
  { id: 'exs-sim-e', name: '가상 응시자 E', courseId: 'kube', scenario: 'active', model: 'yolo-nano-int8' },
  { id: 'exs-sim-f', name: '가상 응시자 F', courseId: 'kube', scenario: 'disconnected', model: 'yolo-nano-fp32' },
  { id: 'exs-sim-g', name: '가상 응시자 G', courseId: 'kube', scenario: 'camera_error', model: 'yolo-nano-int8' },
]

function simulated(at: number): (VisionCandidate & { courseId: string })[] {
  const iso = (secAgo: number) => new Date(at - secAgo * 1000).toISOString()
  return SIMULATED.map((s) => {
    const hb = s.scenario === 'disconnected' ? 48 : (at / 1000) % 10
    const inf = s.scenario === 'inference_error' ? 22 : s.scenario === 'disconnected' ? 48 : 0.2
    return {
      courseId: s.courseId,
      exam_session_id: s.id,
      userId: 'sim',
      learnerName: s.name,
      state: s.scenario,
      stateLabel: STATE_LABEL[s.scenario],
      lastHeartbeatAt: iso(hb),
      lastInferenceAt: iso(inf),
      modelVersion: s.model,
      fps: s.scenario === 'inference_error' ? 0 : s.model.includes('int8') ? 23.8 : 14.6,
      confidence: s.scenario === 'active' ? 0.88 : undefined,
    }
  })
}

const EDGE_MODELS: EdgeModelStat[] = [
  { version: 'yolo-nano-fp32', precision: 'FP32', fileSizeMb: 10.2, latencyMs: 68.4, fps: 14.6, memoryMb: 182, precisionMetric: 0.962, recall: 0.951, missedSeated: 5, activeClients: 0 },
  { version: 'yolo-nano-int8', precision: 'INT8', fileSizeMb: 2.9, latencyMs: 42.0, fps: 23.8, memoryMb: 121, precisionMetric: 0.955, recall: 0.932, missedSeated: 7, activeClients: 0 },
]

export function buildBoard(db: MockDb): VisionBoard {
  const at = Date.now()
  const real: (VisionCandidate & { courseId: string })[] = []

  for (const v of db.visionSessions.filter((x) => !x.closed)) {
    const state = deriveState(v, at)
    if (state !== v.lastBoardState) {
      const user = db.users.find((u) => u.id === v.userId)
      db.visionEvents.unshift({
        id: nextId(db, 'vev'),
        exam_session_id: v.exam_session_id,
        learnerName: user?.name ?? v.userId,
        courseId: v.courseId,
        from: v.lastBoardState ?? null,
        to: state,
        createdAt: now(),
      })
      v.lastBoardState = state
    }
    const user = db.users.find((u) => u.id === v.userId)
    real.push({
      courseId: v.courseId,
      exam_session_id: v.exam_session_id,
      userId: v.userId,
      learnerName: user?.name ?? v.userId,
      state,
      stateLabel: STATE_LABEL[state],
      lastHeartbeatAt: [v.lastExamUiHeartbeatAt, v.lastInferenceHeartbeatAt].sort()[0],
      lastInferenceAt: v.lastInferenceAt,
      modelVersion: v.modelVersion,
      fps: v.fps,
      confidence: v.confidence,
    })
  }
  db.visionEvents = db.visionEvents.slice(0, 200)

  const all = [...real, ...simulated(at)]
  const courses: VisionCourseBoard[] = COURSES.map((c) => {
    const candidates = all.filter((x) => x.courseId === c.id).map(({ courseId: _c, ...rest }) => rest)
    const counts = { active: 0, away: 0, camera_error: 0, inference_error: 0, disconnected: 0 } as Record<BoardState, number>
    candidates.forEach((x) => (counts[x.state] += 1))
    return {
      courseId: c.id,
      courseTitle: `${c.code} ${c.title}`,
      candidates,
      counts,
      alarm: { threshold: ALARM_THRESHOLD, triggered: counts.away >= ALARM_THRESHOLD, channel: 'n8n → Slack #exam-proctor' },
    }
  })

  const models = EDGE_MODELS.map((m) => ({ ...m, activeClients: all.filter((x) => x.modelVersion === m.version && x.state !== 'disconnected').length }))

  return { generatedAt: new Date(at).toISOString(), refreshSec: 5, courses, events: db.visionEvents.slice(0, 30), models }
}
