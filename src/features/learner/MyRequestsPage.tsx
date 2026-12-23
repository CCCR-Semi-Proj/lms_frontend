import { useQuery } from '@tanstack/react-query'
import { BookOpen, Bot, CheckCircle2, ChevronRight, MonitorCheck, Send, UserRound } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { appealApi, blockReportApi } from '@/api/endpoints'
import type { Appeal, BlockReport, RerunState } from '@/api/types'
import { AiLabelBadge, ReportStatusBadge } from '@/components/status'
import { Badge, cn, Modal, PageHeader, ReceiptNo, Spinner, Tabs } from '@/components/ui'
import { dateTime } from '@/lib/format'
import { useAuth } from '@/stores/auth'
import { AppealStatus } from './QuizPage'
import { isDecidedAppeal, isDecidedReport, markSeen, readSeen } from './requestSeen'

/** 신청 → AI 분석 → 강사 검토 → 결과. 지금 어느 단계에서 기다리는지 보여 준다 */
const STEPS = [
  { label: '신청', icon: Send },
  { label: 'AI 분석', icon: Bot },
  { label: '강사 검토', icon: UserRound },
  { label: '결과', icon: CheckCircle2 },
] as const

function stepOf(status: string, decided: boolean) {
  if (decided) return 3
  return status === 'ai_reviewing' ? 1 : 2
}

function Steps({ current }: { current: number }) {
  return (
    <ol className="flex items-center gap-1 text-[11px]" aria-label="처리 단계">
      {STEPS.map((s, i) => (
        <li key={s.label} className="flex items-center gap-1" aria-current={i === current ? 'step' : undefined}>
          <span className={cn('flex items-center gap-1 rounded-full px-2 py-0.5', i < current ? 'text-emerald-600' : i === current ? 'bg-brand-50 font-semibold text-brand-700' : 'text-slate-300')}>
            <s.icon className="size-3.5" /> {s.label}
          </span>
          {i < STEPS.length - 1 && <span className={cn('h-px w-4', i < current ? 'bg-emerald-300' : 'bg-slate-200')} />}
        </li>
      ))}
    </ol>
  )
}

const NewBadge = () => <Badge tone="red">새 결과</Badge>

/** 새 결과 → 진행 중 → 지난 결과 순, 같은 그룹은 최신순 */
function sortRequests<T extends { id: string; createdAt: string }>(list: T[], decided: (x: T) => boolean, fresh: ReadonlySet<string>) {
  const rank = (x: T) => (fresh.has(x.id) ? 0 : decided(x) ? 2 : 1)
  return [...list].sort((a, b) => rank(a) - rank(b) || b.createdAt.localeCompare(a.createdAt))
}

