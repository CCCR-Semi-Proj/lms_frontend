import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, BookOpen, CheckCircle2, ChevronLeft, Circle, FlaskConical, Link2, PenLine, PlayCircle } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError } from '@/api/client'
import { learningApi } from '@/api/endpoints'
import type { SectionKind } from '@/api/types'
import { Badge, Button, Card, cn, ErrorBox, PageHeader, ProgressBar, Prose, Spinner } from '@/components/ui'
import { IS_MOCK } from '@/lib/env'
import { useAuth } from '@/stores/auth'
import { TutorPanel } from './TutorPanel'
import { useCourseId } from './useCourseId'

/** 섹션 종류는 제목 앞 아이콘으로 구분한다. 글자는 툴팁으로만 둔다 */
const KIND: Record<SectionKind, { label: string; icon: typeof BookOpen; className: string }> = {
  lesson: { label: '본문', icon: BookOpen, className: 'text-brand-600' },
  lab: { label: '실습 가이드', icon: FlaskConical, className: 'text-emerald-600' },
  reference: { label: '참고 문서', icon: Link2, className: 'text-slate-500' },
}

/** 데모용 질문(학습 범위 밖 질문)은 목 모드에서만 추천한다 */
const tutorSuggestions = (unitTitle: string) => [
  `${unitTitle}의 핵심을 요약해 줘`,
  '보안그룹을 다 열면 어떻게 되나요?',
  'RDS Multi-AZ는 읽기 성능을 올려 주나요?',
  ...(IS_MOCK ? ['오늘 서울 날씨 알려줘'] : []),
]

export function LearnPage() {
  const { unitId } = useParams()
  return unitId ? <UnitView key={unitId} unitId={unitId} /> : <UnitList />
}

