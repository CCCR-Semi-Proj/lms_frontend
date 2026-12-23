import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { appealApi, blockReportApi } from '@/api/endpoints'
import type { Appeal, BlockReport } from '@/api/types'

/**
 * 강사 결정이 나온 이의신청·차단 신고 중 학습자가 아직 확인하지 않은 건.
 * 확인 여부는 서버 상태가 아니라 이 브라우저의 표시용 기록이다 (localStorage).
 */
const key = (userId: string) => `lms:seen-results:${userId}`
const EVENT = 'lms:seen-results'

export const isDecidedAppeal = (a: Appeal) => a.status === 'corrected' || a.status === 'maintained'
export const isDecidedReport = (r: BlockReport) => r.status === 'upheld' || r.status === 'false_positive'

export function readSeen(userId: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(key(userId)) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

export function markSeen(userId: string, ids: string[]) {
  const seen = readSeen(userId)
  const before = seen.size
  ids.forEach((id) => seen.add(id))
  if (seen.size === before) return
  localStorage.setItem(key(userId), JSON.stringify([...seen]))
  window.dispatchEvent(new Event(EVENT))
}

/** 사이드바 알림 점에 쓰는 미확인 결과 수 */
export function useUnseenResultCount(userId: string, enabled: boolean) {
  const appeals = useQuery({ queryKey: ['appeals'], queryFn: appealApi.mine, enabled, refetchInterval: 30_000 })
  const reports = useQuery({ queryKey: ['block-reports'], queryFn: blockReportApi.mine, enabled, refetchInterval: 30_000 })
  const [, bump] = useState(0)
  useEffect(() => {
    const on = () => bump((n) => n + 1)
    window.addEventListener(EVENT, on)
    window.addEventListener('storage', on)
    return () => {
      window.removeEventListener(EVENT, on)
      window.removeEventListener('storage', on)
    }
  }, [])
  if (!enabled) return 0
  const seen = readSeen(userId)
  const decided = [...(appeals.data?.filter(isDecidedAppeal) ?? []), ...(reports.data?.filter(isDecidedReport) ?? [])]
  return decided.filter((x) => !seen.has(x.id)).length
}
