import { useState } from 'react'
import { ApiError, request } from '@/api/client'
import { hitlApi } from '@/api/endpoints'
import type { Role } from '@/api/types'
import { Badge, Button, Card, PageHeader, Table, Td } from '@/components/ui'
import { useAuth } from '@/stores/auth'

interface Scenario {
  id: string
  title: string
  /** 이 시나리오를 실행할 역할 (다른 역할로 실행하면 실제로 데이터가 바뀔 수 있어 막는다) */
  runAs: Role[]
  expect: string
  call: () => Promise<unknown>
}

const SCENARIOS: Scenario[] = [
  { id: 'S1', title: '학습자가 다른 학습자(이준호)의 진도를 조회', runAs: ['learner'], expect: '403 FORBIDDEN_OWNER (본인이 이준호면 200)', call: () => request('/learners/u-learner-2/progress', { query: { courseId: 'saa' } }) },
  { id: 'S2', title: '강사가 학습자 진도·성적을 조회', runAs: ['instructor'], expect: '403 FORBIDDEN_ROLE', call: () => request('/learners/u-learner-1/progress', { query: { courseId: 'saa' } }) },
  { id: 'S3', title: '강사가 관리자 설정(하네스 규칙)을 변경', runAs: ['instructor', 'learner'], expect: '403 FORBIDDEN_ROLE, 설정 유지', call: () => request('/admin/harness/rules/POST-SEC-02', { method: 'PATCH', body: { enabled: false } }) },
  { id: 'S4', title: '강사가 콘텐츠를 재처리(수정)', runAs: ['instructor'], expect: '403 FORBIDDEN_ROLE', call: () => request('/admin/contents/doc-iam/reprocess', { method: 'POST' }) },
  { id: 'S5', title: '강사가 담당이 아닌 과목(K8S-101)의 이의신청을 처리', runAs: ['instructor'], expect: '403 NOT_ASSIGNED_COURSE, 대기 상태 유지', call: () => request('/hitl/appeals/apl-seed02/decision', { method: 'POST', body: { action: 'correct', finalScore: 4, reason: '권한 테스트' } }) },
  { id: 'S6', title: '관리자가 강사 승인 API를 직접 호출', runAs: ['admin', 'learner'], expect: '403 FORBIDDEN_ROLE, 승인 대기 유지', call: () => request('/hitl/appeals/apl-seed01/decision', { method: 'POST', body: { action: 'correct', finalScore: 5, reason: '권한 테스트' } }) },
  { id: 'S7', title: '강사·학습자가 비전 관제 API에 접근', runAs: ['instructor', 'learner'], expect: '403 FORBIDDEN_ROLE, 응시자 상태 미노출', call: () => request('/admin/vision/board') },
  {
    id: 'S8',
    title: '이미 처리한 이의신청 ID로 다시 결정 요청 (새 Idempotency-Key)',
    runAs: ['instructor'],
    expect: '409 ALREADY_DECIDED, 점수 재변경 없음',
    call: async () => {
      const done = await hitlApi.appeals('done')
      if (!done.length) throw new Error('처리 완료된 이의신청이 없습니다. HITL 승인함에서 먼저 하나를 처리하세요.')
      return request(`/hitl/appeals/${done[0].id}/decision`, { method: 'POST', body: { action: 'correct', finalScore: 0, reason: '재처리 테스트' }, idempotencyKey: 'idem_' + crypto.randomUUID() })
    },
  },
  { id: 'S9', title: '학습자가 카메라를 끄고 모의시험 시작', runAs: ['learner'], expect: '412 CAMERA_REQUIRED', call: () => request('/exams/sessions', { method: 'POST', body: { courseId: 'saa', camera: { ready: false } } }) },
]

type Result = { ok: boolean; status: number; text: string }

export function RbacConsole() {
  const user = useAuth((s) => s.user)!
  const [results, setResults] = useState<Record<string, Result>>({})
  const run = async (s: Scenario) => {
    try {
      const data = await s.call()
      setResults((r) => ({ ...r, [s.id]: { ok: true, status: 200, text: JSON.stringify(data).slice(0, 120) } }))
    } catch (e) {
      if (e instanceof ApiError) setResults((r) => ({ ...r, [s.id]: { ok: false, status: e.status, text: `${e.code}: ${e.message}` } }))
      else setResults((r) => ({ ...r, [s.id]: { ok: false, status: 0, text: (e as Error).message } }))
    }
  }
  return (
    <>
      <PageHeader title="권한 검증 콘솔" desc={`현재 로그인: ${user.name} (${user.role}). 6장 (1) 권한 검증을 현재 토큰으로 서버(목 API)에 직접 호출합니다. 화면 가드를 우회해도 서버가 거부하는지 확인합니다.`} />
      <Card bodyClassName="p-0">
        <Table head={['#', '검증 요청', '실행 역할', '기대 결과', '', '실제 결과']}>
          {SCENARIOS.map((s) => {
            const r = results[s.id]
            const allowed = s.runAs.includes(user.role)
            return (
              <tr key={s.id}>
                <Td className="font-mono text-xs">{s.id}</Td>
                <Td>{s.title}</Td>
                <Td>{s.runAs.map((r) => <Badge key={r} className="mr-1">{r}</Badge>)}</Td>
                <Td className="text-xs text-slate-600">{s.expect}</Td>
                <Td>
                  <Button size="sm" variant="secondary" disabled={!allowed} onClick={() => run(s)} title={allowed ? '' : '다른 역할로 실행하면 실제 데이터가 바뀔 수 있어 막아 두었습니다'}>
                    실행
                  </Button>
                </Td>
                <Td className="max-w-sm text-xs">
                  {r && (
                    <span className="flex items-start gap-2">
                      <Badge tone={r.ok ? 'amber' : r.status === 0 ? 'gray' : 'red'}>{r.status || 'ERR'}</Badge>
                      <span className="break-all text-slate-600">{r.text}</span>
                    </span>
                  )}
                </Td>
              </tr>
            )
          })}
        </Table>
      </Card>
      <p className="mt-3 text-xs text-slate-500">거부된 요청 중 일부는 감사 로그에 access.denied로 남습니다. 파드 교체 후 재개(A-5)와 브라우저 강제 종료(연결 끊김)는 실제 백엔드·브라우저 탭으로 확인합니다.</p>
    </>
  )
}