export function MyRequestsPage() {
  const user = useAuth((s) => s.user)!
  const [tab, setTab] = useState<'appeal' | 'report'>('appeal')
  const appeals = useQuery({ queryKey: ['appeals'], queryFn: appealApi.mine, refetchInterval: 10_000 })
  const reports = useQuery({ queryKey: ['block-reports'], queryFn: blockReportApi.mine, refetchInterval: 10_000 })
  const [openId, setOpenId] = useState<string | null>(null)
  // 결과는 상세를 열었을 때 확인한 것으로 기록한다. 목록에서 결과 한 줄만 본 건은 '새 결과'로 남는다
  const [, bump] = useState(0)
  const seen = readSeen(user.id)
  const fresh: ReadonlySet<string> = new Set(
    [...(appeals.data?.filter(isDecidedAppeal) ?? []), ...(reports.data?.filter(isDecidedReport) ?? [])].map((x) => x.id).filter((id) => !seen.has(id)),
  )
  const open = (id: string) => {
    setOpenId(id)
    if (fresh.has(id)) {
      markSeen(user.id, [id])
      bump((n) => n + 1)
    }
  }
  const openAppeal = appeals.data?.find((a) => a.id === openId)
  const openReport = reports.data?.find((r) => r.id === openId)

  const freshAppeals = appeals.data?.filter((a) => fresh.has(a.id)).length ?? 0
  const freshReports = reports.data?.filter((r) => fresh.has(r.id)).length ?? 0

  return (
    <>
      <PageHeader title="이의신청·신고 내역" desc="강사의 최종 판단과 사유를 확인합니다. 항목을 누르면 자세히 볼 수 있어요." />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'appeal', label: <span className="flex items-center gap-1.5">서술형 이의신청 ({appeals.data?.length ?? 0}){freshAppeals > 0 && <span className="size-2 rounded-full bg-rose-500" />}</span> },
          { value: 'report', label: <span className="flex items-center gap-1.5">차단 신고 ({reports.data?.length ?? 0}){freshReports > 0 && <span className="size-2 rounded-full bg-rose-500" />}</span> },
        ]}
      />
      <div className="mt-4 space-y-2">
        {tab === 'appeal' &&
          (appeals.isLoading ? <Spinner /> : appeals.data?.length ? sortRequests(appeals.data, isDecidedAppeal, fresh).map((a) => <AppealRow key={a.id} a={a} fresh={fresh.has(a.id)} onOpen={() => open(a.id)} />) : (
            <EmptyGuide>
              서술형 채점 결과가 납득되지 않으면 <b>단원 문제 풀기</b>의 채점 결과에서 이의신청할 수 있어요.
              <Link to="/quiz" className="mt-2 block font-medium text-brand-700">단원 문제 풀기로 이동 →</Link>
            </EmptyGuide>
          ))}
        {tab === 'report' &&
          (reports.isLoading ? <Spinner /> : reports.data?.length ? sortRequests(reports.data, isDecidedReport, fresh).map((r) => <ReportRow key={r.id} r={r} fresh={fresh.has(r.id)} onOpen={() => open(r.id)} />) : (
            <EmptyGuide>
              AI 튜터가 학습 질문을 잘못 막았다면 차단된 답변의 <b>잘못 차단됐어요</b> 버튼으로 신고할 수 있어요.
              <Link to="/learn" className="mt-2 block font-medium text-brand-700">학습하러 가기 →</Link>
            </EmptyGuide>
          ))}
      </div>

      <Modal open={!!(openAppeal || openReport)} onClose={() => setOpenId(null)} title={openAppeal ? '서술형 이의신청' : '학습 질문 차단 신고'} width="max-w-2xl">
        <div className="max-h-[70vh] overflow-y-auto pr-1">
          {openAppeal && <AppealDetail a={openAppeal} />}
          {openReport && <ReportDetail r={openReport} />}
        </div>
      </Modal>
    </>
  )
}

/** 목록의 한 줄: 무엇을 냈고, 지금 어떤 상태이고, 결과가 무엇인지 */
function SummaryRow({ fresh, title, status, result, meta, onOpen }: { fresh: boolean; title: string; status: React.ReactNode; result: React.ReactNode; meta: React.ReactNode; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn('flex w-full items-center gap-4 rounded-xl border bg-white px-4 py-3 text-left shadow-sm hover:border-brand-500', fresh ? 'border-rose-300 ring-2 ring-rose-100' : 'border-slate-200')}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {fresh && <NewBadge />}
          <span className="truncate font-medium text-slate-800">{title}</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {status}
          <span className="text-slate-700">{result}</span>
        </div>
      </div>
      <div className="shrink-0 text-right text-[11px] text-slate-400">{meta}</div>
      <ChevronRight className="size-4 shrink-0 text-slate-300" />
    </button>
  )
}

/** 현재 단계 하나만 아이콘+글자로 */
function StepLabel({ status, decided, label }: { status: string; decided: boolean; label?: string }) {
  const S = STEPS[stepOf(status, decided)]
  return (
    <span className={cn('flex items-center gap-1 font-medium', decided ? 'text-emerald-600' : 'text-brand-600')}>
      <S.icon className="size-3.5" /> {label ?? (decided ? '결과' : `${S.label} 중`)}
    </span>
  )
}

