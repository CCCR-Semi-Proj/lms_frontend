/**
 * 응시자 PC의 자리 확인 실행기 (V-1·V-2, 운영 경로).
 * 카메라 → 640×480 프레임 → YOLOX-Nano FP32(ONNX Runtime Web WASM 1스레드) → person 박스 → E-Single 보정·E 공간 판정·E-2 시간 판정.
 *
 * - 영상·이미지·텐서는 이 PC 메모리에서만 쓰고 저장하거나 서버로 보내지 않는다. 밖으로 나가는 것은 snapshot의 상태 숫자뿐이다.
 * - 실험 페이지의 A~D 비교·후보 비교·프레임 로그는 넣지 않았다.
 * - 판정 보류·카메라 오류·추론 오류·탭 비활성은 이석이 아니다(apiStateOf 참고).
 */
import * as ort from 'onnxruntime-web/wasm'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import type { ClientSeatState } from '@/api/types'
import { personDetections, preprocess } from './edge/seat.js'
import type { EDisplay } from './edge/seat_time_policy.js'
import { recordDiag } from './diagnostics'
import { FpsMeter, OPERATING, SeatMonitor, TIME_POLICY, apiStateOf, toBoxes, type CalibrationStatus, type ReportSnapshot } from './monitor.js'

ort.env.wasm.numThreads = OPERATING.wasmThreads
ort.env.wasm.wasmPaths = { wasm: wasmUrl }

/** 모델 파일 주소. 배포 방식(정적 파일·S3·CDN)은 인프라 담당과 협의 후 VITE_VISION_MODEL_URL로 바꾼다 */
export const MODEL_URL =
  (import.meta.env.VITE_VISION_MODEL_URL as string | undefined) || `${import.meta.env.BASE_URL}vision/models/${OPERATING.modelFile}`

const RECONNECT_MS = 3000
const RECONNECT_MAX = 20
const NO_FRAME_MS = 5000
const MUTE_MS = 3000

export type SeatPhase =
  | 'idle' // 카메라 꺼짐
  | 'camera' // 카메라 권한·첫 프레임 대기
  | 'model' // 모델 로딩
  | 'first_inference' // 최초 추론 확인
  | 'calibrating' // E-Single 초기 보정
  | 'calibration_failed'
  | 'running' // 판정 중
  | 'camera_error'
  | 'model_error'

export interface SeatSnapshot {
  phase: SeatPhase
  /** E-2 시간 판정 결과 (running에서만) */
  display: EDisplay | null
  raw: string | null
  reason: string | null
  absentS: number
  uncertainS: number
  confirmS: number
  absentHoldS: number
  calibration: CalibrationStatus | null
  cameraError: string | null
  modelError: string | null
  /** 지금 카메라 스트림으로 정상 추론이 한 번 이상 끝났는지 (카메라 재연결 직후에는 false) */
  cameraVerified: boolean
  /** 연속 추론 실패 메시지 (null이면 정상) */
  inferenceError: string | null
  hidden: boolean
  needsRecalibration: string | null
  reconnectTries: number
  /** 카메라 다시 연결 시도가 진행 중인지 (수동·자동 공통, 한 번에 하나만) */
  reconnecting: boolean
  /** 다음 자동 재연결 예정 시각(Date.now 기준). 자동 재연결을 하지 않으면 null */
  nextReconnectAt: number | null
  /** 마지막 재연결 시도가 끝난 시각과 결과 오류 (성공하면 null) */
  lastReconnectAt: number | null
  /** 브라우저 카메라 권한 상태 (Permissions API를 쓸 수 없으면 null) */
  cameraPermission: PermissionState | null
  lastInferenceAt: number | null
  fps: number
  confidence: number | null
  inferenceMs: number | null
  frameSize: [number, number] | null
  stream: MediaStream | null
  apiState: ClientSeatState | null
}

const errName = (e: unknown) => (e as Error)?.name || String(e)

