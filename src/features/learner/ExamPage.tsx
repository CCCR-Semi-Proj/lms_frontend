import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, CameraOff, Check, CheckCircle2, ChevronDown, ChevronRight, Clock, Lock, Minus, ShieldCheck, UserCheck, UserX, Video, X } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ApiError } from '@/api/client'
import { examApi } from '@/api/endpoints'
import type { ClientSeatState, ExamResult, ExamSession, ExamSummary, VisionMessage } from '@/api/types'
import { Badge, Button, Card, cn, ErrorBox, Modal, PageHeader, ProgressBar, Spinner, Tabs } from '@/components/ui'
import { IS_MOCK } from '@/lib/env'
import { dateTime } from '@/lib/format'
import { TutorPanel } from './TutorPanel'
import { useCourseId } from './useCourseId'
import { useSeatReporter, VISION_DEMO_ALLOWED } from './useSeatReporter'
import { EdgeSeatRuntime, type SeatSnapshot } from './vision/runtime'

export function ExamPage() {
  const current = useQuery({ queryKey: ['exam-current'], queryFn: examApi.current })
  const [result, setResult] = useState<{ result: ExamResult; timedOut: boolean } | null>(null)
  // 지난 모의시험 목록에서 고른 시험
  const [pastExamId, setPastExamId] = useState<string | null>(null)
  // 카메라·모델·보정 상태는 시작 전 화면 → 응시 화면으로 그대로 넘긴다. 이 화면을 떠나면 모두 정리한다.
  const [runtime] = useState(() => new EdgeSeatRuntime())
  const [virtualCam, setVirtualCam] = useState(false)
  useEffect(() => () => runtime.stop(), [runtime])
  if (current.isLoading) return <Spinner />
  if (result) return <ExamResultView result={result.result} timedOut={result.timedOut} onBack={() => setResult(null)} />
  if (pastExamId) return <PastExamResult examSessionId={pastExamId} onBack={() => setPastExamId(null)} />
  if (current.data)
    return (
      <ExamRunning
        key={current.data.examSessionId}
        session={current.data}
        runtime={virtualCam ? null : runtime}
        onSubmitted={(r, timedOut) => {
          runtime.stop()
          setVirtualCam(false)
          setResult({ result: r, timedOut })
        }}
      />
    )
  return <ExamLobby runtime={runtime} virtualCam={virtualCam} setVirtualCam={setVirtualCam} onOpenResult={setPastExamId} />
}

/* ---------------- 시작 전: 카메라 안내·확인 ---------------- */

/** 수강생에게는 카메라 연결 상태만 보여 준다 (자리 판정 결과·내부 상태는 관리자 관제 화면에서만) */
function cameraStatus(s: SeatSnapshot): { label: string; tone: 'green' | 'violet' | 'gray' | 'red' } {
  if (s.phase === 'camera_error') return { label: '연결 끊김', tone: 'red' }
  if (s.phase === 'model_error') return { label: '오류', tone: 'red' }
  if (s.phase === 'idle') return { label: '꺼짐', tone: 'gray' }
  if (!s.stream || s.phase === 'camera') return { label: '연결 중', tone: 'violet' }
  return { label: '연결됨', tone: 'green' }
}

