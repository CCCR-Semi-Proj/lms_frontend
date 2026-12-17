import { useMutation, useQuery } from '@tanstack/react-query'
import { GraduationCap } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { authApi } from '@/api/endpoints'
import type { Role } from '@/api/types'
import { Badge, Button, ErrorBox, Input, Label } from '@/components/ui'
import { NAV } from '@/routes/nav'
import { useAuth } from '@/stores/auth'
import { useCourse } from '@/stores/course'

const ROLE_LABEL: Record<Role, string> = { learner: '수강생', instructor: '강사', admin: '관리자' }
const ROLE_TONE = { learner: 'blue', instructor: 'violet', admin: 'gray' } as const

export function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const login = useAuth((s) => s.login)
  const setCourseId = useCourse((s) => s.setCourseId)
  const navigate = useNavigate()

  const accounts = useQuery({ queryKey: ['test-accounts'], queryFn: authApi.testAccounts })
  const m = useMutation({
    mutationFn: authApi.login,
    onSuccess: ({ token, user }) => {
      login(token, user)
      if (user.courseIds[0]) setCourseId(user.courseIds[0])
      navigate(NAV[user.role].home, { replace: true })
    },
  })

  return (
    <div className="grid min-h-full place-items-center bg-gradient-to-br from-brand-50 to-slate-100 p-6">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-xl md:grid-cols-2">
        <div className="bg-brand-700 p-8 text-white">
          <div className="flex items-center gap-2">
            <GraduationCap className="size-7" />
            <span className="text-lg font-bold">CloudPass LMS</span>
          </div>
          <p className="mt-6 text-2xl font-bold leading-snug">AWS 자격시험 대비<br />AI 학습 서비스</p>
          <p className="mt-3 text-sm text-brand-100">로그인한 계정의 역할에 따라 첫 화면과 메뉴가 달라집니다. 수강생은 학습자 모드, 강사·관리자는 운영자 모드로 들어갑니다.</p>
        </div>

        <div className="p-8">
          <h2 className="text-lg font-bold">로그인</h2>
          <form
            className="mt-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              m.mutate({ email, password })
            }}
          >
            <div>
              <Label>이메일</Label>
              <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="learner1@lms.test" />
            </div>
            <div>
              <Label hint="(목 모드: 아무 값이나 입력)">비밀번호</Label>
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <ErrorBox error={m.error} />
            <Button className="w-full" loading={m.isPending}>
              로그인
            </Button>
          </form>

          <div className="mt-6">
            <div className="mb-2 text-xs font-semibold text-slate-500">테스트 계정 (클릭하면 바로 로그인)</div>
            <div className="space-y-1.5">
              {accounts.data?.map((a) => (
                <button
                  key={a.email}
                  onClick={() => m.mutate({ email: a.email, password: 'mock' })}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:border-brand-500 hover:bg-brand-50"
                >
                  <span className="flex items-center gap-2">
                    <Badge tone={ROLE_TONE[a.role]}>{ROLE_LABEL[a.role]}</Badge>
                    <span className="font-medium">{a.name}</span>
                    <span className="text-xs text-slate-400">{a.email}</span>
                  </span>
                  <span className="text-xs text-slate-500">{a.description}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
