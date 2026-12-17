import type { AppealStatus, BlockReportStatus, BoardState } from '@/api/types'
import { Badge } from './ui'

export function AppealStatusBadge({ status }: { status: AppealStatus }) {
  const map = {
    ai_reviewing: ['AI 재평가 중', 'violet'],
    pending_instructor: ['강사 검토 대기', 'amber'],
    corrected: ['점수 정정', 'green'],
    maintained: ['기존 점수 유지', 'gray'],
  } as const
  const [label, tone] = map[status]
  return <Badge tone={tone}>{label}</Badge>
}

export function ReportStatusBadge({ status }: { status: BlockReportStatus }) {
  const map = {
    ai_reviewing: ['AI 분석 중', 'violet'],
    pending_instructor: ['강사 검토 대기 · 차단 유지 중', 'amber'],
    upheld: ['차단 유지', 'red'],
    false_positive: ['오탐 확정', 'green'],
  } as const
  const [label, tone] = map[status]
  return <Badge tone={tone}>{label}</Badge>
}

export function AiLabelBadge({ label }: { label: 'violation' | 'false_positive' | 'undecided' }) {
  const map = { violation: ['위반', 'red'], false_positive: ['오탐', 'green'], undecided: ['보류', 'amber'] } as const
  const [text, tone] = map[label]
  return <Badge tone={tone}>AI 분류: {text}</Badge>
}

export const BOARD_STYLE: Record<BoardState, { bg: string; dot: string; text: string }> = {
  active: { bg: 'bg-blue-50 border-blue-300', dot: 'bg-blue-500', text: 'text-blue-700' },
  away: { bg: 'bg-rose-50 border-rose-400', dot: 'bg-rose-500 animate-pulse', text: 'text-rose-700' },
  camera_error: { bg: 'bg-slate-100 border-slate-300', dot: 'bg-slate-400', text: 'text-slate-600' },
  inference_error: { bg: 'bg-slate-100 border-slate-300', dot: 'bg-slate-400', text: 'text-slate-600' },
  disconnected: { bg: 'bg-slate-100 border-slate-300', dot: 'bg-slate-400', text: 'text-slate-600' },
}

export const BOARD_LABEL: Record<BoardState, string> = {
  active: '응시 중',
  away: '자리 비움',
  camera_error: '카메라 오류',
  inference_error: '추론 장애',
  disconnected: '연결 끊김',
}
