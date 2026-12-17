import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageSquareWarning, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { appealApi, learningApi, quizApi } from '@/api/endpoints'
import type { Appeal, EssayQuestion, QuizAttempt } from '@/api/types'
import { AppealStatusBadge } from '@/components/status'
import { Badge, Button, Card, ErrorBox, Ids, Label, PageHeader, Select, Spinner, Textarea } from '@/components/ui'
import { dateTime } from '@/lib/format'
import { useCourseId } from './useCourseId'

export function QuizPage() {
  const courseId = useCourseId()
  const [params] = useSearchParams()
  const [unitId, setUnitId] = useState(params.get('unitId') ?? '')
  const [question, setQuestion] = useState<EssayQuestion | null>(null)
  const [answer, setAnswer] = useState('')
  const [result, setResult] = useState<QuizAttempt | null>(null)
  const qc = useQueryClient()

  const units = useQuery({ queryKey: ['units', courseId], queryFn: () => learningApi.units(courseId), enabled: !!courseId })
  const attempts = useQuery({ queryKey: ['attempts'], queryFn: quizApi.myAttempts })
  const appeals = useQuery({ queryKey: ['appeals'], queryFn: appealApi.mine })
  const completed = units.data?.filter((u) => u.completed) ?? []

  const gen = useMutation({
    mutationFn: () => quizApi.generate({ courseId, unitId: unitId || undefined }),
    onSuccess: (q) => {
      setQuestion(q)
      setAnswer('')
      setResult(null)
    },
  })
  const submit = useMutation({
    mutationFn: () => quizApi.submit({ questionId: question!.id, answer }),
    onSuccess: (a) => {
      setResult(a)
      qc.invalidateQueries({ queryKey: ['attempts'] })
      qc.invalidateQueries({ queryKey: ['progress'] })
    },
  })

  const appealOf = (a: QuizAttempt) => appeals.data?.find((x) => x.attemptId === a.id)

  return (
    <>
      <PageHeader title="AI가 질문하기" desc="내가 완료한 단원에서만 서술형 문항이 출제됩니다. 항목별 배점·득점과 채점 근거를 확인하고, 이의가 있으면 신청하세요." />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Card title="출제 범위">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-60 flex-1">
                <Label hint={`(완료 ${completed.length}개 단원)`}>단원</Label>
                <Select value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                  <option value="">완료한 단원 전체</option>
                  {units.data?.map((u) => (
                    <option key={u.id} value={u.id} disabled={!u.completed}>
                      {u.order}. {u.title} {u.completed ? '' : '(미완료)'}
                    </option>
                  ))}
                </Select>
              </div>
              <Button loading={gen.isPending} onClick={() => gen.mutate()}>
                <Sparkles className="size-4" /> 문제 받기
              </Button>
            </div>
            <ErrorBox error={gen.error} className="mt-3" />
          </Card>

          {question && (
            <Card title={<span>서술형 · {question.unitTitle}</span>} actions={<Badge tone="blue">{question.maxScore}점</Badge>}>
              <p className="font-medium leading-7">{question.prompt}</p>
              <div className="mt-3 rounded-lg bg-slate-50 p-3">
                <div className="mb-1 text-xs font-semibold text-slate-500">채점 기준</div>
                <ul className="space-y-0.5 text-sm text-slate-600">
                  {question.rubric.map((r) => (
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
                  <button className="w-full px-4 py-3 text-left hover:bg-slate-50" onClick={() => { setResult(a); setQuestion(a.question) }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{a.question.unitTitle}</span>
                      <span className="shrink-0 text-sm font-semibold">
                        {a.finalScore !== a.totalScore && <span className="mr-1 text-xs text-slate-400 line-through">{a.totalScore}</span>}
                        {a.finalScore}/{a.maxScore}
                      </span>
                    </div>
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
  if (attempt.finalScore === attempt.maxScore) return <p className="text-sm text-emerald-700">만점입니다 🎉</p>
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
