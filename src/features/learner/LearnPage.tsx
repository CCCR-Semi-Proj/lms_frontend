import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookMarked, CheckCircle2, ChevronLeft, Circle, FlaskConical, PenLine } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError } from '@/api/client'
import { learningApi } from '@/api/endpoints'
import type { SectionKind } from '@/api/types'
import { Badge, Button, Card, cn, ErrorBox, PageHeader, ProgressBar, Prose, Spinner } from '@/components/ui'
import { TutorPanel } from './TutorPanel'
import { useCourseId } from './useCourseId'

const KIND: Record<SectionKind, { label: string; tone: 'blue' | 'green' | 'gray' }> = {
  lesson: { label: '본문', tone: 'blue' },
  lab: { label: '실습 가이드', tone: 'green' },
  reference: { label: '참고 문서', tone: 'gray' },
}

export function LearnPage() {
  const { unitId } = useParams()
  return unitId ? <UnitView key={unitId} unitId={unitId} /> : <UnitList />
}

function UnitList() {
  const courseId = useCourseId()
  const units = useQuery({ queryKey: ['units', courseId], queryFn: () => learningApi.units(courseId), enabled: !!courseId })
  if (units.isLoading) return <Spinner />
  if (units.error) return <ErrorBox error={units.error} />
  const list = units.data ?? []
  const done = list.filter((u) => u.completed).length
  const next = list.find((u) => !u.completed)
  return (
    <>
      <PageHeader
        title="내 학습"
        desc={`단원 ${list.length}개 중 ${done}개 완료. 단원의 모든 섹션을 완료하면 그 단원에서 AI 문제가 출제됩니다.`}
        actions={next && <Link to={`/learn/${next.id}`}><Button>이어서 학습하기 · {next.sortOrder}단원</Button></Link>}
      />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map((u) => {
          const rate = u.sectionCount ? u.completedSectionIds.length / u.sectionCount : 0
          return (
            <Link key={u.id} to={`/learn/${u.id}`} className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-500">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">{u.sortOrder}단원</span>
                {u.completed ? <Badge tone="green">완료</Badge> : rate > 0 ? <Badge tone="blue">학습 중</Badge> : <Badge>시작 전</Badge>}
              </div>
              <div className="mt-1 font-semibold group-hover:text-brand-700">{u.title}</div>
              <div className="mt-1 text-xs text-slate-500">{u.summary}</div>
              <div className="mt-3 flex items-center gap-2">
                <ProgressBar value={rate} tone={u.completed ? 'green' : 'brand'} />
                <span className="w-16 shrink-0 text-right text-xs text-slate-500">
                  {u.completedSectionIds.length}/{u.sectionCount} 섹션
                </span>
              </div>
            </Link>
          )
        })}
      </div>
    </>
  )
}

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
    <div className="grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)_380px]">
      {/* 섹션 목차 */}
      <div className="space-y-3">
        <Link to="/learn" className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700">
          <ChevronLeft className="size-3.5" /> 단원 목록
        </Link>
        <div>
          <div className="text-xs text-slate-400">{u.sortOrder}단원</div>
          <div className="font-semibold">{u.title}</div>
        </div>
        <ProgressBar value={u.completedSectionIds.length / u.sectionCount} tone={u.completed ? 'green' : 'brand'} />
        <nav className="space-y-1">
          {u.sections.map((s, i) => (
            <button
              key={s.id}
              onClick={() => setActive(i)}
              className={cn('flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left text-sm', i === active ? 'bg-white font-medium shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:bg-white')}
            >
              {u.completedSectionIds.includes(s.id) ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" /> : <Circle className="mt-0.5 size-4 shrink-0 text-slate-300" />}
              <span>{s.title}</span>
            </button>
          ))}
        </nav>
        {u.completed && (
          <div className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
            단원 완료! 이제 이 단원에서 AI 문제가 출제됩니다.
            <Button size="sm" variant="success" className="mt-2 w-full" onClick={() => navigate(`/quiz?unitId=${u.id}`)}>
              <PenLine className="size-3.5" /> 단원 문제 풀기
            </Button>
          </div>
        )}
      </div>

      {/* 본문 */}
      <Card
        title={
          <span className="flex items-center gap-2">
            {sec.kind === 'lab' ? <FlaskConical className="size-4" /> : <BookMarked className="size-4" />}
            {sec.title}
            <Badge tone={KIND[sec.kind].tone}>{KIND[sec.kind].label}</Badge>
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

      {/* 튜터 */}
      <TutorPanel
        key={unitId}
        courseId={courseId}
        mode="study"
        unitId={unitId}
        className="h-[calc(100vh-8rem)] xl:sticky xl:top-0"
        suggestions={[`${u.title}의 핵심을 요약해 줘`, '보안그룹을 다 열면 어떻게 되나요?', 'RDS Multi-AZ는 읽기 성능을 올려 주나요?', '오늘 서울 날씨 알려줘']}
      />
    </div>
  )
}
