import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Bot, Check, GitCompare, GraduationCap, ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import { hitlApi } from '@/api/endpoints'
import type { Appeal, BlockReport } from '@/api/types'
import { AppealStatusBadge, ReportStatusBadge } from '@/components/status'
import { Card, cn, Empty, Modal, PageHeader, ReceiptNo, Spinner, Stat, Table, Tabs, Td } from '@/components/ui'
import { dateTime, pct } from '@/lib/format'
import { useAuth } from '@/stores/auth'

type Row =
  | { kind: 'appeal'; id: string; at: string; aiAgrees: boolean | null; item: Appeal }
  | { kind: 'report'; id: string; at: string; aiAgrees: boolean | null; item: BlockReport }

/** AI 의견과 강사 결정이 같은지. 이의신청은 제안 점수 = 최종 점수, 신고는 위반↔차단 유지·오탐↔오탐 확정. 보류는 불일치로 센다 */
function appealAgrees(a: Appeal) {
  return a.aiReview ? a.aiReview.suggestedScore === a.decision!.decisionScore : null
}
function reportAgrees(r: BlockReport) {
  if (!r.aiClassification) return null
  const ai = r.aiClassification.label
  return (ai === 'violation' && r.decision!.action === 'uphold') || (ai === 'false_positive' && r.decision!.action === 'false_positive')
}