function cameraMessage(e: unknown) {
  const n = errName(e)
  if (n === 'NotAllowedError') return '카메라 권한이 거부되었습니다. 브라우저 주소창의 카메라 권한을 허용한 뒤 다시 시도하세요.'
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return '사용할 수 있는 카메라가 없습니다.'
  if (n === 'NotReadableError') return '다른 프로그램이 카메라를 쓰고 있습니다.'
  if (n === 'SecurityError' || !window.isSecureContext) return '카메라는 HTTPS 또는 localhost에서만 쓸 수 있습니다.'
  if (n === 'NO_FRAMES') return '카메라 영상이 들어오지 않습니다.'
  return `카메라를 열 수 없습니다 (${n}).`
}

export class EdgeSeatRuntime {
  private listeners = new Set<() => void>()
  private snap: SeatSnapshot
  private monitor = new SeatMonitor()
  private fpsMeter = new FpsMeter(10_000)
  private session: ort.InferenceSession | null = null
  private sessionLoading: Promise<ort.InferenceSession> | null = null
  private stream: MediaStream | null = null
  private video: HTMLVideoElement | null = null
  private ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null
  private deviceId: string | null = null
  private loopTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private muteTimer: ReturnType<typeof setTimeout> | null = null
  private noFrameSince: number | null = null
  private busy = false
  private generation = 0
  private consecutiveErrors = 0
  /** 지금 카메라 스트림으로 추론이 한 번이라도 성공했는지 */
  private frameVerified = false
  /** 재연결 시도 중복 방지 (자동 타이머와 버튼이 동시에 getUserMedia를 부르지 않게) */
  private connecting = false
  private permissionStatus: PermissionStatus | null = null
  private onVisibility = () => this.visibilityChanged()
  private onPermission = () => this.permissionChanged()

  constructor() {
    this.snap = this.initial()
  }

  private initial(): SeatSnapshot {
    return {
      phase: 'idle', display: null, raw: null, reason: null, absentS: 0, uncertainS: 0, confirmS: TIME_POLICY.confirmS,
      absentHoldS: TIME_POLICY.absentHoldS, calibration: null, cameraError: null, modelError: null, cameraVerified: false, inferenceError: null,
      hidden: typeof document !== 'undefined' && document.hidden, needsRecalibration: null, reconnectTries: 0,
      reconnecting: false, nextReconnectAt: null, lastReconnectAt: null, cameraPermission: null,
      lastInferenceAt: null, fps: 0, confidence: null, inferenceMs: null, frameSize: null, stream: null, apiState: null,
    }
  }

  /* ---------- 구독 (useSyncExternalStore) ---------- */
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getSnapshot = () => this.snap

  private set(patch: Partial<SeatSnapshot>) {
    const next = { ...this.snap, ...patch }
    const cameraOk = !!this.stream && !['idle', 'camera', 'camera_error'].includes(next.phase)
    if (['idle', 'camera'].includes(next.phase)) {
      // 준비 전(idle)·카메라 여는 중(camera)에는 아직 결과가 없으므로 null(전송 안 함). 세션 복원 직후 가짜 camera_error 방지.
      next.apiState = null
    } else if (cameraOk && !this.frameVerified && next.phase !== 'model_error') {
      // 카메라를 (다시) 연 뒤 첫 추론이 성공하기 전: 이전 전송 상태를 유지한다.
      // 재연결 직후 옛 lastInferenceAt으로 present를 먼저 보내면 서버가 '추론 장애'로 판단하므로, 첫 추론 시각과 함께 보낸다.
      next.apiState = this.snap.apiState
    } else {
      next.apiState = apiStateOf({ cameraOk, display: next.phase === 'running' ? next.display : null })
    }
    next.cameraVerified = cameraOk && this.frameVerified
    next.fps = this.fpsMeter.fps(performance.now())
    this.snap = next
    this.listeners.forEach((l) => l())
  }

  /** 서버 전송용 숫자 (영상 없음) */
  report(): ReportSnapshot {
    const s = this.snap
    return { apiState: s.apiState, fps: this.fpsMeter.fps(performance.now()), lastInferenceAt: s.lastInferenceAt, confidence: s.apiState === 'present' ? s.confidence : null }
  }

  get ready() {
    return this.snap.phase === 'running' && !this.snap.needsRecalibration
  }

