import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Circle, Lightbulb, PlayCircle } from 'lucide-react'
import { Link } from 'react-router'
import { learningApi } from '@/api/endpoints'
import { Card, ErrorBox, InfoTip, PageHeader, ProgressBar, Spinner, Stat, Table, Td } from '@/components/ui'
import { pct } from '@/lib/format'
import { useAuth } from '@/stores/auth'
import { useCourseId } from './useCourseId'

/**
 * 진도 보기: 학습 코치(조별 기능) → 요약 지표 → 단원별 표 순서.
 * 막대 차트와 약점 단원 카드는 단원별 표와 같은 정보를 반복해서 뺐다. 약점은 표의 상태 열과 코치 제안에 남는다.
 */
export function ProgressPage() {
  const user = useAuth((s) => s.user)!
  const courseId = useCourseId()
  const q = useQuery({ queryKey: ['progress', courseId], queryFn: () => learningApi.progress(user.id, courseId), enabled: !!courseId })
  if (q.isLoading) return <Spinner />
  if (q.error) return <ErrorBox error={q.error} />
  const p = q.data!
  const weak = new Set(p.weakUnitIds)

  return (
    <>
      <PageHeader title="진도 보기" desc="단원별 진도율과 문제 정답률" info="정답률은 객관식과 서술형 최종 점수로 계산합니다. 이의신청으로 정정된 점수는 최종 점수로 반영됩니다. 정답률 70% 미만인 단원은 약점으로 표시합니다." />

      <Card title={<span className="flex items-center gap-1.5"><Lightbulb className="size-4 text-amber-500" /> 학습 코치 제안</span>}>
        {p.coach.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {p.coach.map((c) => (
              <div key={c.id} className="flex flex-col rounded-lg bg-amber-50/60 p-3">
                <div className="text-sm font-medium">{c.title}</div>
                <div className="mt-0.5 flex-1 text-xs text-slate-600">{c.detail}</div>
                {c.unitId && (
                  <Link to={`/learn/${c.unitId}`} className="mt-2 inline-block text-xs font-medium text-brand-700">
                    단원으로 이동 →
                  </Link>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">지금은 제안이 없습니다. 단원을 학습하고 문제를 풀면 제안이 생깁니다.</p>
        )}
      </Card>

      <div className="mt-4 grid gap-3 md:grid-cols-4">
        <Stat label="전체 진도율" value={pct(p.overallProgress)} sub="완료 섹션 / 전체 섹션" />
        <Stat label="완료 단원" value={`${p.completedUnits} / ${p.totalUnits}`} />
        <Stat label="단원 문제 정답률" value={pct(p.quizAccuracy)} sub={weak.size ? `약점 단원 ${weak.size}개` : '약점 단원 없음'} tone={weak.size ? 'red' : undefined} />
        <Stat label="연속 학습" value={`${p.studyStreakDays}일`} />
      </div>

      <Card title="단원별 진도와 정답률" className="mt-4" bodyClassName="p-0">
        <Table head={['단원', '진도', '정답률', '상태']}>
          {p.units.map((u) => {
            const isWeak = weak.has(u.unitId)
            const S = u.completed ? { icon: CheckCircle2, label: '완료', cls: 'text-emerald-600' } : u.progressRate > 0 ? { icon: PlayCircle, label: '학습 중', cls: 'text-brand-600' } : { icon: Circle, label: '시작 전', cls: 'text-slate-400' }
            return (
              <tr key={u.unitId}>
                <Td>
                  <Link to={`/learn/${u.unitId}`} className="hover:text-brand-700">
                    {u.sortOrder}. {u.title}
                  </Link>
                </Td>
                <Td className="w-48">
                  <div className="flex items-center gap-2">
                    <ProgressBar value={u.progressRate} tone={u.completed ? 'green' : 'brand'} />
                    <span className="w-10 text-right text-xs">{pct(u.progressRate)}</span>
                  </div>
                </Td>
                <Td className="whitespace-nowrap">
                  <span className={isWeak ? 'font-semibold text-rose-600' : ''}>{u.quizAttempts ? pct(u.quizAccuracy) : '-'}</span>
                  {u.quizAttempts > 0 && <span className="ml-1 text-[11px] text-slate-400">({u.quizAttempts}회)</span>}
                </Td>
                <Td className="whitespace-nowrap">
                  <span className="flex items-center gap-3 text-xs font-medium">
                    <span className={`flex items-center gap-1 ${S.cls}`}><S.icon className="size-3.5" /> {S.label}</span>
                    {isWeak && <span className="flex items-center gap-1 text-rose-600"><AlertTriangle className="size-3.5" /> 약점</span>}
                  </span>
                </Td>
              </tr>
            )
          })}
        </Table>
        <p className="flex items-center gap-1 px-4 py-3 text-xs text-slate-400">
          정답률 옆 숫자는 푼 회차 수입니다. <InfoTip label="정답률 계산 방식">정답률은 그 단원에서 푼 모든 회차의 객관식 정답과 서술형 최종 점수를 합쳐 계산합니다.</InfoTip>
        </p>
      </Card>
    </>
  )
}
