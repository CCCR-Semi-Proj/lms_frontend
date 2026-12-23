import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bot, CheckCircle2, Clock, GraduationCap, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router'
import { useRef, useState } from 'react'
import { newIdempotencyKey } from '@/api/client'
import { hitlApi } from '@/api/endpoints'
import type { Appeal, BlockReport } from '@/api/types'
import { AiLabelBadge, AppealStatusBadge, ReportStatusBadge } from '@/components/status'
import { Badge, Button, Card, cn, ErrorBox, Input, ReceiptNo, Label, PageHeader, Spinner, Tabs, Textarea } from '@/components/ui'
import { dateTime } from '@/lib/format'
import { waitingOf } from './hitlPending'

export function InboxPage() {
  const [tab, setTab] = useState<'appeal' | 'guardrail'>('appeal')
  const appeals = useQuery({ queryKey: ['hitl', 'appeals', 'pending'], queryFn: () => hitlApi.appeals('pending'), refetchInterval: 10_000 })
  const reports = useQuery({ queryKey: ['hitl', 'reports', 'pending'], queryFn: () => hitlApi.blockReports('pending'), refetchInterval: 10_000 })
  const [selA, setSelA] = useState<string>()
  const [selR, setSelR] = useState<string>()

  // 오래 기다린 요청부터 처리하도록 접수 순(오래된 것 먼저)으로 정렬한다
  const appealList = [...(appeals.data ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const reportList = [...(reports.data ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const appeal = appealList.find((a) => a.id === selA) ?? appealList[0]
  const report = reportList.find((r) => r.id === selR) ?? reportList[0]
  const count = (n: number) => <Badge tone={n ? 'amber' : 'gray'}>{n}</Badge>

  return (
    <>
      <PageHeader title="HITL 승인함" desc="이의신청과 차단 신고를 검토하고 결정합니다." info="담당 과목에서 배정된 요청만 표시됩니다. 결정하면 신청자에게 결과와 사유가 표시되며, 같은 요청은 다시 처리할 수 없습니다." />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'appeal', label: <span className="flex items-center gap-1.5"><GraduationCap className="size-4" /> 평가 {count(appealList.length)}</span> },
          { value: 'guardrail', label: <span className="flex items-center gap-1.5"><ShieldAlert className="size-4" /> 가드레일 {count(reportList.length)}</span> },
        ]}
      />
      <div className="mt-4 grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        {tab === 'appeal' ? (
          <>
            {appeals.isLoading ? <Spinner /> : appeal ? (
              <>
                <QueueList>
                  {appealList.map((a) => (
                    <QueueItem key={a.id} active={appeal.id === a.id} onClick={() => setSelA(a.id)} title={a.question.unitTitle} sub={`${a.userName} · ${a.originalScore}/${a.question.maxScore}점 → AI 제안 ${a.aiReview?.suggestedScore ?? '-'}점`} at={a.createdAt} />
                  ))}
                </QueueList>
                <AppealReview key={appeal.id} appeal={appeal} onDone={() => setSelA(undefined)} />
              </>
            ) : <AllDone message="대기 중인 이의신청이 없어요." />}
          </>
        ) : (
          <>
            {reports.isLoading ? <Spinner /> : report ? (
              <>
                <QueueList>
                  {reportList.map((r) => (
                    <QueueItem key={r.id} active={report.id === r.id} onClick={() => setSelR(r.id)} title={`"${r.question}"`} sub={`${r.userName} · ${r.rule.name} · ${r.context.mode === 'exam' ? '시험 중' : '학습 중'}`} at={r.createdAt} />
                  ))}
                </QueueList>
                <ReportReview key={report.id} report={report} onDone={() => setSelR(undefined)} />
              </>
            ) : <AllDone message="대기 중인 차단 신고가 없어요." />}
          </>
        )}
      </div>
    </>
  )
}

function QueueList({ children }: { children: React.ReactNode }) {
  return <div className="space-y-2 lg:sticky lg:top-0 lg:max-h-[calc(100vh-10rem)] lg:overflow-y-auto">{children}</div>
}

function QueueItem({ active, onClick, title, sub, at }: { active: boolean; onClick: () => void; title: string; sub: string; at: string }) {
  const w = waitingOf(at)
  return (
    <button onClick={onClick} className={cn('w-full rounded-xl border bg-white p-3 text-left shadow-sm', active ? 'border-brand-500 ring-2 ring-brand-100' : 'border-slate-200 hover:border-slate-300')}>
      <div className="truncate text-sm font-medium">{title}</div>
      <div className="mt-0.5 truncate text-xs text-slate-500">{sub}</div>
      <div className={cn('mt-1 flex items-center gap-1 text-[11px]', w.overdue ? 'font-semibold text-rose-600' : 'text-slate-400')} title={dateTime(at)}>
        <Clock className="size-3" /> {w.label}
      </div>
    </button>
  )
}