function CameraPreview({ stream, className, label = '카메라 꺼짐' }: { stream: MediaStream | null; className?: string; label?: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  return stream ? (
    <video ref={ref} autoPlay muted playsInline className={cn('-scale-x-100 rounded-lg bg-black object-cover', className)} />
  ) : (
    <div className={cn('grid place-items-center rounded-lg bg-slate-800 text-xs text-slate-400', className)}>
      <span className="flex flex-col items-center gap-1">
        <Video className="size-5" /> {label}
      </span>
    </div>
  )
}

const STEPS: { label: string; done: (s: SeatSnapshot) => boolean }[] = [
  { label: '카메라 연결', done: (s) => !!s.stream && s.phase !== 'camera' },
  { label: '자리 확인 기능 준비', done: (s) => ['first_inference', 'calibrating', 'calibration_failed', 'running'].includes(s.phase) },
  { label: '카메라 영상 확인', done: (s) => ['calibrating', 'calibration_failed', 'running'].includes(s.phase) },
  { label: '좌석 위치 확인 (바르게 앉기)', done: (s) => s.phase === 'running' && !s.needsRecalibration },
]

/** examLocked: 시험 화면 제한 카드가 같은 버튼을 보여 주므로 여기서는 보정 실패 버튼을 숨긴다 */
function PrepareStatus({ s, runtime, examLocked = false }: { s: SeatSnapshot; runtime: EdgeSeatRuntime; examLocked?: boolean }) {
  const cal = s.calibration
  return (
    <div className="space-y-2 text-sm">
      <ol className="space-y-1">
        {STEPS.map((x, i) => (
          <li key={x.label} className="flex items-center gap-2">
            {x.done(s) ? <CheckCircle2 className="size-4 text-emerald-600" /> : <span className="grid size-4 place-items-center rounded-full border border-slate-300 text-[10px] text-slate-400">{i + 1}</span>}
            <span className={x.done(s) ? 'text-slate-700' : 'text-slate-500'}>{x.label}</span>
          </li>
        ))}
      </ol>
      {s.phase === 'camera' && <p className="text-xs text-slate-500">브라우저의 카메라 권한 요청을 허용해 주세요.</p>}
      {s.phase === 'model' && <p className="text-xs text-slate-500">자리 확인 기능을 준비하고 있습니다. 처음 한 번은 시간이 조금 걸릴 수 있습니다.</p>}
      {s.phase === 'calibrating' && cal && (
        <div className="rounded-lg bg-brand-50 p-2 text-xs text-brand-700">
          화면 가운데에서 평소처럼 <b>바르게 앉아</b> 주세요.{' '}
          {cal.state === 'waiting' ? `${Math.ceil(cal.waitLeftMs / 1000)}초 뒤 확인을 시작합니다.` : `확인 중 ${cal.collected} / ${cal.target}`}
          {cal.state === 'collecting' && <ProgressBar value={cal.target ? cal.collected / cal.target : 0} />}
        </div>
      )}
      {s.phase === 'calibration_failed' && (
        <div className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
          좌석 위치를 확인하지 못했습니다. 카메라에 상반신이 보이게 앉고, 화면에 다른 사람이 없는지 확인한 뒤 다시 시도하세요.
          {!examLocked && <div className="mt-1"><Button size="sm" variant="secondary" onClick={() => runtime.recalibrate()}>다시 확인</Button></div>}
        </div>
      )}
      {s.needsRecalibration && s.phase === 'running' && (
        <div className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
          카메라 환경이 바뀌어 좌석 위치를 다시 확인해야 합니다. <Button size="sm" variant="secondary" onClick={() => runtime.recalibrate()}>다시 확인</Button>
        </div>
      )}
      {s.cameraError && <p className="text-xs text-rose-600">{s.cameraError}</p>}
      {s.modelError && <p className="text-xs text-rose-600">자리 확인 기능을 준비하지 못했습니다. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.</p>}
      {s.inferenceError && <p className="text-xs text-rose-600">자리 확인 중 오류가 발생해 계속 다시 시도하고 있습니다. 자리 비움으로 처리하지 않습니다.</p>}
    </div>
  )
}

/** 상세 개인정보 처리 안내: 기본 접힘, 프론트엔드에서만 펼침 (서버 전송 항목은 실제 전송 내용과 같게 유지) */
function PrivacyDetails() {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-lg border border-slate-200">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="privacy-details"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50"
      >
        {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        자세한 개인정보 처리 안내
      </button>
      {open && (
        <div id="privacy-details" className="space-y-2 border-t border-slate-100 px-3 py-2 text-xs text-slate-600">
          <div>
            <div className="font-semibold text-slate-700">확인하는 내용</div>
            <p>좌석에 사람이 있는지만 확인합니다. 본인 인증, 얼굴 인식, 자세·집중도 평가에는 쓰지 않습니다. 사진이나 화면 속 사람과 실제 사람은 구분하지 못합니다.</p>
          </div>
          <div>
            <div className="font-semibold text-slate-700">서버로 보내는 정보</div>
            <p>응시 세션 ID, 자리 상태(착석·자리 비움·카메라 오류), 상태가 시작된 시각, 자리 확인 기능 버전, 처리 속도, 마지막 확인 시각, 전송 시각, 착석 확인 점수만 보냅니다. 상태가 바뀔 때와 시험 중 일정한 간격으로 보냅니다. 영상, 사진, 얼굴 정보는 보내지 않습니다.</p>
          </div>
          <div>
            <div className="font-semibold text-slate-700">이용 범위</div>
            <p>관리자만 시험 관제 화면에서 자리 상태를 봅니다. 카메라 오류나 일시적으로 확인하지 못한 경우는 자리 비움으로 보지 않으며, 자동 감점이나 실격에는 쓰지 않습니다.</p>
          </div>
          <div>
            <div className="font-semibold text-slate-700">카메라 권한</div>
            <p>카메라는 시험 화면에서만 켜지고 제출하거나 화면을 나가면 꺼집니다. 시험 중 카메라를 끄면 카메라 오류로 표시됩니다.</p>
          </div>
        </div>
      )}
    </div>
  )
}

function ExamLobby({ runtime, virtualCam, setVirtualCam, onOpenResult }: { runtime: EdgeSeatRuntime; virtualCam: boolean; setVirtualCam: (v: boolean) => void; onOpenResult: (examSessionId: string) => void }) {
  const courseId = useCourseId()
  const s = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot)
  const [agreed, setAgreed] = useState(false)
  const qc = useQueryClient()
  const ready = virtualCam || (s.phase === 'running' && !s.needsRecalibration)
  const busy = ['camera', 'model', 'first_inference', 'calibrating'].includes(s.phase)
  const start = useMutation({
    mutationFn: () =>
      examApi.start({
        courseId,
        // 카메라 권한·프레임 수신·모델 로딩·최초 추론·초기 보정이 모두 끝났을 때만 ready (시연용 가상 카메라 제외)
        camera: { ready, error: ready ? undefined : (s.cameraError ?? s.modelError ?? undefined) },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['exam-current'] }),
  })

  return (
    <>
      <PageHeader title="모의시험" desc="시험 환경 확인이 끝나야 응시할 수 있습니다." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={<span className="flex items-center gap-1.5"><ShieldCheck className="size-4" /> 카메라 사용 및 개인정보 처리 안내</span>}>
          <div className="space-y-3 text-sm text-slate-700">
            <ul className="list-disc space-y-1 pl-5 text-slate-600">
              <li>시험 중 좌석에 응시자가 있는지 확인하기 위해 카메라를 사용합니다.</li>
              <li>카메라 영상과 사진은 내 PC에서만 처리하며, 저장하거나 서버로 보내지 않습니다.</li>
              <li>자리 확인 결과는 자동 감점이나 실격에 사용하지 않습니다.</li>
            </ul>
            <PrivacyDetails />
            <label className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
              <input type="checkbox" className="mt-0.5" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              위 안내를 확인했으며, 시험 중 카메라 사용에 동의합니다.
            </label>
            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
              시험 중 AI 튜터는 용어·개념 설명만 허용합니다. 정답이나 문항이 직접 묻는 용어의 정의는 답하지 않으며, 잘못 차단되었다면 신고할 수 있습니다.
            </div>
          </div>
        </Card>

        <Card title={<span className="flex items-center gap-1.5"><Camera className="size-4" /> 시험 환경 확인</span>}>
          <div className="flex flex-col gap-4 sm:flex-row lg:flex-col xl:flex-row">
            {virtualCam ? (
              <CameraPreview stream={null} className="h-40 w-56 shrink-0" label="가상 카메라 (시연용)" />
            ) : s.stream ? (
              <CameraPreview stream={s.stream} className="h-40 w-56 shrink-0" />
            ) : (
              <div className="grid h-40 w-56 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-400">
                <CameraOff className="size-6" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-2 text-sm">
              {virtualCam ? (
                <p className="text-xs text-violet-700">시연용 가상 카메라입니다. 실제 판정이 아니며 운영 환경에서는 쓸 수 없습니다.</p>
              ) : (
                <PrepareStatus s={s} runtime={runtime} />
              )}
              <div className="flex flex-wrap gap-2">
                {!virtualCam && (s.phase === 'idle' || s.phase === 'camera_error' || s.phase === 'model_error') && (
                  <Button size="sm" variant="secondary" disabled={!agreed} onClick={() => void runtime.prepare()}>
                    {s.phase === 'idle' ? '카메라 켜고 준비 시작' : '다시 시도'}
                  </Button>
                )}
                {!virtualCam && s.phase === 'running' && <Button size="sm" variant="ghost" onClick={() => runtime.recalibrate()}>다시 확인</Button>}
                {!virtualCam && s.phase !== 'idle' && <Button size="sm" variant="ghost" onClick={() => runtime.stop()}>끄기</Button>}
                {VISION_DEMO_ALLOWED && (
                  <Button size="sm" variant="ghost" onClick={() => { runtime.stop(); setVirtualCam(!virtualCam) }}>
                    {virtualCam ? '실제 카메라 사용' : '가상 카메라 (시연용)'}
                  </Button>
                )}
              </div>
              {!agreed && !virtualCam && <p className="text-[11px] text-slate-400">안내에 동의하면 카메라를 켤 수 있습니다.</p>}
            </div>
          </div>
          <div className="mt-4 border-t border-slate-100 pt-4">
            <Button className="w-full" loading={start.isPending} disabled={busy} onClick={() => start.mutate()} variant={ready ? 'primary' : 'secondary'}>
              시험 시작
            </Button>
            {!ready && <p className="mt-2 text-center text-xs text-slate-500">{agreed ? '카메라 준비가 끝나면 시험을 시작할 수 있어요.' : '안내에 동의하고 카메라를 준비하면 시험을 시작할 수 있어요.'}</p>}
            <ErrorBox error={start.error} className="mt-2" />
          </div>
        </Card>
      </div>
      <ExamHistory courseId={courseId} onOpen={onOpenResult} />
    </>
  )
}

/* ---------------- 지난 모의시험 ---------------- */

function ExamHistory({ courseId, onOpen }: { courseId: string; onOpen: (examSessionId: string) => void }) {
  const history = useQuery({ queryKey: ['exam-history', courseId], queryFn: () => examApi.list(courseId) })
  return (
    <Card title="지난 모의시험" className="mt-4" bodyClassName="p-0">
      {history.isLoading && <Spinner />}
      <ErrorBox error={history.error} className="m-4" />
      {history.data && !history.data.length && <p className="px-4 py-3 text-sm text-slate-400">아직 응시한 모의시험이 없습니다.</p>}
      <ul className="divide-y divide-slate-100">
        {history.data?.map((exam) => <ExamHistoryRow key={exam.examSessionId} exam={exam} onOpen={onOpen} />)}
      </ul>
    </Card>
  )
}

function ExamHistoryRow({ exam, onOpen }: { exam: ExamSummary; onOpen: (examSessionId: string) => void }) {
  return (
    <li>
      <button className="w-full px-4 py-3 text-left hover:bg-slate-50" onClick={() => onOpen(exam.examSessionId)}>
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-medium">{dateTime(exam.startedAt)}</span>
            {exam.status === 'expired' && <Badge tone="amber">시간 초과</Badge>}
          </span>
          <span className="shrink-0 text-right">
            <span className="text-sm font-semibold">{exam.score} / {exam.total}</span>
            {exam.total - exam.score > 0 && <span className="ml-2 text-xs text-rose-600">틀린 문항 {exam.total - exam.score}</span>}
          </span>
        </div>
        <div className="mt-1 text-xs text-slate-400">
          {exam.title} · {exam.status === 'expired' ? '제출 없이 종료' : `제출 ${dateTime(exam.submittedAt ?? exam.endsAt)}`}
        </div>
      </button>
    </li>
  )
}

/** 지난 시험의 결과를 다시 불러와 결과 화면으로 보여 준다 (시험 후 공개된 튜터 답변 포함) */
function PastExamResult({ examSessionId, onBack }: { examSessionId: string; onBack: () => void }) {
  const result = useQuery({ queryKey: ['exam-result', examSessionId], queryFn: () => examApi.result(examSessionId) })
  if (result.isLoading) return <Spinner />
  if (!result.data)
    return (
      <>
        <PageHeader title="모의시험 결과" actions={<Button variant="secondary" onClick={onBack}>모의시험 홈</Button>} />
        <ErrorBox error={result.error} />
      </>
    )
  return <ExamResultView result={result.data} timedOut={false} onBack={onBack} />
}

/* ---------------- 응시 중 ---------------- */

/** 시험 종료까지 남은 초. 1초마다 다시 계산하고 0 아래로 내려가지 않는다 */
function useRemainingSeconds(endsAt: string) {
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 1000)
    return () => clearInterval(t)
  }, [])
  return Math.max(0, Math.ceil((new Date(endsAt).getTime() - Date.now()) / 1000))
}

