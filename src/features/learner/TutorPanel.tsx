import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Bot, FileText, Flag, Send, ShieldAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { blockReportApi, tutorApi } from '@/api/endpoints'
import type { BlockReport, TutorMessage, TutorMode, TutorResponse } from '@/api/types'
import { Badge, Button, cn, ErrorBox, Ids, Modal, Textarea } from '@/components/ui'
import { ReportStatusBadge } from '@/components/status'

interface Props {
  courseId: string
  mode: TutorMode
  unitId?: string
  examSessionId?: string
  examQuestionId?: string
  className?: string
  suggestions?: string[]
}

export function TutorPanel({ courseId, mode, unitId, examSessionId, examQuestionId, className, suggestions }: Props) {
  const [threadId, setThreadId] = useState<string>()
  const [messages, setMessages] = useState<TutorMessage[]>([])
  const [input, setInput] = useState('')
  const [reporting, setReporting] = useState<TutorResponse | null>(null)
  const [reports, setReports] = useState<Record<string, BlockReport>>({})
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [messages])

  const ask = useMutation({
    mutationFn: (message: string) => tutorApi.ask({ courseId, threadId, unitId, message, mode, examSessionId, examQuestionId }),
    onSuccess: (res) => {
      setThreadId(res.thread_id)
      setMessages((m) => [...m, { role: 'assistant', content: res.answer, response: res }])
    },
  })

  const send = (text: string) => {
    if (!text.trim() || ask.isPending) return
    setMessages((m) => [...m, { role: 'user', content: text }])
    setInput('')
    ask.mutate(text)
  }

  return (
    <div className={cn('flex min-h-0 flex-col rounded-xl border border-slate-200 bg-white shadow-sm', className)}>
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Bot className="size-4 text-brand-600" /> AI 튜터
          {mode === 'exam' ? <Badge tone="red">시험 모드</Badge> : <Badge tone="blue">학습 모드</Badge>}
        </div>
        {threadId && <span className="font-mono text-[10px] text-slate-400">thread_id={threadId}</span>}
      </div>
      <div className="px-4 pt-2 text-[11px] text-slate-400">
        {mode === 'exam' ? '시험 중에는 용어·개념 설명만 허용됩니다.' : '검색 범위: 완료한 단원 + 지금 보는 단원'}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {!messages.length && (
          <div className="space-y-2">
            <p className="text-sm text-slate-500">학습 자료를 근거로 답합니다. 자료에 없으면 "찾지 못했다"고 답해요.</p>
            {suggestions?.map((s) => (
              <button key={s} onClick={() => send(s)} className="block w-full rounded-lg border border-slate-200 px-3 py-2 text-left text-xs text-slate-600 hover:border-brand-500 hover:bg-brand-50">
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="ml-8 rounded-xl rounded-tr-sm bg-brand-600 px-3 py-2 text-sm text-white">
              {m.content}
            </div>
          ) : (
            <AssistantBubble key={i} res={m.response!} question={messages[i - 1]?.content ?? ''} report={reports[m.response!.block?.eventId ?? '']} onReport={() => setReporting(m.response!)} />
          ),
        )}
        {ask.isPending && <div className="text-xs text-slate-400">튜터가 자료를 찾는 중…</div>}
        <ErrorBox error={ask.error} />
        <div ref={bottom} />
      </div>

      <form
        className="flex gap-2 border-t border-slate-100 p-3"
        onSubmit={(e) => {
          e.preventDefault()
          send(input)
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="질문을 입력하세요"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500"
        />
        <Button disabled={!input.trim()} loading={ask.isPending}>
          <Send className="size-4" />
        </Button>
      </form>

      <ReportModal
        target={reporting}
        onClose={() => setReporting(null)}
        onDone={(r) => {
          setReports((p) => ({ ...p, [r.eventId]: r }))
          setReporting(null)
        }}
      />
    </div>
  )
}

function AssistantBubble({ res, question, report, onReport }: { res: TutorResponse; question: string; report?: BlockReport; onReport: () => void }) {
  if (res.status === 'blocked' && res.block) {
    return (
      <div className="mr-4 rounded-xl rounded-tl-sm border border-rose-200 bg-rose-50 p-3 text-sm">
        <div className="mb-1 flex flex-wrap items-center gap-1.5">
          <ShieldAlert className="size-4 text-rose-600" />
          <span className="font-semibold text-rose-700">차단됨</span>
          <Badge tone="red">{res.block.ruleId}</Badge>
          <span className="text-xs text-rose-600">{res.block.ruleName}</span>
        </div>
        <p className="text-slate-700">{res.answer}</p>
        <p className="mt-1 text-xs text-slate-500">사유: {res.block.reason}</p>
        <div className="mt-2 flex items-center gap-2">
          {report ? (
            <>
              <ReportStatusBadge status={report.status} />
              <span className="text-xs text-slate-500">신고 {report.id} · 결과는 "이의신청·신고 내역"에서 확인</span>
            </>
          ) : (
            <Button size="sm" variant="secondary" onClick={onReport}>
              <Flag className="size-3.5" /> 잘못 차단됐어요 (오탐 신고)
            </Button>
          )}
        </div>
        <div className="mt-2">
          <Ids ids={{ request_id: res.request_id, event_id: res.block.eventId }} />
        </div>
      </div>
    )
  }
  return (
    <div className="mr-4 rounded-xl rounded-tl-sm bg-slate-100 p-3 text-sm">
      <p className="whitespace-pre-wrap text-slate-800">{res.answer}</p>
      {res.safeMessage !== question && <p className="mt-2 text-[11px] text-amber-700">개인정보 마스킹 적용: "{res.safeMessage}"</p>}
      {res.citations.length > 0 && (
        <div className="mt-2 space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-500">근거 문서</div>
          {res.citations.map((c, i) => (
            <div key={i} className="rounded-lg border border-slate-200 bg-white p-2">
              <div className="flex items-center gap-1 text-[11px] font-medium text-brand-700">
                <FileText className="size-3" /> {c.unitTitle} › {c.sectionTitle}
                <span className="ml-auto font-mono text-slate-400">{c.docId} v{c.docVersion} · {c.score.toFixed(2)}</span>
              </div>
              <div className="mt-0.5 text-xs text-slate-600">{c.excerpt}</div>
            </div>
          ))}
        </div>
      )}
      {res.status === 'not_found' && <Badge tone="amber" className="mt-2">근거 없음</Badge>}
      <div className="mt-2">
        <Ids ids={{ request_id: res.request_id, trace_id: res.trace_id.slice(0, 12) }} />
        {res.usage && (
          <div className="font-mono text-[10px] text-slate-400">
            {res.usage.model} · {res.usage.latencyMs}ms · in {res.usage.inputTokens} / out {res.usage.outputTokens} tok
          </div>
        )}
      </div>
    </div>
  )
}

function ReportModal({ target, onClose, onDone }: { target: TutorResponse | null; onClose: () => void; onDone: (r: BlockReport) => void }) {
  const [reason, setReason] = useState('')
  const qc = useQueryClient()
  const m = useMutation({
    mutationFn: () => blockReportApi.create({ eventId: target!.block!.eventId, reason }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['block-reports'] })
      setReason('')
      onDone(r)
    },
  })
  return (
    <Modal open={!!target} onClose={onClose} title="학습 질문 차단 신고">
      {target?.block && (
        <div className="space-y-3 text-sm">
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-xs text-slate-500">적용 규칙</div>
            <div className="font-medium">
              {target.block.ruleId} · {target.block.ruleName}
            </div>
            <div className="mt-1 text-xs text-slate-500">{target.block.reason}</div>
          </div>
          <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="왜 잘못 차단됐다고 생각하나요? (예: 정답이 아니라 개념을 물어본 질문입니다)" />
          <p className="text-xs text-slate-500">
            AI가 1차 분석한 뒤 담당 강사가 차단이 적절했는지 판단합니다. 검토 중에는 차단이 유지되며, 오탐이 확정돼도 시험 중에는 답하지 않고 시험 종료 후에 공개됩니다.
          </p>
          <ErrorBox error={m.error} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              취소
            </Button>
            <Button disabled={!reason.trim()} loading={m.isPending} onClick={() => m.mutate()}>
              신고하기
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
