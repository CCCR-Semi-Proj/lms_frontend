import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ListChecks, MessageSquareWarning, PenLine, X } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { appealApi, learningApi, quizApi } from '@/api/endpoints'
import type { Appeal, QuizAttempt, QuizSet, QuizSetItem, QuizSetItemResult } from '@/api/types'
import { AppealStatusBadge } from '@/components/status'
import { Badge, Button, Card, cn, Empty, ErrorBox, Ids, Label, PageHeader, Select, Spinner, Textarea } from '@/components/ui'
import { dateTime, pct } from '@/lib/format'
import { useCourseId } from './useCourseId'

/**
 * 단원 문제 풀기: 완료한 단원의 문제은행에서 20문제(객관식 + 서술형 최대 2개)를 무작위로 낸다.
 * 서술형은 채점 기준별 점수·근거를 보여 주고 이의신청을 받는다(A-4).
 */
export function QuizPage() {
  const courseId = useCourseId()
  const [params] = useSearchParams()
  const [unitId, setUnitId] = useState(params.get('unitId') ?? '')
  const [setId, setSetId] = useState<string | null>(null)
  const qc = useQueryClient()

  const units = useQuery({ queryKey: ['units', courseId], queryFn: () => learningApi.units(courseId), enabled: !!courseId })
  const sets = useQuery({ queryKey: ['quiz-sets'], queryFn: quizApi.sets })
  const current = useQuery({ queryKey: ['quiz-set', setId], queryFn: () => quizApi.set(setId!), enabled: !!setId })
  const completed = units.data?.filter((u) => u.completed) ?? []
  const selected = units.data?.find((u) => u.id === unitId)
  const courseSets = sets.data?.filter((s) => units.data?.some((u) => u.id === s.unitId)) ?? []

  const create = useMutation({
    mutationFn: () => quizApi.createSet(unitId),
    onSuccess: (s) => {
      qc.setQueryData(['quiz-set', s.id], s)
      qc.invalidateQueries({ queryKey: ['quiz-sets'] })
      setSetId(s.id)
    },
  })

  return (
    <>
      <PageHeader
        title="단원 문제 풀기"
        desc="완료한 단원의 문제은행에서 20문제(객관식 + 서술형 최대 2개)를 무작위로 냅니다. 이미 맞힌 문제는 뒤로 밀려 잘 나오지 않습니다."
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Card title="단원 선택">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-60 flex-1">
                <Label hint={`(완료 ${completed.length}개 단원)`}>단원</Label>
                <Select value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                  <option value="">단원을 고르세요</option>
                  {units.data?.map((u) => (
                    <option key={u.id} value={u.id} disabled={!u.completed}>
                      {u.order}. {u.title} {u.completed ? '' : '(미완료)'}
                    </option>
                  ))}
                </Select>
              </div>
              <Button loading={create.isPending} disabled={!selected?.completed} onClick={() => create.mutate()}>
                <PenLine className="size-4" /> 20문제 받기
              </Button>
            </div>
            <ErrorBox error={create.error} className="mt-3" />
          </Card>

          {setId && current.isLoading && <Spinner />}
          <ErrorBox error={current.error} />
          {current.data && (current.data.status === 'in_progress' ? <SetSolver key={current.data.id} set={current.data} /> : <SetResult set={current.data} />)}
        </div>

        <Card title="내 풀이 기록" bodyClassName="p-0">
          {sets.isLoading && <Spinner />}
          {sets.data && !courseSets.length && <div className="p-4"><Empty>아직 푼 세트가 없습니다.</Empty></div>}
          <ul className="divide-y divide-slate-100">
            {courseSets.map((s) => (
              <li key={s.id}>
                <button className={cn('w-full px-4 py-3 text-left hover:bg-slate-50', s.id === setId && 'bg-brand-50')} onClick={() => setSetId(s.id)}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{s.unitTitle}</span>
                    {s.status === 'submitted' ? <span className="shrink-0 text-sm font-semibold">{pct(s.accuracy ?? 0)}</span> : <Badge tone="amber">풀이 중</Badge>}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {s.itemCount}문제 · {dateTime(s.submittedAt ?? s.createdAt)}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  )
}

/** 풀이 중인 세트: 객관식은 보기 선택, 서술형은 답안 입력 */
function SetSolver({ set }: { set: QuizSet }) {
  const [answers, setAnswers] = useState<Record<string, number | string>>({})
  const qc = useQueryClient()
  const answered = set.items.filter((it) => {
    const a = answers[it.question.id]
    return typeof a === 'number' || (typeof a === 'string' && a.trim())
  }).length
  const submit = useMutation({
    mutationFn: () => quizApi.submitSet(set.id, { answers }),
    onSuccess: (s) => {
      qc.setQueryData(['quiz-set', s.id], s)
      qc.invalidateQueries({ queryKey: ['quiz-sets'] })
      qc.invalidateQueries({ queryKey: ['attempts'] })
      qc.invalidateQueries({ queryKey: ['progress'] })
    },
  })
  return (
    <Card
      title={<span className="flex items-center gap-1.5"><ListChecks className="size-4" /> {set.unitTitle} · {set.items.length}문제</span>}
      actions={<span className="text-xs text-slate-500">출제 범위 {set.pool.total}문항 중 {set.pool.correct}개는 이미 맞힘</span>}
    >
      <ol className="space-y-5">
        {set.items.map((it) => (
          <li key={it.question.id}>
            <ItemHeader item={it} />
            {it.type === 'choice' ? (
              <div className="mt-2 space-y-1.5">
                {it.question.choices.map((c, i) => (
                  <label key={i} className={cn('flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm', answers[it.question.id] === i ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:bg-slate-50')}>
                    <input type="radio" className="mt-1" name={it.question.id} checked={answers[it.question.id] === i} onChange={() => setAnswers((a) => ({ ...a, [it.question.id]: i }))} />
                    <span>{i + 1}. {c}</span>
                  </label>
                ))}
              </div>
            ) : (
              <>
                <ul className="mt-2 space-y-0.5 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                  {it.question.rubric.map((r) => (
                    <li key={r.id}>· {r.criterion} <span className="text-slate-400">({r.points}점)</span></li>
                  ))}
                </ul>
                <Textarea
                  className="mt-2"
                  rows={4}
                  value={(answers[it.question.id] as string) ?? ''}
                  onChange={(e) => setAnswers((a) => ({ ...a, [it.question.id]: e.target.value }))}
                  placeholder="답안을 작성하세요"
                />
              </>
            )}
          </li>
        ))}
      </ol>
      <div className="sticky bottom-0 mt-5 flex items-center justify-between gap-3 border-t border-slate-100 bg-white pt-3">
        <span className="text-sm text-slate-600">{answered} / {set.items.length} 답함</span>
        <Button
          loading={submit.isPending}
          onClick={() => {
            const left = set.items.length - answered
            if (left > 0 && !confirm(`${left}문제에 답하지 않았습니다. 답하지 않은 문제는 오답으로 처리됩니다. 제출할까요?`)) return
            submit.mutate()
          }}
        >
          제출하고 채점받기
        </Button>
      </div>
      <ErrorBox error={submit.error} className="mt-2" />
    </Card>
  )
}

function ItemHeader({ item, result }: { item: QuizSetItem; result?: QuizSetItemResult }) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 w-6 shrink-0 text-sm font-semibold text-slate-400">{item.no}.</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {item.type === 'essay' && <Badge tone="violet">서술형 {item.question.maxScore}점</Badge>}
          {result && (result.correct ? <Badge tone="green"><Check className="size-3" /> 정답</Badge> : <Badge tone="red"><X className="size-3" /> {result.type === 'essay' ? `${result.finalScore}/${result.maxScore}점` : '오답'}</Badge>)}
          {item.question.tags.map((t) => (
            <span key={t} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">#{t}</span>
          ))}
        </div>
        <p className="mt-1 font-medium leading-7">{item.question.prompt}</p>
      </div>
    </div>
  )
}

