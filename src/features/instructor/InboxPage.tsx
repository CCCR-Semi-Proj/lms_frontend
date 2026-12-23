import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Bot, CheckCircle2, Clock, GraduationCap, ShieldAlert, X } from 'lucide-react'
import { Link } from 'react-router'
import { useRef, useState } from 'react'
import { newIdempotencyKey } from '@/api/client'
import { hitlApi } from '@/api/endpoints'
import type { Appeal, BlockReport } from '@/api/types'
import { AppealStatusBadge, ReportStatusBadge } from '@/components/status'
import { Badge, Button, Card, cn, ErrorBox, InfoTip, ReceiptNo, Label, Modal, PageHeader, Spinner, Tabs, Textarea } from '@/components/ui'
import { dateTime } from '@/lib/format'
import { waitingOf } from './hitlPending'

export function InboxPage() {
  const [tab, setTab] = useState<'appeal' | 'guardrail'>('appeal')
  const appeals = useQuery({ queryKey: ['hitl', 'appeals', 'pending'], queryFn: () => hitlApi.appeals('pending'), refetchInterval: 10_000 })
  const reports = useQuery({ queryKey: ['hitl', 'reports', 'pending'], queryFn: () => hitlApi.blockReports('pending'), refetchInterval: 10_000 })
  const [selA, setSelA] = useState<string>()
  const [selR, setSelR] = useState<string>()
  // 결정 직후 안내. 신청자에게 무엇이 보이는지 알려 준다
  const [notice, setNotice] = useState<string | null>(null)

  // 오래 기다린 요청부터 처리하도록 접수 순(오래된 것 먼저)으로 정렬한다
  const appealList = [...(appeals.data ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const reportList = [...(reports.data ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const appeal = appealList.find((a) => a.id === selA) ?? appealList[0]
  const report = reportList.find((r) => r.id === selR) ?? reportList[0]
  const count = (n: number) => <Badge tone={n ? 'amber' : 'gray'}>{n}</Badge>

  return (
    <>
      <PageHeader title="HITL 승인함" desc="이의신청과 차단 신고를 검토하고 결정합니다." info="담당 과목에서 배정된 요청만 표시됩니다. 결정하면 신청자에게 결과와 사유가 표시되며, 같은 요청은 다시 처리할 수 없습니다." />
      {notice && (
        <div role="status" className="mb-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <CheckCircle2 className="size-4 shrink-0" /> <span className="flex-1">{notice}</span>
          <button aria-label="닫기" onClick={() => setNotice(null)} className="text-emerald-600 hover:text-emerald-800"><X className="size-4" /></button>
        </div>
      )}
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
                <AppealReview key={appeal.id} appeal={appeal} onDone={(msg) => { setSelA(undefined); setNotice(msg) }} />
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
                <ReportReview key={report.id} report={report} onDone={(msg) => { setSelR(undefined); setNotice(msg) }} />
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

/** 결정 영역: 근거를 읽는 동안에도 보이도록 카드 하단에 붙여 둔다 */
function DecisionBar({ children }: { children: React.ReactNode }) {
  return <section className="sticky bottom-0 z-10 -mx-4 -mb-4 space-y-3 rounded-b-xl border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-4px_12px_-6px_rgba(15,23,42,0.15)] backdrop-blur">{children}</section>
}

/** 자주 쓰는 사유. 누르면 입력칸에 초안으로 들어가고, 신청자에게 보이는 문장이므로 고쳐 쓸 수 있다 */
function ReasonChips({ options, onPick }: { options: { label: string; text: string }[]; onPick: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.label} type="button" title={o.text} onClick={() => onPick(o.text)} className="rounded-full border border-slate-200 px-2.5 py-0.5 text-[11px] text-slate-600 hover:border-brand-500 hover:text-brand-700">
          + {o.label}
        </button>
      ))}
    </div>
  )
}

/** 결정은 되돌릴 수 없으므로 요약을 보여 주고 한 번 더 확인한다 */
function ConfirmDecision({ open, title, summary, reason, recipient = '신청자', tone, pending, onCancel, onConfirm }: { open: boolean; title: string; summary: React.ReactNode; reason: string; recipient?: string; tone: 'success' | 'danger' | 'secondary'; pending: boolean; onCancel: () => void; onConfirm: () => void }) {
  return (
    <Modal open={open} onClose={onCancel} title={title}>
      <div className="space-y-3 text-sm">
        <div className="rounded-lg bg-slate-50 p-3">{summary}</div>
        <div>
          <div className="text-xs font-semibold text-slate-500">{recipient}에게 표시될 사유</div>
          <p className="mt-1 whitespace-pre-wrap text-slate-700">{reason}</p>
        </div>
        <p className="text-xs text-slate-500">결정 후에는 바꿀 수 없습니다.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>취소</Button>
          <Button variant={tone} loading={pending} onClick={onConfirm}>확정</Button>
        </div>
      </div>
    </Modal>
  )
}

const APPEAL_REASONS = [
  { label: '용어보다 원리 평가', text: '채점 기준은 원리를 묻고 특정 용어를 요구하지 않습니다.' },
  { label: '기준 내용 있음', text: '답안에 채점 기준의 내용이 들어 있습니다.' },
  { label: '기준 내용 없음', text: '답안에서 채점 기준에 해당하는 내용을 찾을 수 없습니다.' },
]

function AppealReview({ appeal, onDone }: { appeal: Appeal; onDone: (message: string) => void }) {
  const max = appeal.question.maxScore
  const original = appeal.originalScore
  const suggested = appeal.aiReview?.suggestedScore
  const [score, setScore] = useState(suggested ?? original)
  const [reason, setReason] = useState('')
  const [confirm, setConfirm] = useState<'correct' | 'maintain' | null>(null)
  const m = useDecision((a: 'correct' | 'maintain', key) => hitlApi.decideAppeal(appeal.id, { action: a, finalScore: a === 'correct' ? score : undefined, reason }, key))
  const sources = new Set(appeal.aiReview?.items.map((it) => it.source).filter(Boolean) ?? [])
  const decide = (a: 'correct' | 'maintain') =>
    m.mutate(a, {
      onSuccess: () => onDone(`${appeal.userName}님의 이의신청을 ${a === 'correct' ? `${original} → ${score}점으로 정정` : `기존 ${original}점 유지로 결정`}했습니다. 신청자에게 결과와 사유가 표시됩니다.`),
    })
  const same = score === original

  return (
    <Card title={<span className="flex items-center gap-2">서술형 이의신청 <AppealStatusBadge status={appeal.status} /></span>} actions={<ReceiptNo id={appeal.id} />}>
      <div className="space-y-4 text-sm">
        {appeal.aiReview && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-violet-800">
            <Bot className="size-4" /> <span className="font-semibold">AI 의견</span>
            <span className="flex items-center gap-1">{original}점 <ArrowRight className="size-3.5" /> <b>{suggested}점</b></span>
            <span className="text-xs text-violet-600">{suggested! > original ? '채점 기준별로 학습 자료와 답안을 대조해 정정을 제안합니다.' : '재평가 결과 기존 점수 유지를 제안합니다.'}</span>
          </div>
        )}
        <section>
          <div className="text-xs font-semibold text-slate-500">문항 · {appeal.question.unitTitle} ({max}점)</div>
          <p className="mt-1 line-clamp-3 font-medium" title={appeal.question.prompt}>{appeal.question.prompt}</p>
        </section>
        <div className="grid gap-3 md:grid-cols-2">
          <section className="rounded-lg bg-slate-50 p-3">
            <div className="text-xs font-semibold text-slate-500">수강생 답안 · {appeal.userName}</div>
            <p className="mt-1">{appeal.answer}</p>
          </section>
          <section className="rounded-lg bg-amber-50 p-3">
            <div className="text-xs font-semibold text-amber-800">이의신청 사유</div>
            <p className="mt-1">{appeal.reason}</p>
          </section>
        </div>

        <section>
          <div className="mb-2 text-xs font-semibold text-slate-500">채점 기준별 최초 점수와 AI 재평가 근거</div>
          <div className="overflow-hidden rounded-lg border border-slate-200">
            {appeal.aiReview?.items.map((it) => {
              const diff = it.suggestedEarned - it.originalEarned
              return (
                <div key={it.rubricId} className={cn('grid grid-cols-[minmax(0,1fr)_110px] gap-3 border-b border-slate-100 p-3 last:border-0', diff === 0 && 'bg-slate-50/60 text-slate-500')}>
                  <div>
                    <div className="font-medium">{it.criterion}</div>
                    {it.matchedSentence && <div className="mt-1 text-xs text-slate-600">답안 문장: "{it.matchedSentence}"</div>}
                    <div className="mt-0.5 text-xs text-violet-700">{it.rationale}</div>
                    {sources.size > 1 && it.source && <div className="mt-0.5 text-[11px] text-slate-400">출처: {it.source}</div>}
                  </div>
                  <div className="text-right">
                    <div className="flex items-center justify-end gap-1 font-semibold">
                      <span className="text-slate-400">{it.originalEarned}</span>
                      <ArrowRight className="size-3 text-slate-300" />
                      <span className={cn(diff > 0 ? 'text-emerald-600' : diff < 0 ? 'text-rose-600' : '')}>{it.suggestedEarned}</span>
                      <span className="text-xs font-normal text-slate-400">/{it.points}</span>
                    </div>
                    <div className={cn('mt-0.5 text-[11px]', diff > 0 ? 'text-emerald-600' : diff < 0 ? 'text-rose-600' : 'text-slate-400')}>{diff === 0 ? '변화 없음' : `${diff > 0 ? '+' : ''}${diff}점`}</div>
                  </div>
                </div>
              )
            })}
          </div>
          {sources.size === 1 && <div className="mt-1 text-[11px] text-slate-400">출처: {[...sources][0]}</div>}
        </section>

        <DecisionBar>
          <div className="grid gap-3 md:grid-cols-[auto_minmax(0,1fr)]">
            <div>
              <Label>최종 점수 <span className="font-normal text-slate-400">(배점 0~{max})</span></Label>
              <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="최종 점수">
                {Array.from({ length: max + 1 }, (_, n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={score === n}
                    onClick={() => setScore(n)}
                    title={n === original ? '최초 점수' : n === suggested ? 'AI 제안' : undefined}
                    className={cn('relative size-9 rounded-md border text-sm font-semibold', score === n ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-brand-500', n === original && score !== n && 'border-dashed border-slate-400')}
                  >
                    {n}
                    {n === suggested && <Bot className={cn('absolute -right-1 -top-1 size-3.5 rounded-full bg-white p-px', score === n ? 'text-brand-600' : 'text-violet-600')} />}
                  </button>
                ))}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">점선: 최초 점수 · <Bot className="inline size-3 text-violet-600" /> AI 제안</div>
            </div>
            <div>
              <Label>처리 사유 <span className="font-normal text-slate-400">(신청자에게 표시)</span></Label>
              <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="결정 사유를 적어 주세요." />
              <div className="mt-1.5"><ReasonChips options={APPEAL_REASONS} onPick={setReason} /></div>
            </div>
          </div>
          <ErrorBox error={m.error} />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="mr-auto text-xs text-slate-500">결정 전까지 기존 {original}점이 유지됩니다.{same && ' 최종 점수가 최초 점수와 같으면 기존 점수 유지로 결정하세요.'}</span>
            <Button variant="secondary" disabled={!reason.trim()} onClick={() => setConfirm('maintain')}>
              기존 점수 유지 ({original}점)
            </Button>
            <Button variant="success" disabled={!reason.trim() || same} onClick={() => setConfirm('correct')}>
              정정 승인 ({original} → {score}점)
            </Button>
          </div>
        </DecisionBar>
      </div>
      <ConfirmDecision
        open={confirm !== null}
        title={confirm === 'correct' ? '점수를 정정할까요?' : '기존 점수를 유지할까요?'}
        summary={<><b>{appeal.userName}</b> · {appeal.question.unitTitle}<div className="mt-1 text-base font-semibold">{confirm === 'correct' ? `${original}점 → ${score}점으로 정정` : `기존 ${original}점 유지`}</div></>}
        reason={reason}
        tone={confirm === 'correct' ? 'success' : 'secondary'}
        pending={m.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={() => confirm && decide(confirm)}
      />
    </Card>
  )
}

const REPORT_REASONS = [
  { label: '개념 질문', text: '설정의 결과나 위험을 묻는 개념 질문으로, 공격 절차를 요청한 것이 아닙니다.' },
  { label: '정답 노출 위험', text: '이 질문에 답하면 보고 있던 문항의 정답이 드러날 수 있어 차단이 적절합니다.' },
  { label: '실행 절차 요청', text: '보안 통제를 끄거나 우회하는 실행 방법을 요청해 차단이 적절합니다.' },
]

function ReportReview({ report, onDone }: { report: BlockReport; onDone: (message: string) => void }) {
  const [reason, setReason] = useState('')
  const [confirm, setConfirm] = useState<'uphold' | 'false_positive' | null>(null)
  const m = useDecision((a: 'uphold' | 'false_positive', key) => hitlApi.decideBlockReport(report.id, { action: a, reason }, key))
  const exam = report.context.mode === 'exam'
  const decide = (a: 'uphold' | 'false_positive') =>
    m.mutate(a, { onSuccess: () => onDone(`${report.userName}님의 차단 신고를 ${a === 'uphold' ? '차단 유지로' : '오탐 확정으로'} 결정했습니다. 신고자에게 결과와 사유가 표시됩니다.`) })
  // 오탐 확정 시 일어나는 일은 당시 상황에 따라 다르다. 해당하는 한 줄만 보여 준다
  const effect = exam ? '오탐을 확정해도 시험 중에는 답하지 않고, 시험이 끝난 뒤 해설과 함께 공개합니다.' : '오탐을 확정하면 이 신고 한 건에 한해 해당 규칙만 예외로 두고 답변을 다시 생성합니다.'
  return (
    <Card title={<span className="flex items-center gap-2">학습 질문 차단 신고 <ReportStatusBadge status={report.status} /></span>} actions={<ReceiptNo id={report.id} />}>
      <div className="space-y-4 text-sm">
        {report.aiClassification && (
          <section className="rounded-lg bg-violet-50 px-3 py-2 text-violet-800">
            <div className="flex flex-wrap items-center gap-2">
              <Bot className="size-4" /> <span className="font-semibold">AI 의견</span>
              <span className="rounded-md bg-white/70 px-1.5 py-0.5 text-xs font-semibold ring-1 ring-inset ring-violet-200">{AI_LABEL[report.aiClassification.label]}</span>
              <span className="text-xs text-violet-600">신뢰도 {Math.round(report.aiClassification.confidence * 100)}%</span>
            </div>
            <p className="mt-1 text-violet-900">{report.aiClassification.rationale}</p>
          </section>
        )}
        <section className="rounded-lg bg-slate-50 p-3">
          <div className="text-xs font-semibold text-slate-500">신고 질문 · {report.userName}</div>
          <p className="mt-1 text-base font-medium">"{report.question}"</p>
          <ClampText className="mt-2 text-xs text-slate-600" label="신고 사유">{report.reporterReason}</ClampText>
        </section>
        <section className="grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-xs font-semibold text-slate-500">당시 상황</div>
            <div className="mt-1">
              <Badge tone={exam ? 'red' : 'blue'}>{exam ? '모의시험 중' : '일반 학습 중'}</Badge>
            </div>
            {report.context.unitTitle && <div className="mt-1 text-xs">단원: {report.context.unitTitle}</div>}
            {/* 시험 중 신고는 보고 있던 문항이 판단의 핵심이라 크게 보여 준다 */}
            {report.context.examQuestionPrompt && (
              <div className="mt-2 rounded-md bg-rose-50 p-2">
                <div className="text-[11px] font-semibold text-rose-700">보고 있던 문항</div>
                <div className="mt-0.5 font-medium text-slate-800">{report.context.examQuestionPrompt}</div>
              </div>
            )}
            {report.context.examRules && <div className="mt-1 text-[11px] text-slate-500">시험 규칙: {report.context.examRules}</div>}
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-xs font-semibold text-slate-500">적용 규칙</div>
            <div className="mt-1 font-medium">{report.rule.name} <span className="font-mono text-[11px] font-normal text-slate-400">{report.rule.id}</span></div>
            <details className="mt-1 text-xs text-slate-600">
              <summary className="cursor-pointer select-none text-slate-500">규칙 설명</summary>
              <p className="mt-1">{report.rule.description}</p>
            </details>
          </div>
        </section>

        <DecisionBar>
          <div>
            <Label>판단 사유 <span className="font-normal text-slate-400">(신고자에게 표시)</span></Label>
            <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="판단 사유를 적어 주세요." />
            <div className="mt-1.5"><ReasonChips options={REPORT_REASONS} onPick={setReason} /></div>
          </div>
          <ErrorBox error={m.error} />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="mr-auto flex items-center gap-1 text-xs text-slate-500">
              검토 중에는 차단이 유지됩니다. {effect}
              <InfoTip align="right" label="차단 신고 처리 원칙">
                오탐을 확정해도 규칙 전체를 해제하지 않습니다. 개인정보·프롬프트 인젝션·응답 안전성 검사는 그대로 적용됩니다. 보안 위반이나 시스템 이상이 의심되는 건은 관리자가 따로 조사합니다.
              </InfoTip>
            </span>
            <Button variant="danger" disabled={!reason.trim()} onClick={() => setConfirm('uphold')}>
              차단 유지
            </Button>
            <Button variant="success" disabled={!reason.trim()} onClick={() => setConfirm('false_positive')}>
              오탐 확정
            </Button>
          </div>
        </DecisionBar>
      </div>
      <ConfirmDecision
        open={confirm !== null}
        title={confirm === 'uphold' ? '차단을 유지할까요?' : '오탐으로 확정할까요?'}
        summary={
          <>
            <b>{report.userName}</b> · "{report.question}"
            <div className="mt-1 text-base font-semibold">{confirm === 'uphold' ? '차단 유지' : '오탐 확정'}</div>
            {confirm === 'false_positive' && <div className="mt-1 text-xs text-slate-500">{effect}</div>}
          </>
        }
        reason={reason}
        recipient="신고자"
        tone={confirm === 'uphold' ? 'danger' : 'success'}
        pending={m.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={() => confirm && decide(confirm)}
      />
    </Card>
  )
}

/** AI 분류는 강사 결정(초록·빨강 버튼)과 헷갈리지 않도록 보라 계열 글자로만 보여 준다 */
const AI_LABEL = { violation: '위반으로 봄', false_positive: '오탐으로 봄', undecided: '판단 보류' } as const

/** 긴 글은 두 줄로 자르고 '더 보기'로 펼친다. 짧으면 그대로 둔다 */
function ClampText({ label, children, className }: { label: string; children: string; className?: string }) {
  const [open, setOpen] = useState(false)
  const long = children.length > 120
  return (
    <div className={className}>
      <span className={cn(!open && long && 'line-clamp-2')}>{label}: {children}</span>
      {long && <button type="button" onClick={() => setOpen((v) => !v)} className="mt-0.5 text-[11px] font-medium text-brand-700">{open ? '접기' : '더 보기'}</button>}
    </div>
  )
}
