import type { ClientSeatState, VisionMessage } from '@/api/types'
import type { EBox, EProfile } from './edge/seat_estate.js'
import type { Detection } from './edge/seat.js'
import type { EDisplay, TimeCandidate } from './edge/seat_time_policy.js'

export const OPERATING: {
  readonly modelFile: string; readonly modelVersion: string; readonly modelSha256: string; readonly modelBytes: number
  readonly inputSize: [number, number]; readonly scoreThreshold: number; readonly nmsThreshold: number; readonly intervalMs: number
  readonly camera: { width: number; height: number }; readonly wasmThreads: number
  readonly calibration: { mode: 'single'; normalFrames: number; waitMs: number }; readonly timePolicy: string
}
export const TIME_POLICY: TimeCandidate
export function toBoxes(dets: Detection[], conf?: number): EBox[]
export function apiStateOf(s: { cameraOk: boolean; display: EDisplay | null }): ClientSeatState

export interface FrameResult {
  display: EDisplay; raw: string | null; reason: string | null; absentS: number; uncertainS: number
  confidence: number | null; needsRecalibration: boolean; event: string | null
  /** 진단용 숫자 (개발 모드 로그에만 사용) */
  verdicts?: BoxVerdict[]
}
export interface CalibrationStatus { state: string; collected: number; target: number; waitLeftMs: number; reason: string | null }
export class SeatMonitor {
  readonly calibrating: boolean
  /** E-Single 보정 결과 (보정 전·실패면 null) */
  profile: EProfile | null
  startCalibration(nowMs: number, deviceId?: string | null): void
  calibration(nowMs: number): CalibrationStatus
  blocked(deviceId: string | null): string | null
  pause(tS: number): void
  frame(boxes: EBox[], w: number, h: number, tS: number, nowMs: number): FrameResult
}
export interface BoxVerdict { score: number; cx: number; cy: number; w: number; h: number; area: number; verdict: string | null; rule: string | null; chosen: boolean }
export class FpsMeter {
  constructor(windowMs?: number)
  reset(nowMs: number): void
  tick(nowMs: number): void
  fps(nowMs: number): number
}
export interface ReportSnapshot { /** null: 카메라 준비 결과가 아직 없음 (전송하지 않음) */ apiState: ClientSeatState | null; fps: number; lastInferenceAt: number | null; confidence: number | null }
export const RESUME_GAP_MS: number
export class VisionReportState {
  constructor(examSessionId: string, modelVersion?: string)
  state: ClientSeatState | null
  closed: boolean
  update(snap: ReportSnapshot, nowMs: number): VisionMessage | null
  /** 실시간 스냅숏 반영: 상태 변경이면 state_change, 같은 상태에서 추론이 RESUME_GAP_MS 넘게 끊긴 뒤 다시 성공하면 inference heartbeat */
  observe(snap: ReportSnapshot, nowMs: number): VisionMessage | null
  heartbeat(source: 'inference' | 'exam_ui', snap: ReportSnapshot, nowMs: number): VisionMessage | null
}
