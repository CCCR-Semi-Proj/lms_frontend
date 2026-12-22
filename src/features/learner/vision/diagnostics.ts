/**
 * 자리 판정 진단 로그 — 개발 모드(import.meta.env.DEV) 전용.
 * - 프레임마다 숫자만 남긴다: 박스 정규화 좌표·면적·점수, E 공간 판정(verdict·rule), E-2 시간 판정 상태, 전송 상태 계산에 쓰인 값.
 * - 영상·이미지·텐서는 남기지 않고, 서버로 보내지 않는다. 수강생 화면에도 표시하지 않는다.
 * - 개발자 도구 콘솔: `__seatDiag.summary()`, `__seatDiag.frames()`, `__seatDiag.download()` (내 PC에 JSON 저장)
 * 운영 빌드에서는 호출부가 `if (import.meta.env.DEV)`로 감싸져 있어 번들에서 빠진다.
 */
import type { EProfile } from './edge/seat_estate.js'
import type { FrameResult } from './monitor.js'

const MAX_FRAMES = 1800 // 1초 주기 약 30분

interface DiagInput { t: number; phase: string; frame: [number, number]; ms: number; r: FrameResult; profile: EProfile | null }

interface DiagFrame {
  t: string; phase: string; frame: [number, number]; ms: number
  raw: string | null; reason: string | null; display: string; absentS: number; uncertainS: number; event: string | null
  boxes: NonNullable<FrameResult['verdicts']>
}

const frames: DiagFrame[] = []
let profileSummary: Record<string, unknown> | null = null

function summarizeProfile(p: EProfile | null) {
  const n = (p as { poses?: { normal?: { profile?: Record<string, number> } } } | null)?.poses?.normal?.profile
  if (!p || !n) return null
  const pick = ['cx', 'cy', 'w', 'h', 'area', 'aspect', 'top', 'bottom', 'cx_lo', 'cx_hi', 'cy_lo', 'cy_hi']
  return { status: p.status, frame_size: p.frame_size, normal: Object.fromEntries(pick.map((k) => [k, n[k]])) }
}

export function recordDiag({ t, phase, frame, ms, r, profile }: DiagInput) {
  profileSummary = summarizeProfile(profile) ?? profileSummary
  frames.push({
    t: new Date(t).toISOString(), phase, frame, ms, raw: r.raw, reason: r.reason, display: r.display,
    absentS: r.absentS, uncertainS: r.uncertainS, event: r.event, boxes: r.verdicts ?? [],
  })
  if (frames.length > MAX_FRAMES) frames.shift()
}

function summary() {
  const count = (key: (f: DiagFrame) => string) => frames.reduce<Record<string, number>>((a, f) => ((a[key(f)] = (a[key(f)] ?? 0) + 1), a), {})
  return {
    frames: frames.length,
    profile: profileSummary,
    display: count((f) => f.display),
    raw_reason: count((f) => `${f.raw}:${f.reason}`),
    box_rules: count((f) => (f.boxes.length ? f.boxes.map((b) => `${b.verdict}:${b.rule}`).join('|') : 'no_box')),
  }
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  Object.assign(window, {
    __seatDiag: {
      frames: () => frames.slice(),
      summary,
      clear: () => { frames.length = 0 },
      download: () => {
        const blob = new Blob([JSON.stringify({ kind: 'lms_seat_diag', note: '숫자 진단 로그 (영상·이미지 없음)', summary: summary(), frames }, null, 1)], { type: 'application/json' })
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `seat_diag_${new Date().toISOString().replace(/[:.]/g, '-')}.json` })
        a.click()
        URL.revokeObjectURL(a.href)
      },
    },
  })
}
