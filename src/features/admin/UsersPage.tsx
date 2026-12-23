import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { adminApi } from '@/api/endpoints'
import type { AdminUser, CreateUserRequest, Role } from '@/api/types'
import { Badge, Button, Card, cn, ErrorBox, Input, Modal, PageHeader, Select, Spinner, Table, Td } from '@/components/ui'
import { dateTime, secondsAgo } from '@/lib/format'

const ROLE: Record<Role, string> = { learner: '수강생', instructor: '강사', admin: '관리자' }
const ROLE_TONE: Record<Role, 'amber' | 'blue' | 'gray'> = { learner: 'amber', instructor: 'blue', admin: 'gray' }

/** 프로젝트 RBAC 표 요약(수강생·강사·관리자). null은 권한 없음. 실제 허용 범위는 서버가 검사하며 아래 '상세'가 서버 기준이다 */
const MATRIX: { feature: string; cells: [string | null, string | null, string | null] }[] = [
  { feature: '학습·튜터·모의시험', cells: ['본인 이용', null, null] },
  { feature: '학습 진도와 평가 결과', cells: ['본인 조회', null, null] },
  { feature: '모의시험 자리 확인 상태', cells: ['본인 상태 표시', null, '응시 중 과목별 상태 조회'] },
  { feature: '강의 자료와 단원', cells: ['수강 자료 열람', null, '등록·수정·재처리'] },
  { feature: '서술형 채점 이의신청', cells: ['본인 재검토 요청·결과 조회', '담당 과목 배정 건 검토·결정', null] },
  { feature: '학습 질문 차단 신고', cells: ['본인 신고·결과 확인', '담당 과목 차단 유지·오탐 확정', '규칙별 통계·정책 개선'] },
  { feature: '보안 위반·시스템 이상', cells: [null, null, '조사·조치'] },
  { feature: '계정·모델·비용·감사 로그', cells: [null, null, '관리'] },
  { feature: '모니터링·모델 비교·트레이스', cells: [null, null, '조회·설정'] },
]
const ROLES: Role[] = ['learner', 'instructor', 'admin']

