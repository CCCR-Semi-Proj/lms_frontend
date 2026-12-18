import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, CameraOff, CheckCircle2, Clock, ShieldCheck, Video } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { examApi } from '@/api/endpoints'
import type { ClientSeatState, ExamResult, ExamSession } from '@/api/types'
import { Badge, Button, Card, cn, ErrorBox, Ids, PageHeader, Spinner } from '@/components/ui'
import { TutorPanel } from './TutorPanel'
import { useCourseId } from './useCourseId'
import { useSeatReporter } from './useSeatReporter'

type CamStatus = 'idle' | 'ready' | 'denied' | 'virtual'

export function ExamPage() {
  const current = useQuery({ queryKey: ['exam-current'], queryFn: examApi.current })
  const [result, setResult] = useState<ExamResult | null>(null)
  if (current.isLoading) return <Spinner />
  if (result) return <ExamResultView result={result} onBack={() => setResult(null)} />
  if (current.data) return <ExamRunning session={current.data} onSubmitted={setResult} />
  return <ExamLobby />
}

/* ---------------- 시작 전: 카메라 안내·확인 ---------------- */

function useCamera() {
  const [status, setStatus] = useState<CamStatus>('idle')
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [error, setError] = useState<string>()
  const request = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240 } })
      setStream(s)
      setStatus('ready')
      setError(undefined)
    } catch (e) {
      setStatus('denied')
      setError((e as Error).name === 'NotAllowedError' ? '카메라 권한이 거부되었습니다.' : `카메라를 열 수 없습니다 (${(e as Error).name}).`)
    }
  }
  const stop = () => {
    stream?.getTracks().forEach((t) => t.stop())
    setStream(null)
    setStatus('idle')
  }
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream])
  return { status, setStatus, stream, error, request, stop }
}

