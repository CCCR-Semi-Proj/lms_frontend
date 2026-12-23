import { useQuery } from '@tanstack/react-query'
import { hitlApi } from '@/api/endpoints'

/** 강사 승인함의 대기 건수 (사이드바 배지). 승인함 화면과 같은 쿼리 키를 써서 결과를 공유한다 */
export function usePendingHitlCount(enabled: boolean) {
  const appeals = useQuery({ queryKey: ['hitl', 'appeals', 'pending'], queryFn: () => hitlApi.appeals('pending'), enabled, refetchInterval: 30_000 })
  const reports = useQuery({ queryKey: ['hitl', 'reports', 'pending'], queryFn: () => hitlApi.blockReports('pending'), enabled, refetchInterval: 30_000 })
  if (!enabled) return 0
  return (appeals.data?.length ?? 0) + (reports.data?.length ?? 0)
}

/** 접수 후 지난 시간. 24시간 이상이면 오래 기다린 요청으로 강조한다 */
export function waitingOf(iso: string) {
  const ms = Math.max(0, Date.now() - new Date(iso).getTime())
  const h = Math.floor(ms / 3_600_000)
  const label = h >= 24 ? `${Math.floor(h / 24)}일 대기` : h >= 1 ? `${h}시간 대기` : `${Math.max(1, Math.floor(ms / 60_000))}분 대기`
  return { label, overdue: h >= 24 }
}