/** 대기 건이 없을 때: 목록·상세 두 칸을 모두 쓰는 안내 */
function AllDone({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center text-sm text-slate-500 lg:col-span-2">
      <CheckCircle2 className="size-8 text-emerald-500" />
      <p className="font-medium text-slate-700">{message}</p>
      <Link to="/ops/history" className="text-xs font-medium text-brand-700">처리 이력 보기 →</Link>
    </div>
  )
}

function useDecision<V, T>(fn: (vars: V, key: string) => Promise<T>) {
  // 같은 결정 화면에서의 재시도는 같은 Idempotency-Key를 쓴다 (중복 실행 방지)
  const key = useRef(newIdempotencyKey())
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: V) => fn(vars, key.current),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hitl'] }),
  })
}

function AppealReview({ appeal, onDone }: { appeal: Appeal; onDone: () => void }) {
  const max = appeal.question.maxScore
  const [score, setScore] = useState(appeal.aiReview?.suggestedScore ?? appeal.originalScore)
  const [reason, setReason] = useState('')
  const m = useDecision((a: 'correct' | 'maintain', key) => hitlApi.decideAppeal(appeal.id, { action: a, finalScore: a === 'correct' ? score : undefined, reason }, key))
  const action = m.variables
  const decide = (a: 'correct' | 'maintain') => m.mutate(a, { onSuccess: onDone })

  return (
    <Card title={<span className="flex items-center gap-2">서술형 이의신청 <AppealStatusBadge status={appeal.status} /></span>} actions={<ReceiptNo id={appeal.id} />}>
      <div className="space-y-4 text-sm">
        <section>
          <div className="text-xs font-semibold text-slate-500">문항 · {appeal.question.unitTitle} ({max}점)</div>
          <p className="mt-1 font-medium">{appeal.question.prompt}</p>
        </section>
        <section className="rounded-lg bg-slate-50 p-3">
          <div className="text-xs font-semibold text-slate-500">수강생 답안 · {appeal.userName}</div>
          <p className="mt-1">{appeal.answer}</p>
        </section>
        <section className="rounded-lg bg-amber-50 p-3">
          <div className="text-xs font-semibold text-amber-800">이의신청 사유</div>
          <p className="mt-1">{appeal.reason}</p>
        </section>

        <section>
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <Bot className="size-4 text-violet-600" /> 채점 기준별 최초 점수와 AI 재평가 근거
          </div>
          <div className="overflow-hidden rounded-lg border border-slate-200">
            {appeal.aiReview?.items.map((it) => (
              <div key={it.rubricId} className="grid grid-cols-[minmax(0,1fr)_80px_80px] gap-3 border-b border-slate-100 p-3 last:border-0">
                <div>
                  <div className="font-medium">{it.criterion}</div>
                  {it.matchedSentence && <div className="mt-1 text-xs text-slate-600">답안 문장: "{it.matchedSentence}"</div>}
                  <div className="mt-0.5 text-xs text-violet-700">{it.rationale}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">출처: {it.source}</div>
                </div>
                <div className="text-center">
                  <div className="text-[11px] text-slate-400">최초</div>
                  <div className="font-semibold">{it.originalEarned}/{it.points}</div>
                </div>
                <div className="text-center">
                  <div className="text-[11px] text-slate-400">AI 제안</div>
                  <div className={cn('font-semibold', it.suggestedEarned > it.originalEarned && 'text-emerald-600')}>{it.suggestedEarned}/{it.points}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 rounded-lg bg-violet-50 p-3 text-violet-800">
            {appeal.aiReview && (appeal.aiReview.suggestedScore > appeal.originalScore ? `채점 기준별로 학습 자료와 답안을 대조해 정정을 제안합니다. ` : `재평가 결과 기존 점수 유지를 제안합니다. `)}<b>(최초 {appeal.originalScore}점 · 제안 {appeal.aiReview?.suggestedScore}점)</b>
          </div>
        </section>

        <section className="space-y-3 border-t border-slate-100 pt-4">
          <p className="text-xs text-slate-500">결정 전까지 기존 {appeal.originalScore}점이 유지됩니다. AI 제안과 관계없이 배점 범위(0~{max}점) 안에서 정정 점수를 지정할 수 있습니다.</p>
          <div className="grid gap-3 md:grid-cols-[140px_minmax(0,1fr)]">
            <div>
              <Label>정정 점수</Label>
              <Input type="number" min={0} max={max} value={score} onChange={(e) => setScore(Number(e.target.value))} />
            </div>
            <div>
              <Label>처리 사유 (신청자에게 표시)</Label>
              <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 채점 기준은 배치 원리를 묻고 특정 설정명은 요구하지 않았습니다." />
            </div>
          </div>
          <ErrorBox error={m.error} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={!reason.trim()} loading={m.isPending && action === 'maintain'} onClick={() => decide('maintain')}>
              기존 점수 유지
            </Button>
            <Button variant="success" disabled={!reason.trim()} loading={m.isPending && action === 'correct'} onClick={() => decide('correct')}>
              정정 승인 ({appeal.originalScore} → {score}점)
            </Button>
          </div>
        </section>
      </div>
    </Card>
  )
}

function ReportReview({ report, onDone }: { report: BlockReport; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const m = useDecision((a: 'uphold' | 'false_positive', key) => hitlApi.decideBlockReport(report.id, { action: a, reason }, key))
  const action = m.variables
  const decide = (a: 'uphold' | 'false_positive') => m.mutate(a, { onSuccess: onDone })
  return (
    <Card title={<span className="flex items-center gap-2">학습 질문 차단 신고 <ReportStatusBadge status={report.status} /></span>} actions={<ReceiptNo id={report.id} />}>
      <div className="space-y-4 text-sm">
        <section className="rounded-lg bg-slate-50 p-3">
          <div className="text-xs font-semibold text-slate-500">신고 질문 · {report.userName}</div>
          <p className="mt-1 text-base font-medium">"{report.question}"</p>
          <div className="mt-2 text-xs text-slate-600">신고 사유: {report.reporterReason}</div>
        </section>
        <section className="grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-xs font-semibold text-slate-500">당시 상황</div>
            <div className="mt-1">
              <Badge tone={report.context.mode === 'exam' ? 'red' : 'blue'}>{report.context.mode === 'exam' ? '모의시험 중' : '일반 학습 중'}</Badge>
            </div>
            {report.context.unitTitle && <div className="mt-1 text-xs">단원: {report.context.unitTitle}</div>}
            {report.context.examQuestionPrompt && <div className="mt-1 text-xs">보고 있던 문항: {report.context.examQuestionPrompt}</div>}
            {report.context.examRules && <div className="mt-1 text-[11px] text-slate-500">시험 규칙: {report.context.examRules}</div>}
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-xs font-semibold text-slate-500">적용 규칙</div>
            <div className="mt-1 font-medium">{report.rule.id} · {report.rule.name}</div>
            <div className="mt-1 text-xs text-slate-600">{report.rule.description}</div>
          </div>
        </section>
        {report.aiClassification && (
          <section className="rounded-lg bg-violet-50 p-3">
            <div className="flex items-center gap-2">
              <Bot className="size-4 text-violet-600" /> <AiLabelBadge label={report.aiClassification.label} />
              <span className="text-xs text-violet-700">신뢰도 {Math.round(report.aiClassification.confidence * 100)}%</span>
            </div>
            <p className="mt-1 text-violet-900">{report.aiClassification.rationale}</p>
          </section>
        )}
        <section className="space-y-3 border-t border-slate-100 pt-4">
          <ul className="list-inside list-disc text-xs text-slate-500">
            <li>검토 중에는 차단이 유지됩니다. 오탐을 확정해도 규칙 전체를 해제하지 않습니다.</li>
            <li>일반 학습 질문: 이 신고 한 건에 한해 해당 규칙만 예외로 답변을 다시 생성합니다 (다른 관문은 그대로 적용).</li>
            <li>모의시험 질문: 시험 중에는 답하지 않고, 시험이 끝난 뒤 해설과 함께 공개합니다.</li>
          </ul>
          <div>
            <Label>판단 사유 (신고자에게 표시)</Label>
            <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 보안 그룹 설정의 위험을 묻는 개념 질문으로, 공격 절차 요청이 아닙니다." />
          </div>
          <ErrorBox error={m.error} />
          <div className="flex justify-end gap-2">
            <Button variant="danger" disabled={!reason.trim()} loading={m.isPending && action === 'uphold'} onClick={() => decide('uphold')}>
              차단 유지
            </Button>
            <Button variant="success" disabled={!reason.trim()} loading={m.isPending && action === 'false_positive'} onClick={() => decide('false_positive')}>
              오탐 확정
            </Button>
          </div>
        </section>
      </div>
    </Card>
  )
}