  /* ---------- 준비: 카메라 → 모델 → 최초 추론 → 초기 보정 ---------- */
  async prepare() {
    const gen = this.generation
    document.addEventListener('visibilitychange', this.onVisibility)
    void this.watchPermission(gen)
    if (!this.stream) {
      this.set({ phase: 'camera', cameraError: null })
      try {
        await this.openCamera(gen)
      } catch (e) {
        if (gen !== this.generation) return
        this.set({ phase: 'camera_error', cameraError: cameraMessage(e) })
        return
      }
    }
    if (gen !== this.generation) return
    this.set({ phase: 'model', modelError: null })
    try {
      await this.loadModel()
    } catch (e) {
      if (gen !== this.generation) return
      this.set({ phase: 'model_error', modelError: `모델을 불러오지 못했습니다: ${(e as Error)?.message ?? e}` })
      return
    }
    if (gen !== this.generation) return
    this.set({ phase: 'first_inference' })
    this.schedule(0)
  }

  /** 초기 보정 다시 하기 (실패·해상도 변경·카메라 변경 시) */
  recalibrate() {
    if (!this.stream || !this.session) return void this.prepare()
    this.monitor.startCalibration(performance.now(), this.deviceId)
    this.set({ phase: 'calibrating', needsRecalibration: null, display: null, calibration: this.monitor.calibration(performance.now()) })
    this.schedule(0)
  }

  /** 카메라 다시 연결 (사용자 버튼). 이미 시도 중이면 그 결과를 기다린다 */
  reconnect() {
    if (this.connecting) return
    this.clearReconnect()
    this.set({ reconnectTries: 0 })
    void this.tryReconnect(true)
  }

  /* ---------- 카메라 권한 ---------- */
  private async watchPermission(gen: number) {
    if (this.permissionStatus || !navigator.permissions?.query) return
    try {
      const status = await navigator.permissions.query({ name: 'camera' as PermissionName })
      if (gen !== this.generation) return
      this.permissionStatus = status
      status.addEventListener('change', this.onPermission)
      this.set({ cameraPermission: status.state })
    } catch {
      // Permissions API에서 camera를 지원하지 않는 브라우저: 권한 상태 없이 기존 재연결만 쓴다
    }
  }

  /** 주소창에서 권한을 바꾸면: 차단이면 자동 재시도를 멈추고, 허용으로 바뀌면 바로 다시 연결한다 */
  private permissionChanged() {
    const state = this.permissionStatus?.state ?? null
    this.set({ cameraPermission: state })
    if (this.snap.phase !== 'camera_error') return
    if (state === 'denied') {
      this.clearReconnect()
    } else if (!this.connecting) {
      this.clearReconnect()
      this.set({ reconnectTries: 0 })
      void this.tryReconnect(false)
    }
  }

  /** 시험 제출·화면 이탈: 루프·타이머·리스너·카메라 track·모델 세션 정리 */
  stop() {
    this.generation++
    if (this.loopTimer) clearTimeout(this.loopTimer)
    this.loopTimer = null
    this.clearReconnect()
    if (this.muteTimer) clearTimeout(this.muteTimer)
    this.muteTimer = null
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.permissionStatus?.removeEventListener('change', this.onPermission)
    this.permissionStatus = null
    this.connecting = false
    this.closeCamera()
    const s = this.session
    this.session = null
    this.sessionLoading = null
    s?.release().catch(() => {})
    this.monitor = new SeatMonitor()
    this.fpsMeter = new FpsMeter(10_000)
    this.consecutiveErrors = 0
    this.busy = false
    this.snap = this.initial()
    this.listeners.forEach((l) => l())
  }

