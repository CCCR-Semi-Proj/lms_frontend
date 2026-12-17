import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '@/api/endpoints'
import type { Role } from '@/api/types'
import { Badge, Card, ErrorBox, PageHeader, Select, Spinner, Table, Td } from '@/components/ui'
import { dateTime } from '@/lib/format'

const ROLE: Record<Role, string> = { learner: '수강생', instructor: '강사', admin: '관리자' }

export function UsersPage() {
  const qc = useQueryClient()
  const users = useQuery({ queryKey: ['admin', 'users'], queryFn: adminApi.users })
  const perms = useQuery({ queryKey: ['admin', 'perms'], queryFn: adminApi.permissions })
  const upd = useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) => adminApi.updateUser(id, { role }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  })
  if (users.isLoading) return <Spinner />
  return (
    <>
      <PageHeader title="사용자·권한" desc="역할과 담당 과목은 서버에서 검사합니다. 변경 내역은 감사 로그에 남습니다." />
      <Card title="계정" bodyClassName="p-0">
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
