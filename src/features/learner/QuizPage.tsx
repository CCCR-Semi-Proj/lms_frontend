import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronLeft, ChevronRight, ListChecks, Lock, MessageSquareWarning, Minus, PenLine, X } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { appealApi, learningApi, quizApi } from '@/api/endpoints'
import { isFullScore, type Appeal, type Question, type QuizAttempt, type SubmitAnswerItem, type UnitQuizSession } from '@/api/types'
import { AppealStatusBadge } from '@/components/status'
import { Badge, Button, Card, cn, Empty, ErrorBox, Label, ReceiptNo, PageHeader, Select, Spinner, Tabs, Textarea } from '@/components/ui'
import { dateTime, pct } from '@/lib/format'
import { useCourseId } from './useCourseId'

/**
 * 단원 문제 풀기 (ERD: UNIT_QUIZ_SESSIONS · UNIT_QUIZ_SESSION_ITEMS · QUIZ_ATTEMPTS).
 * 완료한 단원의 문제은행에서 최대 20문항(객관식 + 서술형 최대 2개)으로 회차를 만든다.
 * 서술형은 채점 기준별 점수·근거를 보여 주고 이의신청을 받는다(A-4).
 */
export function QuizPage() {
  const courseId = useCourseId()
  const [params] = useSearchParams()
  const [unitId, setUnitId] = useState(params.get('unitId') ?? '')
  const [sessionId, setSessionId] = useState<string | null>(null)
  const qc = useQueryClient()

  const units = useQuery({ queryKey: ['units', courseId], queryFn: () => learningApi.units(courseId), enabled: !!courseId })
  const sessions = useQuery({ queryKey: ['quiz-sessions'], queryFn: quizApi.sessions })
  const current = useQuery({ queryKey: ['quiz-session', sessionId], queryFn: () => quizApi.session(sessionId!), enabled: !!sessionId })
  const completed = units.data?.filter((u) => u.completed) ?? []
  const lockedCount = (units.data?.length ?? 0) - completed.length
  const selected = units.data?.find((u) => u.id === unitId)
  const courseSessions = sessions.data?.filter((s) => units.data?.some((u) => u.id === s.unitId)) ?? []

  const start = useMutation({
    mutationFn: () => quizApi.startSession(unitId),
    onSuccess: (s) => {
      qc.setQueryData(['quiz-session', s.id], s)
      qc.invalidateQueries({ queryKey: ['quiz-sessions'] })
      setSessionId(s.id)
    },
  })

  return (
    <>
      <PageHeader
        title="단원 문제 풀기"
        desc="완료한 단원에서 문제를 받아 풉니다."
        info="완료한 단원의 문제은행에서 최대 20문항(객관식 + 서술형 최대 2개)을 무작위로 냅니다. 이미 맞힌 문제는 뒤로 밀려 잘 나오지 않습니다."
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Card title="단원 선택">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-60 flex-1">
                <Label>단원</Label>
                <Select value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                  <option value="">{completed.length ? '단원을 고르세요' : '완료한 단원이 없습니다'}</option>
                  {completed.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.sortOrder}. {u.title}
                    </option>
                  ))}
                </Select>
              </div>
              <Button loading={start.isPending} disabled={!selected?.completed} onClick={() => start.mutate()}>
                <PenLine className="size-4" /> 문제 받기
              </Button>
            </div>
            {lockedCount > 0 && (
              <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-400">
                <Lock className="size-3" /> 아직 완료하지 않은 {lockedCount}개 단원은 학습을 마치면 열립니다.
              </p>
            )}
            <ErrorBox error={start.error} className="mt-3" />
          </Card>

          {sessionId && current.isLoading && <Spinner />}
          <ErrorBox error={current.error} />
          {current.data && (current.data.submittedAt ? <SessionResult session={current.data} /> : <SessionSolver key={current.data.id} session={current.data} />)}
        </div>

        <Card title="내 풀이 기록" bodyClassName="p-0">
          {sessions.isLoading && <Spinner />}
          {sessions.data && !courseSessions.length && <div className="p-4"><Empty>아직 푼 회차가 없습니다.</Empty></div>}
          <ul className="divide-y divide-slate-100">
            {courseSessions.map((s) => (
              <li key={s.id}>
                <button className={cn('w-full px-4 py-3 text-left hover:bg-slate-50', s.id === sessionId && 'bg-brand-50')} onClick={() => setSessionId(s.id)}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{s.unitTitle} · {s.roundNo}회차</span>
                    {s.submittedAt ? <span className="shrink-0 text-sm font-semibold">{pct(s.accuracy ?? 0)}</span> : <Badge tone="amber" className="shrink-0 whitespace-nowrap">풀이 중</Badge>}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {s.itemCount}문항 · {dateTime(s.submittedAt ?? s.startedAt)}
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

/** 진행 중인 회차: 객관식은 보기 선택, 서술형은 답안 입력 */
function SessionSolver({ session }: { session: UnitQuizSession }) {
  const [answers, setAnswers] = useState<Record<string, number | string>>({})
  const qc = useQueryClient()
  // 답한 문항만 보낸다. 빈 서술형은 보내지 않는다(미응답)
  const payload: SubmitAnswerItem[] = session.items.flatMap(({ question: q }): SubmitAnswerItem[] => {
    const a = answers[q.id]
    if (q.questionType === 'mcq') return typeof a === 'number' ? [{ questionId: q.id, chosenChoice: a }] : []
    return typeof a === 'string' && a.trim() ? [{ questionId: q.id, answer: a }] : []
  })
  const submit = useMutation({
    mutationFn: () => quizApi.submit(session.id, { answers: payload }),
    onSuccess: (s) => {
      qc.setQueryData(['quiz-session', s.id], s)
      qc.invalidateQueries({ queryKey: ['quiz-sessions'] })
      qc.invalidateQueries({ queryKey: ['attempts'] })
      qc.invalidateQueries({ queryKey: ['progress'] })
    },
  })
  const [idx, setIdx] = useState(0)
  const answered = (qid: string) => {
    const a = answers[qid]
    return typeof a === 'number' || (typeof a === 'string' && a.trim() !== '')
  }
  const { position, question: q } = session.items[idx]
  const last = idx === session.items.length - 1
  return (
    <Card title={<span className="flex items-center gap-1.5"><ListChecks className="size-4" /> {session.unitTitle} · {session.roundNo}회차</span>} actions={<span className="text-xs text-slate-500">{idx + 1} / {session.items.length}</span>}>
      {/* 한 번에 한 문항만 보여 준다. 번호 버튼으로 이동하고, 답한 문항은 색으로 구분한다 */}
      <div className="mb-4 flex flex-wrap gap-1">
        {session.items.map((it, i) => (
          <button
            key={it.question.id}
            onClick={() => setIdx(i)}
            aria-label={`${i + 1}번 문항${answered(it.question.id) ? ' (답함)' : ''}`}
            className={cn('size-7 rounded-md text-xs', i === idx ? 'bg-brand-600 text-white' : answered(it.question.id) ? 'bg-brand-100 text-brand-700' : 'bg-slate-100 text-slate-500', it.question.questionType === 'essay' && 'ring-1 ring-inset ring-violet-300')}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <ItemHeader position={position} question={q} />
      {q.questionType === 'mcq' ? (
        <div className="mt-2 space-y-1.5">
          {q.choices.map((c, i) => (
            <label key={i} className={cn('flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm', answers[q.id] === i ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:bg-slate-50')}>
              <input type="radio" className="mt-1" name={q.id} checked={answers[q.id] === i} onChange={() => setAnswers((a) => ({ ...a, [q.id]: i }))} />
              <span>{i + 1}. {c}</span>
            </label>
          ))}
        </div>
      ) : (
        <>
          <ul className="mt-2 space-y-0.5 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            {q.rubric.map((r) => (
              <li key={r.rubricId}>· {r.criterion} <span className="text-slate-400">({r.points}점)</span></li>
            ))}
          </ul>
          <Textarea className="mt-2" rows={5} value={(answers[q.id] as string) ?? ''} onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))} placeholder="답안을 작성하세요" />
        </>
      )}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <div className="flex items-center gap-1">
          <Button variant="ghost" disabled={idx === 0} onClick={() => setIdx(idx - 1)}><ChevronLeft className="size-4" /> 이전</Button>
          <Button variant="ghost" disabled={last} onClick={() => setIdx(idx + 1)}>다음 <ChevronRight className="size-4" /></Button>
          <span className="ml-2 text-sm text-slate-600">{payload.length} / {session.items.length} 답함</span>
        </div>
        <Button
          variant={last || payload.length === session.items.length ? 'primary' : 'secondary'}
          loading={submit.isPending}
          onClick={() => {
            const left = session.items.length - payload.length
            if (left > 0 && !confirm(`${left}문항에 답하지 않았습니다. 답하지 않은 문항은 0점으로 처리됩니다. 제출할까요?`)) return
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

function ItemHeader({ position, question, attempt, submitted }: { position: number; question: Question; attempt?: QuizAttempt; submitted?: boolean }) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 w-6 shrink-0 text-sm font-semibold text-slate-400">{position}.</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {question.questionType === 'essay' && <Badge tone="violet">서술형 {question.maxScore}점</Badge>}
          {submitted &&
            (!attempt ? (
              <Badge><Minus className="size-3" /> 미응답</Badge>
            ) : isFullScore(attempt) ? (
              <Badge tone="green"><Check className="size-3" /> 정답</Badge>
            ) : (
              <Badge tone="red"><X className="size-3" /> {question.questionType === 'essay' ? `${attempt.finalScore}/${attempt.maxScore}점` : '오답'}</Badge>
            ))}
        </div>
        <p className="mt-1 font-medium leading-7">{question.prompt}</p>
      </div>
    </div>
  )
}

/** 제출한 회차: 요약, 객관식 정답·해설, 서술형 채점 결과와 이의신청 */
function SessionResult({ session }: { session: UnitQuizSession }) {
  const r = session.result!
  const appeals = useQuery({ queryKey: ['appeals'], queryFn: appealApi.mine })
  const attemptOf = (qid: string) => session.attempts?.find((a) => a.question.id === qid)
  const [filter, setFilter] = useState<'wrong' | 'all'>('wrong')
  const wrongCount = session.items.filter(({ question: q }) => { const a = attemptOf(q.id); return !a || !isFullScore(a) }).length
  return (
    <div className="space-y-4">
      <Card title={`채점 결과 · ${session.unitTitle} ${session.roundNo}회차`} actions={<span className="text-lg font-bold">{pct(r.accuracy)}</span>}>
        <div className="grid grid-cols-3 gap-3 text-sm">
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-xs text-slate-500">객관식</div>
            <div className="text-lg font-semibold">{r.mcq.correct} / {r.mcq.total} 정답</div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-xs text-slate-500">서술형 (최종 점수)</div>
            <div className="text-lg font-semibold">{r.essay.total ? `${r.essay.score} / ${r.essay.maxScore}점` : '—'}</div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-xs text-slate-500">답한 문항</div>
            <div className="text-lg font-semibold">{r.answered} / {session.items.length}</div>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">서술형 점수는 이의신청으로 정정되면 여기에도 반영됩니다. 맞힌 문제는 다음 회차에서 뒤로 밀립니다.</p>
      </Card>

      <Card title="문항별 결과" bodyClassName="pt-0">
        <Tabs<'wrong' | 'all'>
          value={filter}
          onChange={setFilter}
          items={[
            { value: 'wrong', label: `틀린 문제 (${wrongCount})` },
            { value: 'all', label: `전체 (${session.items.length})` },
          ]}
        />
        {filter === 'wrong' && !wrongCount && <p className="py-6 text-center text-sm text-emerald-700">모두 맞혔습니다.</p>}
        <ol className="mt-4 space-y-5">
          {session.items.map(({ position, question: q }) => {
            const a = attemptOf(q.id)
            const ok = !!a && isFullScore(a)
            if (filter === 'wrong' && ok) return null
            // 맞힌 객관식은 한 줄로 접는다 (전체 보기에서도)
            if (ok && q.questionType === 'mcq')
              return (
                <li key={q.id} className="flex items-center gap-2 text-sm text-slate-500">
                  <span className="w-6 shrink-0 font-semibold text-slate-400">{position}.</span>
                  <Check className="size-4 shrink-0 text-emerald-600" aria-label="정답" />
                  <span className="truncate">{q.prompt}</span>
                </li>
              )
            return (
              <li key={q.id}>
                <ItemHeader position={position} question={q} attempt={a} submitted />
                {q.questionType === 'mcq' && (
                  <div className="ml-8 mt-2 space-y-1.5">
                    {q.choices.map((c, i) => (
                      <div
                        key={i}
                        className={cn(
                          'rounded-lg border px-3 py-1.5 text-sm',
                          i === q.correctChoice ? 'border-emerald-300 bg-emerald-50' : i === a?.chosenChoice ? 'border-rose-300 bg-rose-50' : 'border-slate-200 text-slate-500',
                        )}
                      >
                        {i + 1}. {c} {i === q.correctChoice && <span className="text-xs font-semibold text-emerald-700">정답</span>} {i === a?.chosenChoice && i !== q.correctChoice && <span className="text-xs font-semibold text-rose-700">내 선택</span>}
                      </div>
                    ))}
                    <div className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">해설: {q.explanation}</div>
                  </div>
                )}
                {q.questionType === 'essay' && a && (
                  <div className="ml-8 mt-2">
                    <AttemptResult attempt={a} appeal={appeals.data?.find((x) => x.attemptId === a.id)} />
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
  // 채점 항목의 출처가 모두 같으면 카드 아래에 한 번만 보여 준다
  const sources = new Set(attempt.gradedItems?.flatMap((it) => (it.evidence?.source ? [it.evidence.source] : [])) ?? [])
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
        {attempt.gradedItems?.map((it) => (
          // 감점된 기준만 근거를 펼쳐 두고, 만점 기준은 눌러서 본다
          <details key={it.rubricId} open={it.earned < it.points} className="group rounded-lg border border-slate-200 p-3">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
                <ChevronRight className="size-4 shrink-0 text-slate-400 transition group-open:rotate-90" />
                <span className="min-w-0">{it.criterion}</span>
              </span>
              <Badge tone={it.earned === it.points ? 'green' : it.earned === 0 ? 'red' : 'amber'} className="shrink-0">
                {it.earned} / {it.points}점
              </Badge>
            </summary>
            <div className="ml-5.5 mt-1">
              <div className="text-xs text-slate-600">{it.rationale}</div>
              {it.evidence?.answerSentence && <div className="mt-1 text-xs text-slate-500">답안 근거: "{it.evidence.answerSentence}"</div>}
              {sources.size > 1 && it.evidence?.source && <div className="mt-0.5 text-[11px] text-slate-400">출처: {it.evidence.source}</div>}
            </div>
          </details>
        ))}
      </div>
      {sources.size === 1 && <div className="mt-2 text-[11px] text-slate-400">출처: {[...sources][0]}</div>}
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
  if (isFullScore(attempt)) return <p className="text-sm text-emerald-700">만점입니다. 이 문항은 다음 세트에서 뒤로 밀립니다.</p>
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
      {appeal.decision && appeal.status === 'pending_instructor' && (
        <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">강사가 결정했습니다. 점수에 반영하는 중입니다.</div>
      )}
      {appeal.decision && (
        <div className={appeal.decision.action === 'correct' ? 'rounded-lg bg-emerald-50 p-3' : 'rounded-lg bg-slate-100 p-3'}>
          <div className="font-medium">
            {appeal.decision.action === 'correct' ? `점수 정정: ${appeal.originalScore}점 → ${appeal.decision.decisionScore}점` : `기존 점수 유지: ${appeal.decision.decisionScore}점`}
          </div>
          <div className="mt-1 text-xs text-slate-600">강사 사유: {appeal.decision.reason}</div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            {appeal.decision.decidedByName} · {dateTime(appeal.decision.decidedAt)}
          </div>
        </div>
      )}
      <ReceiptNo id={appeal.id} />
    </div>
  )
}