export function HistoryPage() {
  const user = useAuth((s) => s.user)!
  const appeals = useQuery({ queryKey: ['hitl', 'appeals', 'done'], queryFn: () => hitlApi.appeals('done') })
  const reports = useQuery({ queryKey: ['hitl', 'reports', 'done'], queryFn: () => hitlApi.blockReports('done') })
  const [filter, setFilter] = useState<'all' | 'appeal' | 'report'>('all')
  const [open, setOpen] = useState<Row | null>(null)
  if (appeals.isLoading || reports.isLoading) return <Spinner />

  const mine: Row[] = [
    ...(appeals.data ?? []).filter((a) => a.decision?.decidedBy === user.id).map((a): Row => ({ kind: 'appeal', id: a.id, at: a.decision!.decidedAt, aiAgrees: appealAgrees(a), item: a })),
    ...(reports.data ?? []).filter((r) => r.decision?.decidedBy === user.id).map((r): Row => ({ kind: 'report', id: r.id, at: r.decision!.decidedAt, aiAgrees: reportAgrees(r), item: r })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  const rows = mine.filter((r) => filter === 'all' || r.kind === filter)

  // 본인 요약 (6장 (3) 계산 기준과 같은 방식). 분모가 0이면 N/A
  const myAppeals = mine.filter((r): r is Extract<Row, { kind: 'appeal' }> => r.kind === 'appeal')
  const corrected = myAppeals.filter((r) => r.item.decision!.decisionScore !== r.item.originalScore).length
  const judged = mine.filter((r) => r.aiAgrees !== null)
  const agreed = judged.filter((r) => r.aiAgrees).length

  return (
    <>
      <PageHeader title="본인 처리 이력" desc="내가 결정한 이의신청과 차단 신고입니다." info="AI 의견과 같은 결정: 이의신청은 AI 제안 점수와 최종 점수가 같을 때, 차단 신고는 AI가 위반으로 본 건을 차단 유지하거나 오탐으로 본 건을 오탐 확정했을 때입니다. AI가 판단을 보류한 건은 다른 결정으로 셉니다." />
      <div className="grid gap-3 md:grid-cols-3">
        <Stat label="처리한 요청" value={mine.length} sub={`이의신청 ${myAppeals.length} · 차단 신고 ${mine.length - myAppeals.length}`} />
        <Stat label="성적 정정 비율" value={myAppeals.length ? pct(corrected / myAppeals.length) : 'N/A'} sub={myAppeals.length ? `이의신청 ${myAppeals.length}건 중 ${corrected}건 정정` : '처리한 이의신청 없음'} />
        <Stat label="AI 의견과 같은 결정" value={judged.length ? pct(agreed / judged.length) : 'N/A'} sub={judged.length ? `${judged.length}건 중 ${agreed}건` : 'AI 의견이 있는 요청 없음'} />
      </div>

      <Card className="mt-4" bodyClassName="p-0">
        <div className="px-4 pt-2">
          <Tabs
            value={filter}
            onChange={setFilter}
            items={[
              { value: 'all', label: `전체 (${mine.length})` },
              { value: 'appeal', label: `평가 (${myAppeals.length})` },
              { value: 'report', label: `가드레일 (${mine.length - myAppeals.length})` },
            ]}
          />
        </div>
        {rows.length ? (
          <Table head={['구분', '신청자', '내용', '결과', 'AI 의견', '사유', '처리 시각']}>
            {rows.map((r) => (
              <tr key={r.id} onClick={() => setOpen(r)} className="cursor-pointer hover:bg-slate-50">
                <Td className="whitespace-nowrap">
                  <span className="flex items-center gap-1 text-xs text-slate-600">
                    {r.kind === 'appeal' ? <><GraduationCap className="size-3.5" /> 평가</> : <><ShieldAlert className="size-3.5" /> 가드레일</>}
                  </span>
                </Td>
                <Td className="whitespace-nowrap">{r.item.userName}</Td>
                <Td className="max-w-xs">
                  <div className="truncate">{r.kind === 'appeal' ? r.item.question.prompt : `"${r.item.question}"`}</div>
                  <ReceiptNo id={r.id} />
                </Td>
                <Td className="whitespace-nowrap">
                  {r.kind === 'appeal' ? <AppealStatusBadge status={r.item.status} /> : <ReportStatusBadge status={r.item.status} />}
                  {r.kind === 'appeal' && (
                    <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                      {r.item.originalScore} <ArrowRight className="size-3" /> {r.item.decision!.decisionScore}점
                    </div>
                  )}
                </Td>
                <Td className="whitespace-nowrap">
                  {r.aiAgrees === null ? (
                    <span className="text-xs text-slate-300">-</span>
                  ) : r.aiAgrees ? (
                    <span className="flex items-center gap-1 text-xs text-emerald-700" title="AI 의견과 같은 결정"><Check className="size-3.5" /> 같음</span>
                  ) : (
                    <span className="flex items-center gap-1 text-xs text-amber-700" title="AI 의견과 다른 결정"><GitCompare className="size-3.5" /> 다름</span>
                  )}
                </Td>
                <Td className="max-w-xs text-xs text-slate-600"><span className="line-clamp-2">{r.item.decision!.reason}</span></Td>
                <Td className="whitespace-nowrap text-xs text-slate-500">{dateTime(r.at)}</Td>
              </tr>
            ))}
          </Table>
        ) : (
          <div className="p-4"><Empty>처리한 요청이 없습니다.</Empty></div>
        )}
      </Card>
      <DetailModal row={open} onClose={() => setOpen(null)} />
    </>
  )
}

/** 결정 당시 근거를 읽기 전용으로 다시 본다 */
function DetailModal({ row, onClose }: { row: Row | null; onClose: () => void }) {
  return (
    <Modal open={!!row} onClose={onClose} title={row?.kind === 'appeal' ? '서술형 이의신청 처리 내역' : '차단 신고 처리 내역'} width="max-w-2xl">
      {row && (
        <div className="max-h-[70vh] space-y-3 overflow-y-auto text-sm">
          {row.kind === 'appeal' ? (
            <>
              <p className="font-medium">{row.item.question.prompt}</p>
              <div className="grid gap-3 md:grid-cols-2">
                <Block title={`수강생 답안 · ${row.item.userName}`}>{row.item.answer}</Block>
                <Block title="이의신청 사유" tone="amber">{row.item.reason}</Block>
              </div>
              {row.item.aiReview && (
                <Block title={<span className="flex items-center gap-1"><Bot className="size-3.5" /> AI 의견 {row.item.originalScore} → {row.item.aiReview.suggestedScore}점</span>} tone="violet">
                  <ul className="space-y-1 text-xs">
                    {row.item.aiReview.items.map((it) => (
                      <li key={it.rubricId}>· {it.criterion} <b>{it.originalEarned} → {it.suggestedEarned}/{it.points}</b> — {it.rationale}</li>
                    ))}
                  </ul>
                </Block>
              )}
              <Block title={`내 결정 · ${row.item.originalScore} → ${row.item.decision!.decisionScore}점`} tone="green">{row.item.decision!.reason}</Block>
            </>
          ) : (
            <>
              <p className="font-medium">"{row.item.question}"</p>
              <Block title={`신고 사유 · ${row.item.userName}`}>{row.item.reporterReason}</Block>
              <Block title="당시 상황과 적용 규칙">
                {row.item.context.mode === 'exam' ? '모의시험 중' : '일반 학습 중'}
                {row.item.context.unitTitle && ` · ${row.item.context.unitTitle}`} · {row.item.rule.name}
                {row.item.context.examQuestionPrompt && <div className="mt-1 text-xs">보고 있던 문항: {row.item.context.examQuestionPrompt}</div>}
              </Block>
              {row.item.aiClassification && (
                <Block title={<span className="flex items-center gap-1"><Bot className="size-3.5" /> AI 의견</span>} tone="violet">{row.item.aiClassification.rationale}</Block>
              )}
              <Block title={`내 결정 · ${row.item.decision!.action === 'uphold' ? '차단 유지' : '오탐 확정'}`} tone="green">{row.item.decision!.reason}</Block>
            </>
          )}
          <div className="text-[11px] text-slate-400">{dateTime(row.at)} · <ReceiptNo id={row.id} /></div>
        </div>
      )}
    </Modal>
  )
}

function Block({ title, tone = 'slate', children }: { title: React.ReactNode; tone?: 'slate' | 'amber' | 'violet' | 'green'; children: React.ReactNode }) {
  const bg = { slate: 'bg-slate-50', amber: 'bg-amber-50', violet: 'bg-violet-50', green: 'bg-emerald-50' }[tone]
  return (
    <section className={cn('rounded-lg p-3', bg)}>
      <div className="text-xs font-semibold text-slate-500">{title}</div>
      <div className="mt-1 text-slate-700">{children}</div>
    </section>
  )
}