function AppealRow({ a, fresh, onOpen }: { a: Appeal; fresh: boolean; onOpen: () => void }) {
  const decided = isDecidedAppeal(a)
  const result = !decided
    ? `결정 전까지 기존 ${a.originalScore}점 유지`
    : a.status === 'corrected'
      ? `${a.originalScore}점 → ${a.decision?.decisionScore ?? a.finalScore}점 정정`
      : `기존 ${a.originalScore}점 유지`
  return (
    <SummaryRow
      fresh={fresh}
      title={a.question.prompt}
      status={<StepLabel status={a.status} decided={decided} label={decided ? (a.status === 'corrected' ? '점수 정정' : '점수 유지') : undefined} />}
      result={result}
      meta={dateTime(a.createdAt)}
      onOpen={onOpen}
    />
  )
}

function ReportRow({ r, fresh, onOpen }: { r: BlockReport; fresh: boolean; onOpen: () => void }) {
  const decided = isDecidedReport(r)
  const result = !decided ? '검토 중에는 차단이 유지됩니다' : r.status === 'upheld' ? '강사 사유를 확인하세요' : rerunState(r) === 'none' ? '' : RERUN_TEXT[rerunState(r) as Exclude<ReturnType<typeof rerunState>, 'none'>].line
  return (
    <SummaryRow
      fresh={fresh}
      title={`"${r.question}"`}
      status={<StepLabel status={r.status} decided={decided} label={decided ? (r.status === 'upheld' ? '차단 유지' : '오탐 확정') : undefined} />}
      result={result}
      meta={<span className="flex items-center justify-end gap-1">{r.context.mode === 'exam' ? <MonitorCheck className="size-3" /> : <BookOpen className="size-3" />}{r.context.mode === 'exam' ? '시험 중' : '학습 중'} · {dateTime(r.createdAt)}</span>}
      onOpen={onOpen}
    />
  )
}

function AppealDetail({ a }: { a: Appeal }) {
  return (
    <div className="space-y-3 text-sm">
      <Steps current={stepOf(a.status, isDecidedAppeal(a))} />
      <div>
        <div className="text-xs font-semibold text-slate-500">문항</div>
        <p className="mt-0.5 font-medium">{a.question.prompt}</p>
      </div>
      <AppealStatus appeal={a} />
      <div className="text-[11px] text-slate-400">신청 {dateTime(a.createdAt)}</div>
    </div>
  )
}

