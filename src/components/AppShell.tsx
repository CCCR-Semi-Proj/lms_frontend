import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, FlaskConical, GraduationCap, LogOut, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { examApi, learningApi } from '@/api/endpoints'
import { request } from '@/api/client'
import { NAV } from '@/routes/nav'
import { useAuth } from '@/stores/auth'
import { useCourse } from '@/stores/course'
import { IS_MOCK } from '@/lib/env'
import { useUnseenResultCount } from '@/features/learner/requestSeen'
import { usePendingHitlCount } from '@/features/instructor/hitlPending'
import { cn, Select } from './ui'


export function AppShell() {
  const user = useAuth((s) => s.user)!
  const logout = useAuth((s) => s.logout)
  const nav = NAV[user.role]
  const navigate = useNavigate()
  const qc = useQueryClient()
  const location = useLocation()
  const currentExam = useQuery({ queryKey: ['exam-current'], queryFn: examApi.current, enabled: user.role === 'learner', refetchOnMount: 'always', refetchOnWindowFocus: true })
  const examLocked = user.role === 'learner' && !!currentExam.data
  const unseen = useUnseenResultCount(user.id, user.role === 'learner' && !examLocked)
  const pendingHitl = usePendingHitlCount(user.role === 'instructor')
  // 메뉴 옆 숫자 배지: 학습자는 새 결과, 강사는 대기 중인 승인 요청
  const navBadge: Record<string, number> = { '/my-requests': unseen, '/ops/inbox': pendingHitl }

  const resetMock = async () => {
    if (!confirm('목 데이터를 초기 상태로 되돌릴까요? (모든 탭에 적용)')) return
    await request('/__mock/reset', { method: 'POST' })
    qc.clear()
    logout()
    navigate('/login')
  }

  if (user.role === 'learner' && currentExam.isPending) return <div className="p-6">시험 상태를 확인하고 있습니다.</div>
  if (user.role === 'learner' && currentExam.isError && !currentExam.data) return <div className="p-6">시험 상태를 확인하지 못했습니다. <button onClick={() => currentExam.refetch()}>다시 시도</button></div>
  if (examLocked && location.pathname !== '/exam') return <Navigate to="/exam" replace />

  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="flex items-center gap-2 px-5 py-4">
          <div className="grid size-8 place-items-center rounded-lg bg-brand-600 text-white">
            <GraduationCap className="size-5" />
          </div>
          <div>
            <div className="text-sm font-bold leading-tight">CloudPass LMS</div>
            <div className="text-[11px] text-slate-400">AI 학습 서비스 프로토타입</div>
          </div>
        </div>
        <div className={cn('mx-3 mb-2 rounded-md px-3 py-1.5 text-xs font-semibold', user.role === 'learner' ? 'bg-brand-50 text-brand-700' : 'bg-slate-800 text-white')}>
          {nav.mode}
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
          {nav.items.map((it) => examLocked && it.to !== '/exam' ? (
            <div key={it.to} aria-disabled="true" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-400">
              <it.icon className="size-4" />{it.label}
            </div>
          ) : (
            <NavLink
              key={it.to}
              to={it.to}
              className={({ isActive }) =>
                cn('flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm', isActive ? 'bg-slate-100 font-semibold text-slate-900' : 'text-slate-600 hover:bg-slate-50')
              }
            >
              <it.icon className="size-4" />
              <span className="flex-1">{it.label}</span>
              {(navBadge[it.to] ?? 0) > 0 && (
                <span aria-label={`${it.to === '/ops/inbox' ? '대기' : '새 결과'} ${navBadge[it.to]}건`} className="grid min-w-5 place-items-center rounded-full bg-rose-500 px-1.5 text-[11px] font-semibold text-white">{navBadge[it.to]}</span>
              )}
            </NavLink>
          ))}
        </nav>
        {!examLocked && <div className="space-y-1 border-t border-slate-100 p-3">
          {(IS_MOCK || user.role === 'admin') && <NavLink to="/dev/rbac" className={({ isActive }) => cn('flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs', isActive ? 'bg-amber-50 text-amber-800' : 'text-slate-500 hover:bg-slate-50')}>
            <FlaskConical className="size-3.5" /> 권한 검증 콘솔
          </NavLink>}
          {IS_MOCK && (
            <button onClick={resetMock} className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-50">
              <RotateCcw className="size-3.5" /> 목 데이터 초기화
            </button>
          )}
        </div>}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6">
          <div className="flex items-center gap-3">{user.role === 'learner' && !examLocked && <CoursePicker />}</div>
          <div className="flex items-center gap-3 text-sm">
            {IS_MOCK && <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">MOCK API</span>}
            <UserMenu
              name={user.name}
              email={user.email}
              canLogout={!examLocked}
              onLogout={() => {
                qc.clear()
                logout()
                navigate('/login')
              }}
            />
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-7xl p-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}

function CoursePicker() {
  const { data } = useQuery({ queryKey: ['courses'], queryFn: learningApi.courses })
  const courseId = useCourse((s) => s.courseId)
  const setCourseId = useCourse((s) => s.setCourseId)
  if (!data) return null
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="shrink-0 whitespace-nowrap text-slate-500">과목</span>
      <Select className="w-auto py-1.5" value={courseId ?? ''} onChange={(e) => setCourseId(e.target.value)}>
        {data.map((c) => (
          <option key={c.id} value={c.id}>
            {c.title}
          </option>
        ))}
      </Select>
    </div>
  )
}

/** 이름만 상시 보여 주고, 이메일과 로그아웃은 이름을 누르면 여는 메뉴에 둔다. 시험 중에는 로그아웃을 숨긴다 */
function UserMenu({ name, email, canLogout, onLogout }: { name: string; email: string; canLogout: boolean; onLogout: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-slate-100">
        <span className="grid size-7 place-items-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">{name.slice(0, 1)}</span>
        <span className="font-semibold">{name}</span>
        <ChevronDown className="size-3.5 text-slate-400" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-1 w-56 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          <div className="border-b border-slate-100 px-3 py-2">
            <div className="text-sm font-semibold">{name}</div>
            <div className="truncate text-xs text-slate-500">{email}</div>
          </div>
          {canLogout && (
            <button role="menuitem" onClick={onLogout} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">
              <LogOut className="size-4" /> 로그아웃
            </button>
          )}
        </div>
      )}
    </div>
  )
}
