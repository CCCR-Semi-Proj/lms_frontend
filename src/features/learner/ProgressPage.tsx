import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Lightbulb } from 'lucide-react'
import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { learningApi } from '@/api/endpoints'
import { Badge, Card, ErrorBox, PageHeader, ProgressBar, Spinner, Stat, Table, Td } from '@/components/ui'
import { pct } from '@/lib/format'
import { useAuth } from '@/stores/auth'
import { useCourseId } from './useCourseId'

export function ProgressPage() {
  const user = useAuth((s) => s.user)!
  const courseId = useCourseId()
  const q = useQuery({ queryKey: ['progress', courseId], queryFn: () => learningApi.progress(user.id, courseId), enabled: !!courseId })
  if (q.isLoading) return <Spinner />
  if (q.error) return <ErrorBox error={q.error} />
  const p = q.data!
  const chart = p.units.map((u) => ({ name: `${u.sortOrder}단원`, 진도율: Math.round(u.progressRate * 100), 정답률: u.quizAccuracy === null ? 0 : Math.round(u.quizAccuracy * 100) }))

  return (
    <>
      <PageHeader title="진도 보기" desc="단원별 진도율과 서술형 정답률. 이의신청으로 정정된 점수는 최종 점수로 반영됩니다." />
      <div className="grid gap-3 md:grid-cols-4">
        <Stat label="전체 진도율" value={pct(p.overallProgress)} sub="완료 섹션 / 전체 섹션" />
        <Stat label="완료 단원" value={`${p.completedUnits} / ${p.totalUnits}`} />
        <Stat label="단원 문제 정답률" value={pct(p.quizAccuracy)} sub="객관식 + 서술형 최종 점수" />
        <Stat label="연속 학습" value={`${p.studyStreakDays}일`} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card title="단원별 진도와 정답률">
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={chart} barGap={2}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis unit="%" domain={[0, 100]} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={40} />
                <Tooltip formatter={(v) => `${v}%`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="진도율" fill="#3b6cf6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="정답률" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <Table head={['단원', '진도', '정답률', '응시', '상태']}>
            {p.units.map((u) => (
              <tr key={u.unitId}>
                <Td>
                  <Link to={`/learn/${u.unitId}`} className="hover:text-brand-700">
                    {u.sortOrder}. {u.title}
                  </Link>
                </Td>
                <Td className="w-40">
                  <div className="flex items-center gap-2">
                    <ProgressBar value={u.progressRate} tone={u.completed ? 'green' : 'brand'} />
                    <span className="w-10 text-right text-xs">{pct(u.progressRate)}</span>
                  </div>
                </Td>
                <Td>{pct(u.quizAccuracy)}</Td>
                <Td>{u.quizAttempts}회</Td>
                <Td>
                  {p.weakUnitIds.includes(u.unitId) ? <Badge tone="red">약점</Badge> : u.completed ? <Badge tone="green">완료</Badge> : u.progressRate > 0 ? <Badge tone="blue">학습 중</Badge> : <Badge>시작 전</Badge>}
                </Td>
              </tr>
            ))}
          </Table>
        </Card>

        <div className="space-y-4">
          <Card title={<span className="flex items-center gap-1.5"><AlertTriangle className="size-4 text-rose-500" /> 약점 단원</span>}>
            {p.weakUnitIds.length ? (
              <ul className="space-y-2 text-sm">
                {p.units
                  .filter((u) => p.weakUnitIds.includes(u.unitId))
                  .map((u) => (
                    <li key={u.unitId} className="flex items-center justify-between">
                      <span>{u.title}</span>
                      <Badge tone="red">{pct(u.quizAccuracy)}</Badge>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">정답률 70% 미만 단원이 없습니다.</p>
            )}
          </Card>
          <Card
            title={<span className="flex items-center gap-1.5"><Lightbulb className="size-4 text-amber-500" /> 학습 코치 제안</span>}
            actions={<Badge tone="violet">조별 기능 자리</Badge>}
          >
            <div className="space-y-3">
              {p.coach.map((c) => (
                <div key={c.id} className="rounded-lg bg-amber-50/60 p-3">
                  <div className="text-sm font-medium">{c.title}</div>
                  <div className="mt-0.5 text-xs text-slate-600">{c.detail}</div>
                  {c.unitId && (
                    <Link to={`/learn/${c.unitId}`} className="mt-1 inline-block text-xs font-medium text-brand-700">
                      단원으로 이동 →
                    </Link>
                  )}
                </div>
              ))}
              {!p.coach.length && <p className="text-sm text-slate-500">제안이 없습니다.</p>}
            </div>
          </Card>
        </div>
      </div>
    </>
  )
}
