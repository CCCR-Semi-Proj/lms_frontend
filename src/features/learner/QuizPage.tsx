import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ListChecks, MessageSquareWarning, Shuffle, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { appealApi, learningApi, quizApi } from '@/api/endpoints'
import type { Appeal, EssayQuestion, QuestionStatus, QuizAttempt, QuizMode, ReviewPoolStats } from '@/api/types'
import { AppealStatusBadge } from '@/components/status'
import { Badge, Button, Card, ErrorBox, Ids, Label, PageHeader, Select, Spinner, Textarea } from '@/components/ui'
import { dateTime } from '@/lib/format'
import { useCourseId } from './useCourseId'

export function QuizPage() {
  const courseId = useCourseId()
  const [params] = useSearchParams()
  const [unitId, setUnitId] = useState(params.get('unitId') ?? '')
  const [active, setActive] = useState<{ question: EssayQuestion; mode: QuizMode } | null>(null)
  const [answer, setAnswer] = useState('')
  const [result, setResult] = useState<QuizAttempt | null>(null)
  const [reviewPool, setReviewPool] = useState<ReviewPoolStats | null>(null)
  const qc = useQueryClient()

  const units = useQuery({ queryKey: ['units', courseId], queryFn: () => learningApi.units(courseId), enabled: !!courseId })
  const attempts = useQuery({ queryKey: ['attempts'], queryFn: quizApi.myAttempts })
  const appeals = useQuery({ queryKey: ['appeals'], queryFn: appealApi.mine })
  const completed = units.data?.filter((u) => u.completed) ?? []
  const selected = units.data?.find((u) => u.id === unitId)
  const basic = useQuery({
    queryKey: ['quiz-basic', unitId],
    queryFn: () => quizApi.basic(unitId),
    enabled: !!selected?.completed,
  })

  const start = (question: EssayQuestion, mode: QuizMode) => {
    setActive({ question, mode })
    setAnswer('')
    setResult(null)
  }
  const review = useMutation({
    mutationFn: () => quizApi.review({ courseId, unitId: unitId || undefined }),
    onSuccess: (r) => {
      setReviewPool(r.pool)
      start(r.question, 'review')
    },
  })
  const submit = useMutation({
    mutationFn: () => quizApi.submit({ questionId: active!.question.id, unitId: active!.question.unitId, mode: active!.mode, answer }),
    onSuccess: (a) => {
      setResult(a)
      qc.invalidateQueries({ queryKey: ['attempts'] })
      qc.invalidateQueries({ queryKey: ['quiz-basic'] })
      qc.invalidateQueries({ queryKey: ['progress'] })
    },
  })

  const appealOf = (a: QuizAttempt) => appeals.data?.find((x) => x.attemptId === a.id)
  const pool = unitId ? basic.data?.pool : reviewPool

  return (
    <>
      <PageHeader
        title="AI가 질문하기"
        desc="완료한 단원의 문제은행에서 서술형 문항이 나옵니다. 단원마다 기본 문제가 정해져 있고, 복습은 아직 맞히지 못한 문항 중에서 무작위로 나옵니다."
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Card title="단원 선택">
            <Label hint={`(완료 ${completed.length}개 단원)`}>단원</Label>
            <Select
              value={unitId}
              onChange={(e) => {
                setUnitId(e.target.value)
                setReviewPool(null)
              }}
            >
              <option value="">완료한 단원 전체 (복습만)</option>
              {units.data?.map((u) => (
                <option key={u.id} value={u.id} disabled={!u.completed}>
                  {u.order}. {u.title} {u.completed ? '' : '(미완료)'}
                </option>
              ))}
            </Select>
          </Card>

          {selected?.completed && (
            <Card title={<span className="flex items-center gap-1.5"><ListChecks className="size-4" /> 기본 문제</span>} actions={basic.data && <TagList tags={basic.data.unitTags} />}>
              {basic.isLoading && <Spinner />}
              <ErrorBox error={basic.error} />
              <ul className="divide-y divide-slate-100">
                {basic.data?.questions.map((s, i) => (
                  <li key={s.question.id} className="flex items-start gap-3 py-2.5">
                    <span className="mt-0.5 text-xs font-semibold text-slate-400">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm leading-6">{s.question.prompt}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <QuestionStatusBadge s={s} />
                        <TagList tags={s.question.tags} />
                      </div>
                    </div>
                    <Button size="sm" variant={s.correct ? 'ghost' : 'secondary'} onClick={() => start(s.question, 'basic')}>
                      {s.attempts ? '다시 풀기' : '풀기'}
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title={<span className="flex items-center gap-1.5"><Shuffle className="size-4" /> 복습</span>}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">
                {pool
                  ? <>
                      {unitId ? '이 단원' : '완료한 단원'} 문항 {pool.total}개 중 <b>{pool.correct}개</b>를 맞혔습니다.{' '}
                      {pool.remaining > 0 ? <>남은 <b>{pool.remaining}개</b>에서 무작위로 냅니다.</> : '모두 맞혔습니다.'}
                    </>
                  : '이미 맞힌 문항(만점)은 빼고, 나머지에서 무작위로 한 문제를 냅니다.'}
              </p>
              <Button loading={review.isPending} disabled={pool?.remaining === 0 || (!!unitId && !selected?.completed)} onClick={() => review.mutate()}>
                <Sparkles className="size-4" /> 복습 문제 받기
              </Button>
            </div>
            <ErrorBox error={review.error} className="mt-3" />
          </Card>

          {active && (
            <Card
              title={
                <span className="flex items-center gap-2">
                  <Badge tone={active.mode === 'basic' ? 'blue' : 'violet'}>{active.mode === 'basic' ? '기본' : '복습'}</Badge>
                  서술형 · {active.question.unitTitle}
                </span>
              }
              actions={<Badge tone="blue">{active.question.maxScore}점</Badge>}
            >
              <p className="font-medium leading-7">{active.question.prompt}</p>
              <div className="mt-1"><TagList tags={active.question.tags} /></div>
              <div className="mt-3 rounded-lg bg-slate-50 p-3">
                <div className="mb-1 text-xs font-semibold text-slate-500">채점 기준</div>
                <ul className="space-y-0.5 text-sm text-slate-600">
                  {active.question.rubric.map((r) => (
                    <li key={r.id}>
                      · {r.criterion} <span className="text-slate-400">({r.points}점)</span>
                    </li>
                  ))}
                </ul>
              </div>
              {!result && (
                <>
                  <Textarea className="mt-3" rows={5} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="답안을 작성하세요" />
                  <div className="mt-2 flex justify-end">
                    <Button disabled={!answer.trim()} loading={submit.isPending} onClick={() => submit.mutate()}>
                      제출하고 채점받기
                    </Button>
                  </div>
                  <ErrorBox error={submit.error} />
                </>
              )}
            </Card>
          )}

          {result && <AttemptResult attempt={result} appeal={appealOf(result)} />}
        </div>

        <Card title="내 답안 기록" bodyClassName="p-0">
          {attempts.isLoading && <Spinner />}
          <ul className="divide-y divide-slate-100">
            {attempts.data?.map((a) => {
              const ap = appealOf(a)
              return (
                <li key={a.id}>
                  <button className="w-full px-4 py-3 text-left hover:bg-slate-50" onClick={() => { setResult(a); setActive({ question: a.question, mode: a.mode }) }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Badge tone={a.mode === 'basic' ? 'blue' : 'violet'}>{a.mode === 'basic' ? '기본' : '복습'}</Badge>
                        <span className="truncate text-sm font-medium">{a.question.unitTitle}</span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold">
                        {a.finalScore !== a.totalScore && <span className="mr-1 text-xs text-slate-400 line-through">{a.totalScore}</span>}
                        {a.finalScore}/{a.maxScore}
                        {a.correct && <Check className="ml-1 inline size-4 text-emerald-600" aria-label="정답" />}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-slate-500">{a.question.prompt}</div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                      {dateTime(a.submittedAt)} {ap && <AppealStatusBadge status={ap.status} />}
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        </Card>
      </div>
    </>
  )
}

function TagList({ tags }: { tags: string[] }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {tags.map((t) => (
        <span key={t} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">#{t}</span>
      ))}
    </span>
  )
}

function QuestionStatusBadge({ s }: { s: QuestionStatus }) {
  if (s.correct) return <Badge tone="green"><Check className="size-3" /> 정답</Badge>
  if (s.bestScore === null) return <Badge>미응시</Badge>
  return <Badge tone="amber">최고 {s.bestScore}/{s.question.maxScore}점</Badge>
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
  if (attempt.correct) return <p className="text-sm text-emerald-700">만점입니다. 이 문항은 이제 복습 문제로 나오지 않습니다.</p>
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
