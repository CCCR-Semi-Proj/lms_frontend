import { QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { configureApiClient } from '@/api/client'
import type { Role } from '@/api/types'
import { AppShell } from '@/components/AppShell'
import { LoginPage } from '@/features/auth/LoginPage'
import { LearnPage } from '@/features/learner/LearnPage'
import { ProgressPage } from '@/features/learner/ProgressPage'
import { QuizPage } from '@/features/learner/QuizPage'
import { ExamPage } from '@/features/learner/ExamPage'
import { MyRequestsPage } from '@/features/learner/MyRequestsPage'
import { InboxPage } from '@/features/instructor/InboxPage'
import { HistoryPage } from '@/features/instructor/HistoryPage'
import { SystemPage } from '@/features/admin/SystemPage'
import { UsersPage } from '@/features/admin/UsersPage'
import { ContentsPage } from '@/features/admin/ContentsPage'
import { HarnessPage } from '@/features/admin/HarnessPage'
import { ModelsPage } from '@/features/admin/ModelsPage'
import { EvalsPage } from '@/features/admin/EvalsPage'
import { AuditPage } from '@/features/admin/AuditPage'
import { VisionPage } from '@/features/admin/VisionPage'
import { RbacConsole } from '@/features/dev/RbacConsole'
import { queryClient } from '@/lib/query'
import { NAV } from '@/routes/nav'
import { useAuth } from '@/stores/auth'

configureApiClient({
  getToken: () => useAuth.getState().token,
  onUnauthorized: () => useAuth.getState().logout(),
})

/** 화면 라우트 가드. 실제 권한 검사는 서버(목 핸들러)에서 다시 한다. */
function RequireRole({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const user = useAuth((s) => s.user)
  if (!user) return <Navigate to="/login" replace />
  if (roles && !roles.includes(user.role)) return <Navigate to={NAV[user.role].home} replace />
  return <>{children}</>
}

function Home() {
  const user = useAuth((s) => s.user)
  return <Navigate to={user ? NAV[user.role].home : '/login'} replace />
}

const learner = (el: ReactNode) => <RequireRole roles={['learner']}>{el}</RequireRole>
const instructor = (el: ReactNode) => <RequireRole roles={['instructor']}>{el}</RequireRole>
const admin = (el: ReactNode) => <RequireRole roles={['admin']}>{el}</RequireRole>

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: (
      <RequireRole>
        <AppShell />
      </RequireRole>
    ),
    children: [
      { index: true, element: <Home /> },
      { path: 'learn', element: learner(<LearnPage />) },
      { path: 'learn/:unitId', element: learner(<LearnPage />) },
      { path: 'progress', element: learner(<ProgressPage />) },
      { path: 'quiz', element: learner(<QuizPage />) },
      { path: 'exam', element: learner(<ExamPage />) },
      { path: 'my-requests', element: learner(<MyRequestsPage />) },
      { path: 'ops/inbox', element: instructor(<InboxPage />) },
      { path: 'ops/history', element: instructor(<HistoryPage />) },
      { path: 'ops/admin/system', element: admin(<SystemPage />) },
      { path: 'ops/admin/users', element: admin(<UsersPage />) },
      { path: 'ops/admin/contents', element: admin(<ContentsPage />) },
      { path: 'ops/admin/harness', element: admin(<HarnessPage />) },
      { path: 'ops/admin/models', element: admin(<ModelsPage />) },
      { path: 'ops/admin/evals', element: admin(<EvalsPage />) },
      { path: 'ops/admin/audit', element: admin(<AuditPage />) },
      { path: 'ops/admin/vision', element: admin(<VisionPage />) },
      { path: 'dev/rbac', element: <RbacConsole /> },
      { path: '*', element: <Home /> },
    ],
  },
])

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}