function Countdown({ seconds: s }: { seconds: number }) {
  return (
    <span className={cn('flex items-center gap-1 font-mono text-sm', s <= 60 && 'text-red-300')}>
      <Clock className="size-4" /> {String(Math.floor(s / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}
    </span>
  )
}

/**
 * 카메라·자리 확인 장애 중 시험 화면 제한 (프론트엔드 화면 제어, 서버의 답안 API 차단이 아님).
 * 카메라 재연결과 첫 정상 추론(필요하면 재보정)까지 끝나 판정 중(running)이 되어야 풀린다.
 * 이석·판정 보류는 카메라 장애가 아니므로 제한하지 않는다. 시험 시간은 멈추지 않는다.
 */
interface ExamLock {
  title: string
  detail: string
  /** '…을 기다리는 동안에도 시험 시간은 계속 감소합니다.'의 앞부분 */
  waiting: string
  /** 원인별 진행 상태·안내 (재연결 시도 중, 자동 재연결 예정, 권한 차단 안내, 마지막 실패 이유) */
  status?: string[]
  action?: { label: string; run: () => void; busy?: boolean }
}

const RECONNECT_MAX_TRIES = 20
const clock = (ms: number) => { const d = new Date(ms); return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':') }

/** 카메라 오류 중 재연결 진행 상태와 권한 안내 */
function cameraStatusLines(s: SeatSnapshot): string[] {
  const lines: string[] = []
  if (s.cameraPermission === 'denied') {
    lines.push("브라우저에서 이 사이트의 카메라 권한이 차단되어 있습니다. 주소창 왼쪽의 사이트 정보(카메라) 아이콘을 눌러 카메라를 '허용'으로 바꿔 주세요. 허용하면 자동으로 다시 연결하며, 연결되지 않으면 아래 버튼을 눌러 주세요.")
  }
  if (s.reconnecting) lines.push('카메라에 다시 연결하고 있습니다…')
  else if (s.nextReconnectAt != null) lines.push(`자동으로 다시 연결하고 있습니다 (${s.reconnectTries + 1} / ${RECONNECT_MAX_TRIES}회).`)
  else if (s.cameraPermission !== 'denied' && s.reconnectTries >= RECONNECT_MAX_TRIES)
    lines.push('자동 재연결을 멈췄습니다. 카메라 연결을 확인한 뒤 아래 버튼을 눌러 주세요.')
  if (!s.reconnecting && s.lastReconnectAt != null && s.cameraError) lines.push(`마지막 연결 시도 ${clock(s.lastReconnectAt)}: ${s.cameraError}`)
  else if (!s.reconnecting && s.cameraError && s.cameraError !== '카메라 연결이 끊겼습니다.') lines.push(s.cameraError)
  return lines
}

function examLockOf(s: SeatSnapshot | null, runtime: EdgeSeatRuntime | null, demo: ReturnType<typeof useSeatReporter>['demo']): ExamLock | null {
  if (!runtime) {
    if (demo?.seat !== 'camera_error') return null
    return { title: '카메라 연결이 끊겼습니다.', detail: '시험을 계속하려면 카메라를 다시 연결해 주세요.', waiting: '카메라 연결을', action: { label: '카메라 다시 연결', run: () => demo.setSeat('present') } }
  }
  if (!s) return null
  if (s.phase === 'running') {
    // 카메라 재연결 직후에는 보정이 유지되어 바로 running이 되지만, 첫 정상 추론이 끝나기 전에는 풀지 않는다
    if (!s.cameraVerified)
      return { title: '카메라 영상을 확인하고 있습니다.', detail: '카메라는 연결되었습니다. 자리 확인이 정상으로 동작하면 문항이 다시 표시됩니다.', waiting: '자리 확인을' }
    if (!s.inferenceError) return null
    return { title: '자리 확인 중 오류가 발생했습니다.', detail: '자동으로 다시 시도하고 있습니다. 정상으로 돌아오면 시험 화면이 다시 표시됩니다.', waiting: '자리 확인 복구를' }
  }
  switch (s.phase) {
    case 'camera_error':
      return {
        title: '카메라 연결이 끊겼습니다.', detail: '시험을 계속하려면 카메라를 다시 연결해 주세요.', waiting: '카메라 연결을',
        status: cameraStatusLines(s), action: { label: '카메라 다시 연결', run: () => runtime.reconnect(), busy: s.reconnecting },
      }
    case 'idle':
    case 'camera':
      return { title: '카메라를 연결하고 있습니다.', detail: '브라우저의 카메라 권한 요청을 허용해 주세요. 카메라와 자리 확인 준비가 끝나면 문항이 표시됩니다.', waiting: '카메라 연결을' }
    case 'model':
    case 'first_inference':
      return { title: '자리 확인 기능을 준비하고 있습니다.', detail: '카메라 영상 확인이 끝나면 문항이 표시됩니다.', waiting: '준비를' }
    case 'calibrating':
      return { title: '좌석 위치를 확인하고 있습니다.', detail: '화면 가운데에서 평소처럼 바르게 앉아 주세요. 확인이 끝나면 문항이 표시됩니다.', waiting: '좌석 확인을' }
    case 'calibration_failed':
      return { title: '좌석 위치를 확인하지 못했습니다.', detail: '카메라에 상반신이 보이게 앉은 뒤 다시 확인해 주세요.', waiting: '좌석 확인을', action: { label: '다시 확인', run: () => runtime.recalibrate() } }
    case 'model_error':
      return { title: '자리 확인 기능을 불러오지 못했습니다.', detail: '네트워크 연결을 확인한 뒤 다시 시도해 주세요.', waiting: '복구를', action: { label: '다시 시도', run: () => void runtime.prepare() } }
  }
}

/** keepNote: 이 화면에서 응시하다 제한된 경우(답안·위치가 메모리에 남음). false면 새로고침·재로그인으로 복원 중인 경우 */
function ExamLockCard({ lock, keepNote }: { lock: ExamLock; keepNote: boolean }) {
  return (
    <Card title={<span className="flex items-center gap-1.5"><Lock className="size-4" /> 시험 화면 일시 제한</span>}>
      <div role="alert" className="space-y-2 text-sm">
        <p className="font-semibold text-rose-700">{lock.title}</p>
        <p className="text-slate-700">{lock.detail}</p>
        <p className="text-slate-500">{lock.waiting} 기다리는 동안에도 시험 시간은 계속 감소합니다.</p>
        {lock.status?.map((line) => (
          <p key={line} className="text-xs text-slate-600">{line}</p>
        ))}
        <p className="text-xs text-slate-400">
          {keepNote
            ? '이 화면에서 선택한 답안과 현재 문항 위치는 그대로 유지됩니다.'
            : '같은 시험 세션으로 이어서 응시합니다. 새로고침하거나 다시 로그인하기 전에 선택한 답안과 문항 위치는 복원되지 않습니다.'}
        </p>
        {lock.action && (
          <Button size="sm" variant="secondary" loading={lock.action.busy} onClick={lock.action.run}>
            {lock.action.busy ? '연결 중…' : lock.action.label}
          </Button>
        )}
      </div>
    </Card>
  )
}

const noopSubscribe = () => () => {}
const nullSnapshot = () => null

const SEAT_LABEL: Record<ClientSeatState, string> = { present: '자리 확인됨', absent: '자리 비움', camera_error: '카메라 확인 필요' }

/** 시험 바에 두는 작은 자리 확인 상태. 아이콘과 글자를 함께 쓴다 */
function SeatChip({ label, tone, onClick }: { label: string; tone: 'ok' | 'warn' | 'bad' | 'idle'; onClick?: () => void }) {
  const Icon = tone === 'ok' ? UserCheck : tone === 'bad' ? CameraOff : tone === 'warn' ? UserX : Camera
  return (
    <button
      type="button"
      onClick={onClick}
      title="자리 확인 상태 (눌러서 카메라·보낸 정보 보기)"
      className={cn(
        'flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
        tone === 'ok' ? 'bg-emerald-500/15 text-emerald-300' : tone === 'bad' ? 'bg-rose-500/20 text-rose-200' : tone === 'warn' ? 'bg-amber-500/20 text-amber-200' : 'bg-white/10 text-slate-300',
      )}
    >
      <Icon className="size-3.5" /> {label}
    </button>
  )
}

/** 서버가 이미 끝낸 시험이면 제출 대신 결과를 받아 온다 (시간 초과로 서버가 닫았거나 다른 탭에서 제출한 경우) */
const ENDED_CODES = new Set(['EXAM_EXPIRED', 'ALREADY_SUBMITTED'])

function answerStorageKey(session: ExamSession) {
  return `exam-answers:${session.userId}:${session.examSessionId}`
}

function readSavedAnswers(session: ExamSession): Record<string, number> {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(answerStorageKey(session)) ?? '{}')
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
    const answers: Record<string, number> = {}
    for (const question of session.questions) {
      const choice = (saved as Record<string, unknown>)[question.examQuestionId]
      if (typeof choice === 'number' && Number.isInteger(choice) && choice >= 0 && choice < question.choices.length) {
        answers[question.examQuestionId] = choice
      }
    }
    return answers
  } catch {
    return {}
  }
}

