import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { adminApi } from '@/api/endpoints'
import type { CreateUserRequest, Role } from '@/api/types'
import { Badge, Button, Card, ErrorBox, Input, Modal, PageHeader, Select, Spinner, Table, Td } from '@/components/ui'
import { dateTime } from '@/lib/format'

const ROLE: Record<Role, string> = { learner: '수강생', instructor: '강사', admin: '관리자' }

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
  const upd = useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) => adminApi.updateUser(id, { role }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  })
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
      <Card title="계정" bodyClassName="p-0" actions={<Button onClick={() => { setCreatedName(''); setOpen(true) }}>계정 생성</Button>}>
        <Table head={['이름', '이메일', '역할', '과목', '상태', '마지막 로그인']}>
          {users.data?.map((u) => (
            <tr key={u.id}>
              <Td className="font-medium">{u.name}</Td>
              <Td className="text-slate-500">{u.email}</Td>
              <Td>
                <Select className="w-28 py-1" value={u.role} onChange={(e) => upd.mutate({ id: u.id, role: e.target.value as Role })}>
                  {Object.entries(ROLE).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </Select>
              </Td>
              <Td>{u.courseIds.map((c) => <Badge key={c} className="mr-1">{c}</Badge>)}</Td>
              <Td>{u.active ? <Badge tone="green">활성</Badge> : <Badge>비활성</Badge>}</Td>
              <Td className="text-xs text-slate-500">{dateTime(u.lastLoginAt)}</Td>
            </tr>
          ))}
        </Table>
        <ErrorBox error={upd.error} className="m-3" />
      </Card>
      <Card title="역할별 API·MCP 도구 권한" className="mt-4">
        <div className="grid gap-3 md:grid-cols-3">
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
        <p className="mt-3 text-xs text-slate-500">관리자도 강사 승인 권한을 자동으로 갖지 않습니다. 강사는 규칙·모델 설정을 바꿀 수 없습니다. "권한 검증 콘솔"에서 거부 동작을 확인할 수 있습니다.</p>
      </Card>
    </>
  )
}