function UnitList() {
  const courseId = useCourseId()
  const user = useAuth((s) => s.user)!
  const units = useQuery({ queryKey: ['units', courseId], queryFn: () => learningApi.units(courseId), enabled: !!courseId })
  // 약점 단원 표시용. 실패해도 목록은 그대로 보여 준다
  const progress = useQuery({ queryKey: ['progress', courseId], queryFn: () => learningApi.progress(user.id, courseId), enabled: !!courseId })
  if (units.isLoading) return <Spinner />
  if (units.error) return <ErrorBox error={units.error} />
  const list = units.data ?? []
  const weak = new Set(progress.data?.weakUnitIds ?? [])
  const done = list.filter((u) => u.completed).length
  const next = list.find((u) => !u.completed)
  return (
    <>
      <PageHeader
        title="내 학습"
        desc={`단원 ${list.length}개 중 ${done}개 완료`}
        info="단원의 모든 섹션을 완료하면 그 단원에서 AI 문제가 출제됩니다. 완료한 단원은 카드에서 바로 문제를 풀 수 있습니다."
        actions={next && <Link to={`/learn/${next.id}`}><Button><PlayCircle className="size-4" /> 이어서 학습하기 · {next.sortOrder}단원</Button></Link>}
      />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map((u) => {
          const rate = u.sectionCount ? u.completedSectionIds.length / u.sectionCount : 0
          const state = u.completed ? STATUS.done : rate > 0 ? STATUS.doing : STATUS.todo
          return (
            <div key={u.id} className="group flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm hover:border-brand-500">
              <Link to={`/learn/${u.id}`} className="flex-1 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-400">{u.sortOrder}단원</span>
                  <span className="flex items-center gap-2">
                    {weak.has(u.id) && (
                      <span title="약점 단원: 단원 문제 정답률이 낮습니다" className="flex items-center gap-1 text-xs font-medium text-rose-600">
                        <AlertTriangle className="size-3.5" /> 약점
                      </span>
                    )}
                    <span className={cn('flex items-center gap-1 text-xs font-medium', state.text)}>
                      <state.icon className="size-3.5" /> {state.label}
                    </span>
                  </span>
                </div>
                <div className="mt-1 font-semibold group-hover:text-brand-700">{u.title}</div>
                <div className="mt-1 line-clamp-2 text-xs text-slate-500">{u.summary}</div>
                <div className="mt-3 flex items-center gap-2">
                  <ProgressBar value={rate} tone={u.completed ? 'green' : 'brand'} />
                  <span className="w-12 shrink-0 text-right text-xs text-slate-500">
                    {u.completedSectionIds.length}/{u.sectionCount}
                  </span>
                </div>
              </Link>
              {u.completed && (
                <Link to={`/quiz?unitId=${u.id}`} className="flex items-center justify-center gap-1.5 border-t border-slate-100 px-4 py-2 text-xs font-medium text-brand-700 hover:bg-brand-50">
                  <PenLine className="size-3.5" /> 단원 문제 풀기
                </Link>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}

const STATUS = {
  done: { label: '완료', icon: CheckCircle2, text: 'text-emerald-600' },
  doing: { label: '학습 중', icon: PlayCircle, text: 'text-brand-600' },
  todo: { label: '시작 전', icon: Circle, text: 'text-slate-400' },
} as const

function UnitView({ unitId }: { unitId: string }) {
  const courseId = useCourseId()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const unit = useQuery({ queryKey: ['unit', unitId], queryFn: () => learningApi.unit(unitId) })
  const [active, setActive] = useState(0)

  const complete = useMutation({
    mutationFn: (sectionId: string) => learningApi.completeSection(unitId, sectionId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['unit', unitId] })
      qc.invalidateQueries({ queryKey: ['units'] })
      qc.invalidateQueries({ queryKey: ['progress'] })
    },
  })

  if (unit.isLoading) return <Spinner />
  if (unit.error) return <div className="space-y-4"><Link to="/learn" className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"><ChevronLeft className="size-3.5" /> 단원 목록</Link>{unit.error instanceof ApiError && unit.error.status === 404 ? <Card>단원을 찾을 수 없거나 더 이상 학습할 수 없습니다.</Card> : <ErrorBox error={unit.error} />}</div>
  const u = unit.data!
  const sec = u.sections[active]
  if (!sec) return <div className="space-y-4"><Link to="/learn" className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"><ChevronLeft className="size-3.5" /> 단원 목록</Link><Card title={u.title}>아직 등록된 학습 내용이 없습니다.</Card></div>
  const isDone = u.completedSectionIds.includes(sec.id)

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
      {/* 왼쪽: 섹션 목록(위) + 섹션 내용(아래). 오른쪽: 튜터(lg부터 항상 옆) */}
      <div className="min-w-0 space-y-4">
      {/* 단원 정보와 섹션 목록을 위에, 섹션 내용을 아래에 둔다 */}
      <div className="space-y-3">
        <Link to="/learn" className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700">
          <ChevronLeft className="size-3.5" /> 단원 목록
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-xs text-slate-400">{u.sortOrder}단원</div>
            <div className="text-lg font-semibold">{u.title}</div>
          </div>
          <div className="flex w-48 items-center gap-2 text-xs text-slate-500">
            <ProgressBar value={u.completedSectionIds.length / u.sectionCount} tone={u.completed ? 'green' : 'brand'} />
            <span className="shrink-0">{u.completedSectionIds.length}/{u.sectionCount}</span>
          </div>
        </div>
        <nav className="flex flex-wrap gap-2" aria-label="섹션 목록">
          {u.sections.map((s, i) => (
            <button
              key={s.id}
              onClick={() => setActive(i)}
              aria-current={i === active ? 'step' : undefined}
              className={cn('flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-left text-sm', i === active ? 'border-brand-500 bg-white font-medium text-slate-900 shadow-sm ring-1 ring-brand-100' : 'border-slate-200 bg-white/60 text-slate-600 hover:border-slate-300 hover:bg-white')}
            >
              {u.completedSectionIds.includes(s.id) ? <CheckCircle2 className="size-4 shrink-0 text-emerald-500" /> : <Circle className="size-4 shrink-0 text-slate-300" />}
              <span className="text-xs text-slate-400">{i + 1}</span>
              <span>{s.title}</span>
              {s.kind !== 'lesson' && (() => { const K = KIND[s.kind]; return <K.icon aria-label={K.label} className={cn('size-3.5 shrink-0', K.className)} /> })()}
            </button>
          ))}
        </nav>
        {u.completed && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            단원 완료! 이제 이 단원에서 AI 문제가 출제됩니다.
            <Button size="sm" variant="success" onClick={() => navigate(`/quiz?unitId=${u.id}`)}>
              <PenLine className="size-3.5" /> 단원 문제 풀기
            </Button>
          </div>
        )}
      </div>

      {/* 본문 */}
      <Card
        title={
          <span className="flex items-center gap-2">
            {(() => { const K = KIND[sec.kind]; return <span title={K.label} aria-label={K.label}><K.icon className={cn('size-4', K.className)} /></span> })()}
            {sec.title}
          </span>
        }
      >
        <Prose text={sec.body} />
        <div className="mt-6 flex items-center justify-end border-t border-slate-100 pt-4">
          <div className="flex gap-2">
            {active > 0 && (
              <Button variant="secondary" onClick={() => setActive(active - 1)}>
                이전
              </Button>
            )}
            {isDone ? (
              active < u.sections.length - 1 ? (
                <Button onClick={() => setActive(active + 1)}>다음 섹션</Button>
              ) : (
                <Badge tone="green" className="px-3 py-2">완료한 섹션</Badge>
              )
            ) : (
              <Button
                loading={complete.isPending}
                onClick={() =>
                  complete.mutate(sec.id, {
                    onSuccess: () => active < u.sections.length - 1 && setActive(active + 1),
                  })
                }
              >
                <CheckCircle2 className="size-4" /> 섹션 완료
              </Button>
            )}
          </div>
        </div>
        <ErrorBox error={complete.error} className="mt-2" />
      </Card>
      </div>

      {/* 튜터 */}
      <TutorPanel
        key={unitId}
        courseId={courseId}
        mode="study"
        unitId={unitId}
        className="h-[calc(100vh-8rem)] lg:sticky lg:top-0"
        suggestions={tutorSuggestions(u.title)}
      />
    </div>
  )
}