function ExamRunning({ session, runtime, onSubmitted }: { session: ExamSession; runtime: EdgeSeatRuntime | null; onSubmitted: (r: ExamResult, timedOut: boolean) => void }) {
  const [answers, setAnswers] = useState<Record<string, number>>(() => readSavedAnswers(session))
  const [saveFailed, setSaveFailed] = useState(false)
  const [idx, setIdx] = useState(0)
  const qc = useQueryClient()
  const reporter = useSeatReporter(session.examSessionId, runtime)
  const live = useSyncExternalStore(runtime?.subscribe ?? noopSubscribe, runtime?.getSnapshot ?? nullSnapshot)
  const lock = examLockOf(live, runtime, reporter.demo)
  const lockedRef = useRef(false)
  lockedRef.current = lock !== null
  // 이 화면에서 문항을 한 번이라도 보여 줬는지: 그 뒤의 제한은 답안·위치가 남아 있고, 처음부터 제한이면 세션 복원 중이다
  const shownRef = useRef(false)
  if (!lock) shownRef.current = true
  const q = session.questions[idx]
  const [seatOpen, setSeatOpen] = useState(false)
  const seat: { label: string; tone: 'ok' | 'warn' | 'bad' | 'idle' } = runtime
    ? live
      ? (() => { const c = cameraStatus(live); return { label: c.label === '연결됨' ? '자리 확인 중' : `카메라 ${c.label}`, tone: c.tone === 'green' ? 'ok' : c.tone === 'red' ? 'bad' : 'idle' } })()
      : { label: '카메라 준비 중', tone: 'idle' }
    : reporter.demo
      ? { label: SEAT_LABEL[reporter.demo.seat], tone: reporter.demo.seat === 'present' ? 'ok' : reporter.demo.seat === 'absent' ? 'warn' : 'bad' }
      : { label: '카메라 준비 중', tone: 'idle' }
  const remaining = useRemainingSeconds(session.endsAt)
  const timeUp = remaining === 0

  const submit = useMutation({
    mutationFn: async () => {
      try {
        return await examApi.submit(session.examSessionId, { answers })
      } catch (e) {
        if (e instanceof ApiError && ENDED_CODES.has(e.code)) return examApi.result(session.examSessionId)
        throw e
      }
    },
    onSuccess: (r) => {
      try { sessionStorage.removeItem(answerStorageKey(session)) } catch { /* 저장소를 사용할 수 없어도 제출은 완료됐다 */ }
      qc.setQueryData(['exam-current'], null)
      qc.invalidateQueries({ queryKey: ['exam-current'] })
      qc.invalidateQueries({ queryKey: ['exam-history'] })
      qc.invalidateQueries({ queryKey: ['block-reports'] })
      onSubmitted(r, timeUp)
    },
  })

  const selectAnswer = (questionId: string, choice: number) => {
    const next = { ...answers, [questionId]: choice }
    setAnswers(next)
    try {
      sessionStorage.setItem(answerStorageKey(session), JSON.stringify(next))
      setSaveFailed(false)
    } catch {
      setSaveFailed(true)
    }
  }

  // 시간이 끝나면 그때까지 고른 답안으로 한 번 자동 제출한다. 자리 확인 제한 중이어도 시험은 끝낸다
  const autoSubmittedRef = useRef(false)
  useEffect(() => {
    if (!timeUp || autoSubmittedRef.current || submit.isPending) return
    autoSubmittedRef.current = true
    submit.mutate()
  }, [timeUp, submit])

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 px-5 py-3 text-white">
          <div>
            <div className="text-xs text-slate-400">시험 모드</div>
            <div className="font-semibold">{session.title}</div>
          </div>
          <div className="flex items-center gap-3">
            <SeatChip label={seat.label} tone={seat.tone} onClick={() => setSeatOpen(true)} />
            <Countdown seconds={remaining} />
            <Button variant="secondary" loading={submit.isPending} onClick={() => confirm('지금까지 선택한 답안을 제출하고 시험을 종료할까요? 답하지 않은 문항은 오답 처리됩니다.') && submit.mutate()}>
              시험 중간 종료
            </Button>
          </div>
        </div>

        {saveFailed && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">답안을 브라우저에 저장하지 못했습니다. 새로고침하면 선택한 답안이 사라질 수 있습니다.</p>}
        {!timeUp && lock && <ErrorBox error={submit.error} />}
        {timeUp ? (
          <TimeUpCard pending={submit.isPending} error={submit.error} onRetry={() => submit.mutate()} answered={Object.keys(answers).length} total={session.questions.length} />
        ) : lock ? (
          <ExamLockCard lock={lock} keepNote={shownRef.current} />
        ) : (
        <Card title={`문항 ${idx + 1} / ${session.questions.length}`}>
          <p className="font-medium">{q.prompt}</p>
          <div className="mt-3 space-y-2">
            {q.choices.map((c, i) => (
              <label key={i} className={cn('flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm', answers[q.examQuestionId] === i ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:bg-slate-50')}>
                <input type="radio" checked={answers[q.examQuestionId] === i} onChange={() => selectAnswer(q.examQuestionId, i)} />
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
                <Button loading={submit.isPending} onClick={() => confirm('답안을 제출하고 시험을 끝낼까요?') && !lockedRef.current && submit.mutate()}>
                  제출하고 종료
                </Button>
              )}
            </div>
          </div>
          <ErrorBox error={submit.error} />
          <p className="mt-3 text-xs text-slate-400">{session.rules}</p>
        </Card>
        )}

        {/* 카메라 미리보기는 접힌 상태로 둔다. 재연결·재확인 안내가 필요하면 카드가 스스로 펼친다 */}
        {runtime && <LiveCameraCard runtime={runtime} />}
        {!runtime && reporter.demo && <DemoSeatCard demo={reporter.demo} />}
      </div>

      <Modal open={seatOpen} onClose={() => setSeatOpen(false)} title="자리 확인" width="max-w-xl">
        <div className="space-y-4 text-sm">
          <p className="text-slate-600">카메라 영상은 내 PC에서만 처리합니다. 서버에는 아래처럼 자리 상태만 보냅니다. 자리 확인 결과는 자동 감점이나 실격에 쓰지 않습니다.</p>
          {runtime && <LivePreview runtime={runtime} />}
          <SentLog log={reporter.log} />
        </div>
      </Modal>

      {/* 제한 중에는 튜터를 화면에서 가리고 inert로 마우스·키보드 조작을 막는다. 대화 내용은 유지되도록 마운트는 유지한다 */}
      <div className="relative">
        <div inert={lock !== null} aria-hidden={lock !== null} className={cn(lock && 'invisible')}>
          <TutorPanel
            courseId={session.courseId}
            mode="exam"
            examSessionId={session.examSessionId}
            examQuestionId={q.examQuestionId}
            className="h-[calc(100vh-8rem)] lg:sticky lg:top-0"
            suggestions={['가용 영역이 무슨 뜻인가요?', '리전과 엣지 로케이션은 어떻게 달라요?', ...(IS_MOCK ? ['이 문제 정답이 몇 번이야?'] : [])]}
          />
        </div>
        {lock && (
          <div className="absolute inset-0 grid place-items-center rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
            카메라와 자리 확인이 정상으로 돌아오면 AI 튜터를 다시 사용할 수 있습니다.
          </div>
        )}
      </div>
    </div>
  )
}

/** 서버로 보낸 자리 상태를 사람이 읽는 문장으로 보여 준다 (요구사항 V-2: 무엇을 보내는지 안내) */
function SentLog({ log }: { log: VisionMessage[] }) {
  const recent = log.slice(-8).reverse()
  return (
    <div>
      <div className="mb-1 text-xs font-semibold text-slate-600">서버로 보낸 정보 (최근 {recent.length}건, 영상 없음)</div>
      {recent.length ? (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
          {recent.map((m, i) => (
            <li key={i} className="flex items-center justify-between gap-2 px-3 py-1.5">
              <span className="text-slate-700">
                {m.type === 'state_change' ? '상태 변경' : '정기 확인'} · <b>{SEAT_LABEL[m.state]}</b>
                <span className="ml-1 text-slate-400">({m.source === 'exam_ui' ? '시험 화면' : '자리 확인 기능'})</span>
              </span>
              <span className="shrink-0 font-mono text-slate-400">{clock(new Date(m.sentAt).getTime())}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-slate-400">아직 보낸 정보가 없습니다.</p>
      )}
    </div>
  )
}

/** 자리 확인 모달 안의 카메라 미리보기 */
function LivePreview({ runtime }: { runtime: EdgeSeatRuntime }) {
  const s = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot)
  return <CameraPreview stream={s.stream} className="h-48 w-full" label={s.phase === 'camera_error' ? '카메라 연결 끊김' : '카메라 꺼짐'} />
}

/**
 * 응시 중 카메라 카드: 미리보기와 연결 상태만 보여 준다. 판정·전송은 runtime·useSeatReporter가 화면과 관계없이 계속한다.
 * 미리보기를 접어도 runtime의 카메라 스트림·추론·시간 판정·서버 전송은 그대로 유지된다 (미리보기 <video>만 빠짐).
 */
function LiveCameraCard({ runtime }: { runtime: EdgeSeatRuntime }) {
  const s = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot)
  const [open, setOpen] = useState(false)
  // 새로고침 등으로 시험 세션을 복원했을 때: 카메라를 다시 연결하고 좌석 위치를 다시 확인한다
  useEffect(() => {
    if (runtime.getSnapshot().phase === 'idle') void runtime.prepare()
  }, [runtime])
  const status = cameraStatus(s)
  const recovering = s.phase !== 'running' && s.phase !== 'camera_error' && s.phase !== 'idle'
  return (
    <Card
      title={
        <button type="button" aria-expanded={open} aria-controls="exam-camera-preview" onClick={() => setOpen((v) => !v)} className="flex items-center gap-1.5">
          {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          <Camera className="size-4" /> 카메라
        </button>
      }
      actions={<Badge tone={status.tone}>{status.label}</Badge>}
    >
      <div className="space-y-2">
        {open && (
          <div id="exam-camera-preview">
            <CameraPreview stream={s.stream} className="h-40 w-full max-w-sm" label={s.phase === 'camera_error' ? '카메라 연결 끊김' : '카메라 꺼짐'} />
          </div>
        )}
        {/* 다시 연결 버튼은 시험 화면 제한 카드에 하나만 둔다 */}
        {s.phase === 'camera_error' && <p className="text-xs text-rose-600">{s.reconnecting ? '카메라에 다시 연결하고 있습니다…' : '카메라 연결이 끊겼습니다. 위 안내에 따라 다시 연결해 주세요.'}</p>}
        {(recovering || (s.phase === 'running' && s.needsRecalibration)) && <PrepareStatus s={s} runtime={runtime} examLocked />}
      </div>
    </Card>
  )
}

/** 시연용 가상 카메라 (목 모드·VITE_VISION_DEMO에서만). 실제 판정이 아니며, 상태를 바꾸는 시연 도구만 접어 둔다 */
function DemoSeatCard({ demo }: { demo: NonNullable<ReturnType<typeof useSeatReporter>['demo']> }) {
  return (
    <details className="rounded-xl border border-dashed border-violet-300 bg-violet-50/40 px-4 py-3 text-sm">
      <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-violet-700">
        <Video className="size-4" /> 시연 도구 · 가상 카메라 (실제 판정 아님)
      </summary>
      <div className="mt-3 space-y-2">
        <div className="grid max-w-sm grid-cols-3 gap-1">
          <Button size="sm" variant={demo.seat === 'present' ? 'primary' : 'secondary'} onClick={() => demo.setSeat('present')}>착석</Button>
          <Button size="sm" variant={demo.seat === 'absent' ? 'danger' : 'secondary'} onClick={() => demo.setSeat('absent')}>자리 비움</Button>
          <Button size="sm" variant={demo.seat === 'camera_error' ? 'primary' : 'secondary'} onClick={() => demo.setSeat('camera_error')}>카메라 오류</Button>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={demo.inferenceStalled} onChange={(e) => demo.setInferenceStalled(e.target.checked)} /> 추론 멈춤 (15초 후 추론 장애)
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={demo.examUiPaused} onChange={(e) => demo.setExamUiPaused(e.target.checked)} /> 시험 화면 Heartbeat 중지 (30초 후 연결 끊김)
        </label>
      </div>
    </details>
  )
}

/* ---------------- 결과 ---------------- */

function TimeUpCard({ pending, error, onRetry, answered, total }: { pending: boolean; error: Error | null; onRetry: () => void; answered: number; total: number }) {
  return (
    <Card title="시험 시간이 종료되었습니다">
      <div role="alert" className="space-y-3 text-sm">
        <p className="flex items-center gap-2 font-medium text-slate-800">
          <Clock className="size-4 text-red-500" /> 시험 시간 20분이 모두 지나 시험을 종료합니다.
        </p>
        <p className="text-slate-600">
          지금까지 고른 답안 {answered}개(전체 {total}문항)를 자동으로 제출{pending ? '하고 있습니다…' : error ? '하지 못했습니다.' : '했습니다.'} 더 이상 답안을 바꿀 수 없습니다.
        </p>
        {error && (
          <>
            <ErrorBox error={error} />
            <Button onClick={onRetry} loading={pending}>다시 제출</Button>
          </>
        )}
        {pending && <Spinner />}
      </div>
    </Card>
  )
}

function ExamResultView({ result, timedOut, onBack }: { result: ExamResult; timedOut: boolean; onBack: () => void }) {
  const notice =
    result.status === 'expired'
      ? '시험 시간이 끝날 때까지 답안이 제출되지 않아 시험이 종료되었습니다. 제출된 답안이 없어 모든 문항이 미응답으로 처리됩니다.'
      : timedOut
        ? '시험 시간이 끝나 그때까지 고른 답안으로 자동 제출했습니다.'
        : null
  return (
    <>
      <PageHeader title="모의시험 결과" actions={<Button variant="secondary" onClick={onBack}>모의시험 홈</Button>} />
      {notice && (
        <div role="status" className="mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Clock className="size-4" /> {notice}
        </div>
      )}
      <ExamItems result={result} />
      {result.releasedAnswers.length > 0 ? (
        <Card title="시험 종료 후 공개된 튜터 답변" className="mt-4">
          {result.releasedAnswers.map((r) => (
            <div key={r.reportId} className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm last:mb-0">
              <div className="text-xs text-emerald-700">오탐 확정된 신고</div>
              <div className="font-medium">Q. {r.question}</div>
              <p className="mt-1 whitespace-pre-wrap text-slate-700">{r.answer}</p>
            </div>
          ))}
        </Card>
      ) : (
        <p className="mt-4 text-xs text-slate-400">시험 중 신고한 질문이 오탐으로 확정되면 여기와 "이의신청·신고 내역"에 답변이 공개됩니다.</p>
      )}
    </>
  )
}

/** 모의시험 문항별 결과: 기본은 틀린 문제만, 맞힌 문제는 한 줄로 접는다 */
function ExamItems({ result }: { result: ExamResult }) {
  const [filter, setFilter] = useState<'wrong' | 'all'>('wrong')
  const wrong = result.items.filter((it) => it.chosenChoice !== it.correctChoice).length
  return (
    <Card title={`점수 ${result.score} / ${result.total}`} bodyClassName="pt-0">
      <Tabs<'wrong' | 'all'>
        value={filter}
        onChange={setFilter}
        items={[
          { value: 'wrong', label: `틀린 문제 (${wrong})` },
          { value: 'all', label: `전체 (${result.items.length})` },
        ]}
      />
      {filter === 'wrong' && !wrong && <p className="py-6 text-center text-sm text-emerald-700">모두 맞혔습니다.</p>}
      <ol className="mt-3 space-y-2">
        {result.items.map((it, i) => {
          const ok = it.chosenChoice === it.correctChoice
          if (filter === 'wrong' && ok) return null
          if (ok)
            return (
              <li key={it.examQuestionId} className="flex items-center gap-2 px-1 text-sm text-slate-500">
                <span className="w-6 shrink-0 font-semibold text-slate-400">{i + 1}.</span>
                <Check className="size-4 shrink-0 text-emerald-600" aria-label="정답" />
                <span className="truncate">{it.prompt}</span>
              </li>
            )
          return (
            <li key={it.examQuestionId} className="rounded-lg border border-slate-200 p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{i + 1}. {it.prompt}</span>
                {it.chosenChoice === null ? <Badge><Minus className="size-3" /> 미응답</Badge> : <Badge tone="red"><X className="size-3" /> 오답</Badge>}
              </div>
              <div className="mt-2 space-y-1 text-xs">
                {it.chosenChoice !== null && <div className="rounded-md bg-rose-50 px-2 py-1 text-rose-700">내 답: {it.chosenChoice + 1}. {it.choices[it.chosenChoice]}</div>}
                <div className="rounded-md bg-emerald-50 px-2 py-1 text-emerald-700">정답: {it.correctChoice + 1}. {it.choices[it.correctChoice]}</div>
              </div>
              <div className="mt-2 text-xs text-slate-600">해설: {it.explanation}</div>
            </li>
          )
        })}
      </ol>
    </Card>
  )
}