function EmptyGuide({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500">{children}</div>
}

function ReportDetail({ r }: { r: BlockReport }) {
  return (
    <>
      <div className="space-y-2 text-sm">
        <div className="flex items-start justify-between gap-2">
          <p className="text-base font-medium">"{r.question}"</p>
          <ReportStatusBadge status={r.status} />
        </div>
        <Steps current={stepOf(r.status, isDecidedReport(r))} />
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Badge tone={r.context.mode === 'exam' ? 'red' : 'blue'}>{r.context.mode === 'exam' ? '모의시험 중' : '학습 중'}</Badge>
          <span title={r.rule.id}>적용 규칙: {r.rule.name}</span>
          <span>· {dateTime(r.createdAt)}</span>
        </div>
        <div className="text-slate-600">신고 사유: {r.reporterReason}</div>
        {r.aiClassification && (
          <div className="flex items-start gap-2 text-xs text-slate-500">
            <span className="shrink-0 whitespace-nowrap"><AiLabelBadge label={r.aiClassification.label} /></span> <span>{r.aiClassification.rationale}</span>
          </div>
        )}
        {r.status === 'pending_instructor' && !r.decision && <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">담당 강사가 검토 중입니다. 검토 중에는 차단이 유지됩니다.</div>}
        {r.decision && (
          <div className={r.decision.action === 'false_positive' ? 'rounded-lg bg-emerald-50 p-3' : 'rounded-lg bg-rose-50 p-3'}>
            <div className="font-medium">{r.decision.action === 'false_positive' ? '오탐 확정' : '차단 유지'}</div>
            <div className="mt-1 text-xs text-slate-600">강사 사유: {r.decision.reason}</div>
            <div className="text-[11px] text-slate-400">{r.decision.decidedByName} · {dateTime(r.decision.decidedAt)}</div>
          </div>
        )}
        {r.regenerated && (
          <div className="rounded-lg border border-emerald-200 p-3">
            <div className="mb-1 text-xs font-semibold text-emerald-700">
              {r.context.mode === 'exam' ? '시험 종료 후 공개된 답변' : '다시 생성된 답변'} (이 신고 한 건에만 예외 적용)
            </div>
            <p className="whitespace-pre-wrap text-slate-700">{r.regenerated.answer}</p>
          </div>
        )}
        {r.decision && r.status === 'pending_instructor' && (
          <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">강사 결정을 반영하는 중입니다. 잠시 뒤 다시 확인하세요.</div>
        )}
        <RerunNotice r={r} />
        <ReceiptNo id={r.id} />
      </div>
    </>
  )
}

/**
 * 오탐 확정 뒤 답변 재생성 상태. 백엔드의 rerun 값(lms_backend#164)을 그대로 쓴다.
 * 값이 없는 응답(이전 버전 백엔드)에서는 exceptionConsumedAt·regenerated로 추론한다.
 */
export function rerunState(r: BlockReport): RerunState | 'none' | 'no_answer' {
  if (r.status !== 'false_positive' || r.decision?.action !== 'false_positive') return 'none'
  if (r.rerun) return r.rerun
  if (r.regenerated) return 'released'
  if (r.exceptionConsumedAt) return 'no_answer'
  return r.context.mode === 'exam' ? 'waiting_exam' : 'running'
}

/** 재생성 상태별 안내. tone은 배경색, line은 목록 요약 한 줄 */
const RERUN_TEXT: Record<Exclude<ReturnType<typeof rerunState>, 'none'>, { line: string; tone: 'slate' | 'amber' | 'rose'; body?: string; hint?: string }> = {
  released: { line: '다시 만든 답변 공개됨', tone: 'slate' },
  waiting_exam: { line: '시험이 끝나면 답변 공개', tone: 'slate', body: '모의시험 중에는 답하지 않습니다. 시험이 끝나면 답변을 다시 만들어 이곳에 공개합니다.' },
  running: { line: '답변 다시 만드는 중', tone: 'slate', body: '답변을 다시 만들고 있습니다. 잠시 뒤 다시 확인하세요.' },
  not_found: { line: '자료에서 근거를 찾지 못함', tone: 'amber', body: '답변을 다시 만들었지만 학습 자료에서 근거를 찾지 못했습니다.', hint: '튜터는 완료한 단원의 자료에서만 답합니다. 관련 단원을 학습한 뒤 다시 질문해 보세요.' },
  blocked: { line: '다른 안전 검사에 막힘', tone: 'amber', body: '답변을 다시 만들었지만 다른 안전 검사에 걸려 공개하지 않았습니다.', hint: '오탐 확정은 신고한 규칙 하나만 예외로 둡니다. 개인정보·응답 안전성 같은 다른 검사는 그대로 적용됩니다.' },
  failed: { line: '답변을 만들지 못함', tone: 'rose', body: '답변을 다시 만드는 중 문제가 생겨 완료하지 못했습니다.', hint: '자동으로 다시 시도하지 않습니다. 같은 질문을 다시 해 보거나 운영자에게 접수번호로 문의해 주세요.' },
  not_allowed: { line: '재생성 대상 아님', tone: 'slate', body: '오탐으로 확정됐지만, 이 규칙은 예외를 줄 수 없어 답변을 다시 만들지 않습니다.' },
  no_answer: { line: '공개할 답변 없음', tone: 'amber', body: '답변을 다시 만들었지만 공개할 수 있는 답변이 나오지 않았습니다.', hint: '주로 학습 자료에서 근거를 찾지 못한 경우입니다. 관련 단원을 학습한 뒤 다시 질문해 보세요.' },
}

function RerunNotice({ r }: { r: BlockReport }) {
  const state = rerunState(r)
  if (state === 'none') return null
  const t = RERUN_TEXT[state]
  if (!t.body) return null
  const cls = { slate: 'bg-slate-100 text-slate-600', amber: 'bg-amber-50 text-amber-800', rose: 'bg-rose-50 text-rose-800' }[t.tone]
  return (
    <div className={cn('rounded-lg p-3 text-xs', cls)}>
      {t.body}
      {t.hint && <span className="mt-1 block opacity-90">{t.hint}</span>}
    </div>
  )
}
