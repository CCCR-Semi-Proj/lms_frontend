// seat_estate.js(검증 페이지 원본 복사본)의 타입 선언. 운영 경로에서 쓰는 것만 선언한다.
export type EState = 'present' | 'absent' | 'uncertain' | 'unavailable'
export interface EBox { box: [number, number, number, number]; score: number }
export interface EProfile { status: 'ok' | 'failed'; reason?: string | null; frame_size: [number, number]; device_id?: string | null; [k: string]: unknown }
export const E_DEFAULTS: Record<string, number | boolean>
export function decideE(boxes: EBox[], w: number, h: number, prof: EProfile | null, cfg?: Record<string, number | boolean>): {
  state: EState; reason?: string | null; chosen: number | null; needs_recalibration?: boolean
}
export class ECalibrator {
  constructor(cfg?: Record<string, number | boolean>, opts?: { normalFrames?: number; extraFrames?: number; waitMs?: number })
  state: 'idle' | 'waiting' | 'collecting' | 'ok' | 'failed'
  profile: EProfile | null
  start(mode: 'single' | 'multi', poses: string[], now: number, deviceId?: string | null): void
  frame(boxes: EBox[], w: number, h: number, now: number): void
  blocked(deviceId: string | null): string | null
  summary(now: number): { state: string; collected: number; target: number; wait_left_ms: number }
}
