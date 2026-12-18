import type { Role } from '@/api/types'
import {
  BookOpen, BarChart3, PenLine, MonitorCheck, Inbox, History, Users, FolderUp, ShieldCheck,
  Cpu, ScrollText, LineChart, Server, Video, FileQuestion, type LucideIcon,
} from 'lucide-react'

export interface NavItem { to: string; label: string; icon: LucideIcon }

export const NAV: Record<Role, { mode: string; home: string; items: NavItem[] }> = {
  learner: {
    mode: '학습자 모드',
    home: '/learn',
    items: [
      { to: '/learn', label: '내 학습', icon: BookOpen },
      { to: '/progress', label: '진도 보기', icon: BarChart3 },
      { to: '/quiz', label: '단원 문제 풀기', icon: PenLine },
      { to: '/exam', label: '모의시험', icon: MonitorCheck },
      { to: '/my-requests', label: '이의신청·신고 내역', icon: FileQuestion },
    ],
  },
  instructor: {
    mode: '운영자 모드 · 강사',
    home: '/ops/inbox',
    items: [
      { to: '/ops/inbox', label: 'HITL 승인함', icon: Inbox },
      { to: '/ops/history', label: '처리 이력', icon: History },
    ],
  },
  admin: {
    mode: '운영자 모드 · 관리자',
    home: '/ops/admin/system',
    items: [
      { to: '/ops/admin/system', label: '시스템 상태', icon: Server },
      { to: '/ops/admin/users', label: '사용자·권한', icon: Users },
      { to: '/ops/admin/contents', label: '콘텐츠 관리', icon: FolderUp },
      { to: '/ops/admin/harness', label: '하네스 규칙', icon: ShieldCheck },
      { to: '/ops/admin/models', label: '모델·비용', icon: Cpu },
      { to: '/ops/admin/evals', label: '모델 비교·트레이스', icon: LineChart },
      { to: '/ops/admin/audit', label: '감사 로그', icon: ScrollText },
      { to: '/ops/admin/vision', label: '비전 관제', icon: Video },
    ],
  },
}