  /* ---------- 카메라 ---------- */
  private async openCamera(gen: number) {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('getUserMedia 없음'), { name: window.isSecureContext ? 'NotFoundError' : 'SecurityError' })
    const stream = await navigator.mediaDevices.getUserMedia({ video: { ...OPERATING.camera }, audio: false })
    if (gen !== this.generation || this.stream) {
      // 화면이 닫혔거나 이미 다른 시도로 카메라가 열렸으면 새 스트림은 바로 닫는다 (중복 스트림 방지)
      stream.getTracks().forEach((t) => t.stop())
      return
    }
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.srcObject = stream
    await video.play()
    const t0 = performance.now()
    while (!video.videoWidth && performance.now() - t0 < NO_FRAME_MS) await new Promise((r) => setTimeout(r, 100))
    if (!video.videoWidth) {
      stream.getTracks().forEach((t) => t.stop())
      throw Object.assign(new Error('no frames'), { name: 'NO_FRAMES' })
    }
    const track = stream.getVideoTracks()[0]
    track.addEventListener('ended', () => gen === this.generation && this.cameraLost('카메라 연결이 끊겼습니다.'))
    track.addEventListener('mute', () => {
      if (gen !== this.generation) return
      if (this.muteTimer) clearTimeout(this.muteTimer)
      this.muteTimer = setTimeout(() => this.cameraLost('카메라 영상이 멈췄습니다.'), MUTE_MS)
    })
    track.addEventListener('unmute', () => this.muteTimer && clearTimeout(this.muteTimer))
    this.stream = stream
    this.video = video
    this.deviceId = track.getSettings().deviceId || null
    this.noFrameSince = null
    this.frameVerified = false
    this.fpsMeter.reset(performance.now())
    this.set({ stream, cameraError: null, frameSize: [video.videoWidth, video.videoHeight] })
  }

  private closeCamera() {
    this.stream?.getTracks().forEach((t) => t.stop())
    if (this.video) {
      this.video.pause()
      this.video.srcObject = null
    }
    this.stream = null
    this.video = null
    this.ctx = null
    this.frameVerified = false
  }

  /** 카메라 오류: 판정을 멈추고(이석 아님) 3초마다 다시 연결한다 (검증 페이지와 같은 복구 방식) */
  private cameraLost(reason: string) {
    if (!this.stream && this.snap.phase === 'camera_error') return
    this.closeCamera()
    this.monitor.pause(performance.now() / 1000)
    this.set({ phase: 'camera_error', cameraError: reason, stream: null, display: null, confidence: null, reconnectTries: 0, lastReconnectAt: null })
    this.scheduleReconnect()
  }

  /** 자동 재연결 예약. 권한이 차단된 동안에는 시도해도 바로 실패하므로 예약하지 않고 권한 변경을 기다린다 */
  private scheduleReconnect() {
    this.clearReconnect()
    if (this.snap.reconnectTries >= RECONNECT_MAX || this.snap.cameraPermission === 'denied') return
    this.reconnectTimer = setTimeout(() => void this.tryReconnect(false), RECONNECT_MS)
    this.set({ nextReconnectAt: Date.now() + RECONNECT_MS })
  }

  private clearReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    if (this.snap.nextReconnectAt != null) this.set({ nextReconnectAt: null })
  }

  private async tryReconnect(manual: boolean) {
    if (this.connecting) return
    const gen = this.generation
    this.connecting = true
    this.reconnectTimer = null
    this.set({ reconnectTries: this.snap.reconnectTries + (manual ? 0 : 1), reconnecting: true, nextReconnectAt: null })
    try {
      await this.openCamera(gen)
    } catch (e) {
      if (gen !== this.generation) return
      this.connecting = false
      this.set({ phase: 'camera_error', cameraError: cameraMessage(e), reconnecting: false, lastReconnectAt: Date.now() })
      this.scheduleReconnect()
      return
    }
    if (gen !== this.generation) return
    this.connecting = false
    this.set({ reconnectTries: 0, reconnecting: false, lastReconnectAt: Date.now() })
    if (!this.session) return void this.prepare()
    // 같은 카메라·같은 해상도면 보정을 유지하고, 아니면 다시 보정한다
    const blocked = this.monitor.blocked(this.deviceId)
    if (this.snap.calibration?.state === 'ok' && !blocked) this.set({ phase: 'running' })
    else this.recalibrate()
    this.schedule(0)
  }

  /* ---------- 모델 ---------- */
  private loadModel() {
    if (this.session) return Promise.resolve(this.session)
    this.sessionLoading ??= ort.InferenceSession.create(MODEL_URL, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }).then(
      (s) => (this.session = s),
      (e) => {
        this.sessionLoading = null
        throw e
      },
    )
    return this.sessionLoading
  }

  /* ---------- 추론 루프 (1,000 ms) ---------- */
  private schedule(delayMs: number) {
    if (this.loopTimer) clearTimeout(this.loopTimer)
    const gen = this.generation
    this.loopTimer = setTimeout(() => void this.tick(gen), delayMs)
  }

  private visibilityChanged() {
    if (document.hidden) this.monitor.pause(performance.now() / 1000)
    this.set({ hidden: document.hidden })
  }

  private async tick(gen: number) {
    if (gen !== this.generation || this.busy) return
    const started = performance.now()
    this.busy = true
    try {
      await this.step(started)
    } finally {
      this.busy = false
      if (gen === this.generation && this.session) this.schedule(Math.max(0, OPERATING.intervalMs - (performance.now() - started)))
    }
  }

  private async step(now: number) {
    const tS = now / 1000
    // 탭이 보이지 않으면 추론하지 않는다: 마지막 추론 시각을 갱신하지 않으므로 서버가 15초 뒤 추론 장애로 표시한다
    if (document.hidden) {
      this.monitor.pause(tS)
      return this.set({ hidden: true })
    }
    const video = this.video
    if (!this.stream || !video || !this.session) return
    if (!video.videoWidth || video.readyState < 2) {
      this.noFrameSince ??= now
      if (now - this.noFrameSince > NO_FRAME_MS) this.cameraLost('카메라 영상 프레임이 들어오지 않습니다.')
      return
    }
    this.noFrameSince = null
    const w = video.videoWidth
    const h = video.videoHeight
    if (!this.ctx || this.ctx.canvas.width !== w || this.ctx.canvas.height !== h) {
      const canvas: OffscreenCanvas | HTMLCanvasElement =
        typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })
      this.ctx = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D
    }
    let boxes
    try {
      this.ctx.drawImage(video, 0, 0)
      const { data } = this.ctx.getImageData(0, 0, w, h)
      const [ih, iw] = OPERATING.inputSize
      const { tensor, letterbox } = preprocess(data, w, h, ih, iw)
      const s = this.session
      const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', tensor, [1, 3, ih, iw]) })
      const raw = out[s.outputNames[0]].data as Float32Array
      boxes = toBoxes(personDetections(raw, letterbox, OPERATING.scoreThreshold, OPERATING.nmsThreshold))
    } catch (e) {
      // 추론 실패: 판정을 멈춘다(이석 아님). 마지막 추론 시각은 갱신하지 않는다.
      this.consecutiveErrors++
      this.monitor.pause(tS)
      return this.set({ inferenceError: this.consecutiveErrors >= 3 ? `추론 오류 (${errName(e)}) — 계속 다시 시도합니다.` : this.snap.inferenceError })
    }
    if (!this.stream || this.video !== video) return // 처리 중 카메라가 바뀌었으면 버린다
    const done = performance.now()
    this.consecutiveErrors = 0
    this.frameVerified = true
    this.fpsMeter.tick(done)
    const base: Partial<SeatSnapshot> = { lastInferenceAt: Date.now(), inferenceMs: Math.round(done - now), inferenceError: null, hidden: false, frameSize: [w, h] }

    if (this.snap.phase === 'first_inference') {
      // 최초 추론 성공 → 초기 보정 시작
      this.monitor.startCalibration(done, this.deviceId)
      this.set({ ...base, phase: 'calibrating', calibration: this.monitor.calibration(done) })
    }
    const r = this.monitor.frame(boxes, w, h, done / 1000, done)
    const cal = this.monitor.calibration(done)
    // 개발 모드 전용 숫자 로그 (영상·이미지 없음, 서버 전송 없음, 운영 빌드에서는 제거됨)
    if (import.meta.env.DEV) recordDiag({ t: Date.now(), phase: this.snap.phase, frame: [w, h], ms: Math.round(done - now), r, profile: this.monitor.profile })
    if (this.snap.phase === 'calibrating') {
      if (cal.state === 'ok') return this.set({ ...base, phase: 'running', calibration: cal, display: null, needsRecalibration: null })
      if (cal.state === 'failed') return this.set({ ...base, phase: 'calibration_failed', calibration: cal })
      return this.set({ ...base, calibration: cal })
    }
    if (this.snap.phase !== 'running') return this.set(base)
    const blocked = this.monitor.blocked(this.deviceId)
    const needs = blocked ?? (r.needsRecalibration ? r.reason ?? '재보정 필요' : null)
    this.set({
      ...base, display: r.display, raw: r.raw, reason: r.reason, absentS: r.absentS, uncertainS: r.uncertainS,
      confidence: r.confidence, needsRecalibration: needs,
    })
  }
}