/** 제출한 세트: 요약, 객관식 정답·해설, 서술형 채점 결과와 이의신청 */
function SetResult({ set }: { set: QuizSet }) {
  const r = set.result!
  const attempts = useQuery({ queryKey: ['attempts'], queryFn: quizApi.myAttempts })
  const appeals = useQuery({ queryKey: ['appeals'], queryFn: appealApi.mine })
  return (
    <div className="space-y-4">
      <Card title={`채점 결과 · ${set.unitTitle}`} actions={<span className="text-lg font-bold">{pct(r.accuracy)}</span>}>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-xs text-slate-500">객관식</div>
            <div className="text-lg font-semibold">{r.choice.correct} / {r.choice.total} 정답</div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-xs text-slate-500">서술형 (최종 점수)</div>
            <div className="text-lg font-semibold">{r.essay.total ? `${r.essay.score} / ${r.essay.maxScore}점` : '—'}</div>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">서술형 점수는 이의신청으로 정정되면 여기에도 반영됩니다. 맞힌 문제는 다음 세트에서 뒤로 밀립니다.</p>
      </Card>

      <Card title="문항별 결과">
        <ol className="space-y-5">
          {set.items.map((it) => {
            const res = r.items.find((x) => x.questionId === it.question.id)
            return (
              <li key={it.question.id}>
                <ItemHeader item={it} result={res} />
                {it.type === 'choice' && res?.type === 'choice' && (
                  <div className="ml-8 mt-2 space-y-1.5">
                    {it.question.choices.map((c, i) => (
                      <div
                        key={i}
                        className={cn(
                          'rounded-lg border px-3 py-1.5 text-sm',
                          i === res.answer ? 'border-emerald-300 bg-emerald-50' : i === res.chosen ? 'border-rose-300 bg-rose-50' : 'border-slate-200 text-slate-500',
                        )}
                      >
                        {i + 1}. {c} {i === res.answer && <span className="text-xs font-semibold text-emerald-700">정답</span>} {i === res.chosen && i !== res.answer && <span className="text-xs font-semibold text-rose-700">내 선택</span>}
                      </div>
                    ))}
                    {res.chosen === null && <div className="text-xs text-rose-600">답하지 않았습니다.</div>}
                    <div className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">해설: {res.explanation}</div>
                  </div>
                )}
                {it.type === 'essay' && res?.type === 'essay' && (
                  <div className="ml-8 mt-2">
                    {(() => {
                      const a = attempts.data?.find((x) => x.id === res.attemptId)
                      return a ? <AttemptResult attempt={a} appeal={appeals.data?.find((x) => x.attemptId === a.id)} /> : <Spinner />
                    })()}
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      </Card>
    </div>
  )
}

function AttemptResult({ attempt, appeal }: { attempt: QuizAttempt; appeal?: Appeal }) {
  return (
    <Card
      title="채점 결과"
      actions={
        <span className="text-lg font-bold">
          {attempt.finalScore !== attempt.totalScore && <span className="mr-2 text-sm text-slate-400 line-through">{attempt.totalScore}</span>}
          {attempt.finalScore} / {attempt.maxScore}점
        </span>
      }
    >
      <div className="mb-3 rounded-lg bg-slate-50 p-3 text-sm">
        <div className="mb-1 text-xs font-semibold text-slate-500">내 답안</div>
        {attempt.answer}
      </div>
      <div className="space-y-2">
        {attempt.items.map((it) => (
          <div key={it.rubricId} className="rounded-lg border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">{it.criterion}</span>
              <Badge tone={it.earned === it.points ? 'green' : it.earned === 0 ? 'red' : 'amber'}>
                {it.earned} / {it.points}점
              </Badge>
            </div>
            <div className="mt-1 text-xs text-slate-600">{it.rationale}</div>
            {it.evidence?.answerSentence && <div className="mt-1 text-xs text-slate-500">답안 근거: "{it.evidence.answerSentence}"</div>}
            <div className="mt-0.5 text-[11px] text-slate-400">출처: {it.evidence?.source}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 border-t border-slate-100 pt-4">{appeal ? <AppealStatus appeal={appeal} /> : <AppealForm attempt={attempt} />}</div>
    </Card>
  )
}

function AppealForm({ attempt }: { attempt: QuizAttempt }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const qc = useQueryClient()
  const m = useMutation({
    mutationFn: () => appealApi.create({ attemptId: attempt.id, reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['appeals'] })
      qc.invalidateQueries({ queryKey: ['attempts'] })
    },
  })
  if (attempt.correct) return <p className="text-sm text-emerald-700">만점입니다. 이 문항은 다음 세트에서 뒤로 밀립니다.</p>
  if (!open)
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <MessageSquareWarning className="size-4" /> 채점 이의신청
      </Button>
    )
  return (
    <div className="space-y-2">
      <Label>이의신청 사유</Label>
      <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder='예: "서로 다른 서버에 배치한다"고 답했는데 분산 배치 점수가 빠졌습니다.' />
      <p className="text-xs text-slate-500">AI가 채점 기준별로 근거를 다시 찾고, 담당 강사가 정정 여부를 결정합니다. 결정 전까지 기존 점수가 유지됩니다.</p>
      <ErrorBox error={m.error} />
      <div className="flex gap-2">
        <Button disabled={!reason.trim()} loading={m.isPending} onClick={() => m.mutate()}>
          신청하기
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          취소
        </Button>
      </div>
    </div>
  )
}

export function AppealStatus({ appeal }: { appeal: Appeal }) {
  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-center gap-2">
        <span className="font-semibold">이의신청</span>
        <AppealStatusBadge status={appeal.status} />
      </div>
      <div className="text-slate-600">신청 사유: {appeal.reason}</div>
      {appeal.status === 'pending_instructor' && (
        <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
          담당 강사가 검토 중입니다. 결정 전까지 기존 점수 {appeal.originalScore}점이 유지됩니다.
        </div>
      )}
      {appeal.decision && (
        <div className={appeal.decision.action === 'correct' ? 'rounded-lg bg-emerald-50 p-3' : 'rounded-lg bg-slate-100 p-3'}>
          <div className="font-medium">
            {appeal.decision.action === 'correct' ? `점수 정정: ${appeal.originalScore}점 → ${appeal.decision.finalScore}점` : `기존 점수 유지: ${appeal.decision.finalScore}점`}
          </div>
          <div className="mt-1 text-xs text-slate-600">강사 사유: {appeal.decision.reason}</div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            {appeal.decision.decidedByName} · {dateTime(appeal.decision.decidedAt)}
          </div>
        </div>
      )}
      <Ids ids={{ approval_id: appeal.id, thread_id: appeal.threadId }} />
    </div>
  )
}
