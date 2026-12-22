// seat_time_policy.js(검증 페이지 원본 복사본)의 타입 선언.
import type { EState } from './seat_estate.js'
export type EDisplay = 'present' | 'absent_pending' | 'uncertain' | 'absent' | 'unavailable'
export interface TimeCandidate { name: string; key: string; confirmS: number; legacy: boolean; presentHoldS: number; absentHoldS: number; dtCapS: number; label: string }
export interface PolicyState { confirmed: 'present' | 'absent' | null; output: EDisplay | null; event: string | null; absent_s: number; uncertain_s: number; [k: string]: unknown }
export const TIME_CANDIDATES: TimeCandidate[]
export function newPolicyState(): PolicyState
export function updatePolicy(st: PolicyState, raw: EState, tS: number, p: TimeCandidate, suspended?: boolean): PolicyState
