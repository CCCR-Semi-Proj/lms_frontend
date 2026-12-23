import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowRight, BookOpen, CheckCircle2, GraduationCap, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { authApi } from '@/api/endpoints'
import type { Role } from '@/api/types'
import { Badge, Button, ErrorBox, Input } from '@/components/ui'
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
    <main className="flex min-h-full items-center bg-[#f4f7fb] px-5 py-6 sm:px-8">
      <div className="mx-auto w-full max-w-6xl">
        <div className="mb-5 flex items-center gap-2.5 text-slate-900">
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand-600 text-white"><GraduationCap className="size-6" /></span>
          <span className="text-lg font-bold tracking-tight">CloudPass <span className="font-medium text-slate-400">LMS</span></span>
        </div>

        <div className="grid overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_20px_70px_-30px_rgba(30,50,90,0.25)] lg:grid-cols-[1fr_1fr]">
          <section className="relative hidden overflow-hidden bg-[#edf3ff] px-7 py-8 sm:px-10 lg:flex lg:flex-col lg:justify-between">
            <div className="relative z-10">
              <span className="text-sm font-semibold text-brand-700">AWS 자격증 학습</span>
              <h1 className="mt-5 text-3xl font-bold leading-[1.35] tracking-tight text-slate-900 sm:text-4xl">오늘의 학습이<br /><span className="text-brand-600">합격의 자신감</span>으로</h1>
              <p className="mt-4 text-sm leading-7 text-slate-600 sm:text-base">개념 학습부터 문제 풀이까지,<br />CloudPass와 함께 차근차근 준비하세요.</p>
            </div>
            <div className="relative z-10 mt-8 hidden gap-3 sm:grid-cols-2 lg:grid">
              <div className="rounded-2xl border border-white/80 bg-white/80 p-4"><BookOpen className="size-5 text-brand-600" /><p className="mt-3 text-sm font-semibold text-slate-800">체계적인 학습</p><p className="mt-1 text-xs leading-5 text-slate-500">단원별로 차근차근</p></div>
              <div className="rounded-2xl border border-white/80 bg-white/80 p-4"><Sparkles className="size-5 text-brand-600" /><p className="mt-3 text-sm font-semibold text-slate-800">AI 학습 도우미</p><p className="mt-1 text-xs leading-5 text-slate-500">궁금한 내용을 바로 확인</p></div>
            </div>
            <div aria-hidden="true" className="absolute -right-24 -top-24 size-72 rounded-full border-[48px] border-white/30" />
            <div aria-hidden="true" className="absolute -bottom-28 left-10 size-64 rounded-full bg-brand-100/60 blur-3xl" />
          </section>

          <section className="flex items-center px-7 py-8 sm:px-10 lg:px-12">
            <div className="w-full">
              <div className="mb-6"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-600">Welcome back</p><h2 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">로그인</h2><p className="mt-2 text-sm text-slate-500">계정에 로그인하고 학습을 이어가세요.</p></div>
              <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); m.mutate({ email, password }) }}>
                <div>
                  <label htmlFor="login-email" className="mb-2 block text-sm font-semibold text-slate-700">이메일</label>
                  <Input id="login-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="이메일을 입력하세요" className="h-12 border-slate-200 px-4" required />
                </div>
                <div>
                  <label htmlFor="login-password" className="mb-2 block text-sm font-semibold text-slate-700">비밀번호</label>
                  <Input id="login-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="비밀번호를 입력하세요" className="h-12 border-slate-200 px-4" required />
                  {import.meta.env.VITE_API_MODE === 'mock' && <p className="mt-2 text-xs text-slate-400">목 모드에서는 비밀번호에 아무 값이나 입력하세요.</p>}
                </div>
                <ErrorBox error={m.error} />
                <Button className="h-12 w-full !rounded-xl !text-sm !font-semibold" loading={m.isPending}>로그인 <ArrowRight className="size-4" /></Button>
              </form>
              {accounts.data && accounts.data.length > 0 && (
                <details className="mt-6 border-t border-slate-100 pt-5">
                  <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-500"><CheckCircle2 className="size-3.5" /> 테스트 계정으로 시작하기</summary>
                  <div className="mt-3 max-h-40 space-y-2 overflow-y-auto">
                    {accounts.data.map((a) => (
                      <button key={a.email} type="button" disabled={m.isPending} onClick={() => m.mutate({ email: a.email, password: 'mock' })} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-left text-sm transition-colors hover:border-brand-500 hover:bg-brand-50 disabled:opacity-50">
                        <span className="flex flex-wrap items-center gap-2"><Badge tone={ROLE_TONE[a.role]}>{ROLE_LABEL[a.role]}</Badge><span className="font-medium text-slate-700">{a.name}</span><span className="text-xs text-slate-400">{a.email}</span></span>
                        <span className="text-xs text-slate-500">{a.description}</span>
                      </button>
                    ))}
                  </div>
                </details>
              )}
            </div>
          </section>
        </div>
        <p className="mt-4 text-center text-xs text-slate-400">© CloudPass LMS</p>
      </div>
    </main>
  )
}