function CameraPreview({ stream, className }: { stream: MediaStream | null; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  return stream ? (
    <video ref={ref} autoPlay muted playsInline className={cn('rounded-lg bg-black object-cover', className)} />
  ) : (
    <div className={cn('grid place-items-center rounded-lg bg-slate-800 text-xs text-slate-400', className)}>
      <span className="flex flex-col items-center gap-1">
        <Video className="size-5" /> 가상 카메라 (프로토타입)
      </span>
    </div>
  )
}

function ExamLobby() {
  const courseId = useCourseId()
  const cam = useCamera()
  const qc = useQueryClient()
  const start = useMutation({
    mutationFn: () =>
      examApi.start({
        courseId,
        camera: { ready: cam.status === 'ready' || cam.status === 'virtual', error: cam.status === 'denied' ? cam.error : undefined },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['exam-current'] }),
  })
  const ready = cam.status === 'ready' || cam.status === 'virtual'

  return (
    <>
      <PageHeader title="모의시험" desc="카메라를 켜야 응시할 수 있습니다." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={<span className="flex items-center gap-1.5"><ShieldCheck className="size-4" /> 시작 전 안내</span>}>
          <div className="space-y-3 text-sm text-slate-700">
            <div>
              <div className="font-semibold">무엇을 확인하나요?</div>
              <p className="text-slate-600">내 PC에서 사람 검출 모델(YOLO)이 지정한 좌석 영역에 사람이 있는지만 확인합니다. 본인 인증이나 집중도 평가에는 쓰지 않습니다.</p>
            </div>
            <div>
              <div className="font-semibold">서버로 무엇을 보내나요?</div>
              <p className="text-slate-600">
                영상은 내 PC에서만 처리하고 저장·전송하지 않습니다. 서버로는 <b>응시 세션 ID, 상태(있음·없음·카메라 오류), 모델 버전, FPS, 마지막 추론 시각, 전송 시각</b>만 보냅니다. 상태가 바뀔 때 즉시, 그리고 10초마다 한 번 보냅니다.
              </p>
            </div>
            <div>
              <div className="font-semibold">자리 비움은 어떻게 쓰이나요?</div>
              <p className="text-slate-600">10초 이상 자리를 비우면 관리자 관제 화면에 표시됩니다. 자동 감점에는 쓰지 않습니다.</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
              시험 중 AI 튜터는 용어·개념 설명만 허용합니다. 정답이나 문항이 직접 묻는 용어의 정의는 답하지 않으며, 잘못 차단되었다면 신고할 수 있습니다.
            </div>
          </div>
        </Card>

        <Card title={<span className="flex items-center gap-1.5"><Camera className="size-4" /> 카메라 확인</span>}>
          <div className="flex gap-4">
            {cam.status === 'ready' || cam.status === 'virtual' ? (
              <CameraPreview stream={cam.stream} className="h-40 w-56" />
            ) : (
              <div className="grid h-40 w-56 place-items-center rounded-lg bg-slate-100 text-slate-400">
                <CameraOff className="size-6" />
              </div>
            )}
            <div className="flex-1 space-y-2 text-sm">
              <div>
                상태:{' '}
                {cam.status === 'ready' ? <Badge tone="green">카메라 켜짐</Badge>
                  : cam.status === 'virtual' ? <Badge tone="violet">가상 카메라</Badge>
                  : cam.status === 'denied' ? <Badge tone="red">카메라 오류</Badge>
                  : <Badge>꺼짐</Badge>}
              </div>
              {cam.error && <p className="text-xs text-rose-600">{cam.error} 브라우저 설정에서 카메라 권한을 허용한 뒤 다시 시도하세요.</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={cam.request}>카메라 켜기</Button>
                <Button size="sm" variant="ghost" onClick={() => cam.setStatus('virtual')}>가상 카메라 사용</Button>
                {cam.status !== 'idle' && <Button size="sm" variant="ghost" onClick={cam.stop}>끄기</Button>}
              </div>
              <p className="text-[11px] text-slate-400">카메라가 없는 환경에서는 "가상 카메라"로 흐름만 확인할 수 있습니다. 카메라를 끈 채 시작을 누르면 서버가 거부하는 것도 확인할 수 있습니다.</p>
            </div>
          </div>
          <div className="mt-4 border-t border-slate-100 pt-4">
            <Button className="w-full" loading={start.isPending} onClick={() => start.mutate()} variant={ready ? 'primary' : 'secondary'}>
              시험 시작 {ready ? '' : '(카메라 꺼짐)'}
            </Button>
            <ErrorBox error={start.error} className="mt-2" />
          </div>
        </Card>
      </div>
    </>
  )
}

/* ---------------- 응시 중 ---------------- */

function Countdown({ endsAt }: { endsAt: string }) {
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 1000)
    return () => clearInterval(t)
  }, [])
  const s = Math.max(0, Math.round((new Date(endsAt).getTime() - Date.now()) / 1000))
  return (
    <span className="flex items-center gap-1 font-mono text-sm">
      <Clock className="size-4" /> {String(Math.floor(s / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}
    </span>
  )
}

const SEAT_LABEL: Record<ClientSeatState, string> = { present: '사람 검출됨', absent: '사람 없음', camera_error: '카메라 오류' }

function ExamRunning({ session, onSubmitted }: { session: ExamSession; onSubmitted: (r: ExamResult) => void }) {
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [idx, setIdx] = useState(0)
  const qc = useQueryClient()
  const reporter = useSeatReporter(session.examSessionId)
  const q = session.questions[idx]

  const submit = useMutation({
    mutationFn: () => examApi.submit(session.examSessionId, { answers }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['exam-current'] })
      qc.invalidateQueries({ queryKey: ['block-reports'] })
      onSubmitted(r)
    },
  })

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 px-5 py-3 text-white">
          <div>
            <div className="text-xs text-slate-400">시험 모드</div>
            <div className="font-semibold">{session.title}</div>
          </div>
          <Ids ids={{ exam_session_id: session.examSessionId }} />
          <Countdown endsAt={session.endsAt} />
        </div>

        <Card title={`문항 ${idx + 1} / ${session.questions.length}`}>
          <p className="font-medium">{q.prompt}</p>
          <div className="mt-3 space-y-2">
            {q.choices.map((c, i) => (
              <label key={i} className={cn('flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm', answers[q.examQuestionId] === i ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:bg-slate-50')}>
                <input type="radio" checked={answers[q.examQuestionId] === i} onChange={() => setAnswers((a) => ({ ...a, [q.examQuestionId]: i }))} />
                <span className="font-mono text-xs text-slate-400">{i + 1}</span> {c}
              </label>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between">
            <div className="flex gap-1">
              {session.questions.map((x, i) => (
                <button key={x.examQuestionId} onClick={() => setIdx(i)} className={cn('size-7 rounded-md text-xs', i === idx ? 'bg-brand-600 text-white' : answers[x.examQuestionId] !== undefined ? 'bg-brand-100 text-brand-700' : 'bg-slate-100 text-slate-500')}>
                  {i + 1}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              {idx < session.questions.length - 1 ? (
                <Button variant="secondary" onClick={() => setIdx(idx + 1)}>다음 문항</Button>
              ) : (
                <Button loading={submit.isPending} onClick={() => confirm('답안을 제출하고 시험을 끝낼까요?') && submit.mutate()}>
                  제출하고 종료
                </Button>
              )}
            </div>
          </div>
          <ErrorBox error={submit.error} />
          <p className="mt-3 text-xs text-slate-400">{session.rules}</p>
        </Card>

        <Card title={<span className="flex items-center gap-1.5"><Video className="size-4" /> 자리 확인 (내 PC에서만 처리)</span>} actions={<Badge tone={reporter.seat === 'present' ? 'blue' : reporter.seat === 'absent' ? 'red' : 'gray'}>{SEAT_LABEL[reporter.seat]}</Badge>}>
          <div className="grid gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
            <div className="space-y-2">
              <CameraPreview stream={null} className="h-32 w-full" />
              <div className="text-[11px] text-slate-500">검출 결과 시뮬레이션</div>
              <div className="grid grid-cols-3 gap-1">
                <Button size="sm" variant={reporter.seat === 'present' ? 'primary' : 'secondary'} onClick={() => reporter.setSeat('present')}>착석</Button>
                <Button size="sm" variant={reporter.seat === 'absent' ? 'danger' : 'secondary'} onClick={() => reporter.setSeat('absent')}>자리 비움</Button>
                <Button size="sm" variant={reporter.seat === 'camera_error' ? 'primary' : 'secondary'} onClick={() => reporter.setSeat('camera_error')}>카메라 오류</Button>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" checked={reporter.inferenceStalled} onChange={(e) => reporter.setInferenceStalled(e.target.checked)} /> 추론 멈춤 (15초 후 추론 장애)
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" checked={reporter.examUiPaused} onChange={(e) => reporter.setExamUiPaused(e.target.checked)} /> 시험 화면 Heartbeat 중지 (30초 후 연결 끊김)
              </label>
              {reporter.seat === 'camera_error' && <p className="text-xs text-rose-600">카메라가 꺼졌습니다. 카메라를 다시 연결해 주세요.</p>}
            </div>
            <div>
              <div className="mb-1 text-[11px] font-semibold text-slate-500">서버로 보낸 메시지 (영상 없음)</div>
              <div className="space-y-1 font-mono text-[10px]">
                {reporter.log.map((m, i) => (
                  <div key={i} className="truncate rounded bg-slate-50 px-2 py-1 text-slate-600">
                    {m.sentAt.slice(11, 19)} {m.source}/{m.type} state={m.state} fps={m.fps} model={m.modelVersion}
                    {m.confidence ? ` conf=${m.confidence}` : ''}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      </div>

      <TutorPanel
        courseId={session.courseId}
        mode="exam"
        examSessionId={session.examSessionId}
        examQuestionId={q.examQuestionId}
        className="h-[calc(100vh-8rem)] xl:sticky xl:top-0"
        suggestions={['가용 영역이 무슨 뜻인가요?', '이 문제 정답이 몇 번이야?', '리전과 엣지 로케이션은 어떻게 달라요?']}
      />
    </div>
  )
}

/* ---------------- 결과 ---------------- */

function ExamResultView({ result, onBack }: { result: ExamResult; onBack: () => void }) {
  return (
    <>
      <PageHeader title="모의시험 결과" desc={`응시 세션 ${result.examSessionId}`} actions={<Button variant="secondary" onClick={onBack}>모의시험 홈</Button>} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card title={`점수 ${result.score} / ${result.total}`}>
          <div className="space-y-2">
            {result.items.map((it, i) => (
              <div key={it.examQuestionId} className="rounded-lg border border-slate-200 p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">{i + 1}. {it.prompt}</span>
                  {it.chosenChoice === it.correctChoice ? <Badge tone="green"><CheckCircle2 className="size-3" /> 정답</Badge> : <Badge tone="red">오답</Badge>}
                </div>
                <div className="mt-1 text-xs text-slate-500">내 답: {it.chosenChoice === null ? '미응답' : it.chosenChoice + 1}번 · 정답: {it.correctChoice + 1}번</div>
                <div className="mt-1 text-xs text-slate-600">해설: {it.explanation}</div>
              </div>
            ))}
          </div>
        </Card>
        <Card title="시험 종료 후 공개된 튜터 답변">
          {result.releasedAnswers.length ? (
            result.releasedAnswers.map((r) => (
              <div key={r.reportId} className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm">
                <div className="text-xs text-emerald-700">오탐 확정 신고 {r.reportId}</div>
                <div className="font-medium">Q. {r.question}</div>
                <p className="mt-1 whitespace-pre-wrap text-slate-700">{r.answer}</p>
              </div>
            ))
          ) : (
            <p className="text-sm text-slate-500">시험 중 오탐으로 확정된 질문이 없습니다. 강사 검토가 끝나면 "이의신청·신고 내역"에서 확인할 수 있습니다.</p>
          )}
        </Card>
      </div>
    </>
  )
}