export function UsersPage() {
  const qc = useQueryClient()
  const users = useQuery({ queryKey: ['admin', 'users'], queryFn: adminApi.users })
  const perms = useQuery({ queryKey: ['admin', 'perms'], queryFn: adminApi.permissions })
  const courses = useQuery({ queryKey: ['admin', 'courses'], queryFn: adminApi.courses })
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<CreateUserRequest['role']>('learner')
  const [courseIds, setCourseIds] = useState<string[]>([])
  const [createdName, setCreatedName] = useState('')
  const [roleFilter, setRoleFilter] = useState<Role | 'all'>('all')
  const [detail, setDetail] = useState<AdminUser | null>(null)
  const create = useMutation({
    mutationFn: adminApi.createUser,
    onSuccess: (created) => {
      setCreatedName(created.name)
      setName('')
      setEmail('')
      setPassword('')
      setCourseIds([])
      setOpen(false)
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] })
    },
  })
  function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCreatedName('')
    create.mutate({
      name: name.trim(), email: email.trim(), password, role,
      courseIds,
    })
  }
  if (users.isLoading) return <Spinner />
  return (
    <>
      <PageHeader title="사용자·권한" desc="역할과 담당 과목은 서버에서 검사합니다. 변경 내역은 감사 로그에 남습니다." />
      <Modal open={open} onClose={() => { if (!create.isPending) { setOpen(false); setPassword(''); create.reset() } }} title="계정 생성" width="max-w-2xl">
        <form onSubmit={createAccount} className="grid max-h-[75vh] gap-4 overflow-y-auto md:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">이름
            <Input className="mt-1" value={name} maxLength={200} required onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="text-sm font-medium text-slate-700">이메일
            <Input className="mt-1" type="email" value={email} maxLength={254} required autoComplete="off" onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="text-sm font-medium text-slate-700">초기 비밀번호
            <Input className="mt-1" type="password" value={password} maxLength={1024} required autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label className="text-sm font-medium text-slate-700">역할
            <Select className="mt-1" value={role} onChange={(e) => setRole(e.target.value as CreateUserRequest['role'])}>
              <option value="learner">수강생</option>
              <option value="instructor">강사</option>
            </Select>
          </label>
          <div className="text-sm font-medium text-slate-700 md:col-span-2">
            <label htmlFor="course-choice">과목 선택 <span className="font-normal text-slate-500">선택 사항</span></label>
            <Select id="course-choice" className="mt-1" value="" disabled={courses.isLoading || !!courses.error}
              onChange={(e) => { if (e.target.value) setCourseIds((ids) => [...ids, e.target.value]) }}>
              <option value="">{courses.isLoading ? '과목을 불러오는 중' : '과목을 선택하세요'}</option>
              {courses.data?.filter((course) => !courseIds.includes(course.id)).map((course) => (
                <option key={course.id} value={course.id}>{course.title}</option>
              ))}
            </Select>
            <ErrorBox error={courses.error} className="mt-2" />
            <div className="mt-2 flex flex-wrap gap-2">
              {courseIds.map((id) => (
                <span key={id} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-xs">
                  {courses.data?.find((course) => course.id === id)?.title ?? id}
                  <button type="button" aria-label={`${courses.data?.find((course) => course.id === id)?.title ?? id} 과목 제거`}
                    onClick={() => setCourseIds((ids) => ids.filter((item) => item !== id))}>✕</button>
                </span>
              ))}
            </div>
          </div>
          <div className="md:col-span-2">
            <Button type="submit" loading={create.isPending}>계정 생성</Button>
            <ErrorBox error={create.error} className="mt-2" />
          </div>
        </form>
      </Modal>
      {createdName && <p role="status" className="mb-3 text-sm text-emerald-700">{createdName} 계정을 생성했습니다.</p>}
      <ErrorBox error={users.error} className="mb-4" />
      <div className="mb-3 flex flex-wrap gap-1.5">
        {(['all', ...ROLES] as const).map((r) => {
          const n = r === 'all' ? (users.data?.length ?? 0) : (users.data?.filter((u) => u.role === r).length ?? 0)
          return (
            <button key={r} onClick={() => setRoleFilter(r)} className={cn('rounded-full border px-3 py-1 text-xs', roleFilter === r ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-brand-500')}>
              {r === 'all' ? '전체' : ROLE[r]} <span className={cn('ml-0.5', roleFilter === r ? 'text-brand-100' : 'text-slate-400')}>{n}</span>
            </button>
          )
        })}
      </div>
      <Card title="계정" bodyClassName="p-0" actions={<Button onClick={() => { setCreatedName(''); setOpen(true) }}>계정 생성</Button>}>
        <Table head={['이름', '이메일', '역할', '담당·수강 과목', '상태', '마지막 로그인']}>
          {users.data?.filter((u) => roleFilter === 'all' || u.role === roleFilter).map((u) => (
            <tr key={u.id} onClick={() => setDetail(u)} className="cursor-pointer hover:bg-slate-50">
              <Td className="whitespace-nowrap font-medium">{u.name}</Td>
              <Td className="text-slate-500">{u.email}</Td>
              <Td><Badge tone={ROLE_TONE[u.role]}>{ROLE[u.role]}</Badge></Td>
              <Td>{u.courseIds.length ? u.courseIds.map((c) => <Badge key={c} className="mr-1">{c}</Badge>) : <span className="text-xs text-slate-300">-</span>}</Td>
              <Td>
                <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-xs', u.active ? 'text-emerald-700' : 'text-slate-400')}>
                  <span className={cn('size-2 rounded-full', u.active ? 'bg-emerald-500' : 'bg-slate-300')} /> {u.active ? '활성' : '비활성'}
                </span>
              </Td>
              <Td className="whitespace-nowrap text-xs">
                {u.lastLoginAt ? (
                  <>
                    <div className="text-slate-600">{secondsAgo(u.lastLoginAt)}</div>
                    <div className="text-slate-400">{dateTime(u.lastLoginAt)}</div>
                  </>
                ) : (
                  <span className="text-slate-300">로그인 기록 없음</span>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>

      <UserDetail user={detail} onClose={() => setDetail(null)} />

      <Card title="역할별 권한 요약" className="mt-4" bodyClassName="p-0">
        <Table head={['기능', ...ROLES.map((r) => ROLE[r])]}>
          {MATRIX.map((row) => (
            <tr key={row.feature}>
              <Td className="whitespace-nowrap font-medium">{row.feature}</Td>
              {row.cells.map((c, i) => (
                <Td key={i} className={cn('text-xs', c ? 'text-slate-700' : 'text-slate-300')}>
                  {c ? <span className="flex items-start gap-1"><span className="mt-px text-emerald-600">✓</span>{c}</span> : '—'}
                </Td>
              ))}
            </tr>
          ))}
        </Table>
        <p className="px-4 py-3 text-xs text-slate-500">관리자도 강사 승인 권한을 자동으로 갖지 않습니다. 강사는 규칙·모델 설정을 바꿀 수 없습니다. 역할과 담당 과목은 서버에서 검사하며, 거부 동작은 "권한 검증 콘솔"에서 확인할 수 있습니다.</p>
        <details className="border-t border-slate-100 px-4 py-3 text-sm">
          <summary className="cursor-pointer select-none text-xs font-medium text-slate-500 hover:text-slate-700">서버가 허용하는 API·MCP 도구 상세</summary>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {perms.data?.map((p) => (
              <div key={p.role} className="rounded-lg border border-slate-200 p-3">
                <div className="font-semibold">{ROLE[p.role]}</div>
                <div className="mt-2 text-xs font-semibold text-slate-500">API</div>
                <ul className="font-mono text-[11px] text-slate-600">{p.apis.map((a) => <li key={a}>{a}</li>)}</ul>
                <div className="mt-2 text-xs font-semibold text-slate-500">MCP 도구</div>
                <ul className="font-mono text-[11px] text-slate-600">{p.mcpTools.map((a) => <li key={a}>{a}</li>)}</ul>
              </div>
            ))}
          </div>
        </details>
      </Card>
    </>
  )
}

/** 계정 상세: 기본 정보와 이 사용자가 남긴 최근 감사 기록. 감사 로그는 관리자 화면과 같은 쿼리를 쓴다 */
function UserDetail({ user, onClose }: { user: AdminUser | null; onClose: () => void }) {
  const audit = useQuery({ queryKey: ['admin', 'audit'], queryFn: adminApi.auditLogs, enabled: !!user })
  const mine = (audit.data ?? []).filter((a) => a.actorUserId === user?.id).slice(0, 10)
  return (
    <Modal open={!!user} onClose={onClose} title={user ? user.name : ''}>
      {user && (
        <div className="space-y-4 text-sm">
          <dl className="grid grid-cols-[90px_minmax(0,1fr)] gap-y-1.5 text-xs">
            <dt className="text-slate-500">이메일</dt><dd>{user.email}</dd>
            <dt className="text-slate-500">역할</dt><dd><Badge tone={ROLE_TONE[user.role]}>{ROLE[user.role]}</Badge></dd>
            <dt className="text-slate-500">{user.role === 'instructor' ? '담당 과목' : user.role === 'learner' ? '수강 과목' : '과목'}</dt><dd>{user.courseIds.length ? user.courseIds.join(', ') : '-'}</dd>
            <dt className="text-slate-500">상태</dt><dd>{user.active ? '활성' : '비활성'}</dd>
            <dt className="text-slate-500">마지막 로그인</dt><dd>{user.lastLoginAt ? `${dateTime(user.lastLoginAt)} (${secondsAgo(user.lastLoginAt)})` : '기록 없음'}</dd>
          </dl>
          <div>
            <div className="mb-1 text-xs font-semibold text-slate-500">최근 감사 기록 (이 사용자가 한 행위)</div>
            {audit.isLoading ? <Spinner /> : mine.length ? (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
                {mine.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
                    <span className={cn('font-mono', a.action.includes('denied') ? 'text-rose-600' : 'text-slate-700')}>{a.action}</span>
                    <span className="shrink-0 text-slate-400">{dateTime(a.createdAt)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-xs text-slate-400">감사 로그에 남은 행위가 없습니다.</p>}
            <p className="mt-1 text-[11px] text-slate-400">전체 기록은 감사 로그 화면에서 이름으로 검색하세요.</p>
          </div>
        </div>
      )}
    </Modal>
  )
}
