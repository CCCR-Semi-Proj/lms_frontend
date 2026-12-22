// 운영용 좌석 판정 코어 (브라우저 API 없음 → node --test로 확인).
// 판정 자체는 edge/의 검증 원본(E-Single 보정 + E 공간 판정 + E-2 시간 판정)을 그대로 호출만 한다.
// 영상·이미지·텐서는 다루지 않고 박스 좌표 숫자만 받는다.
import { ECalibrator, decideE, E_DEFAULTS, features } from './edge/seat_estate.js';
import { TIME_CANDIDATES, newPolicyState, updatePolicy } from './edge/seat_time_policy.js';

/** 운영 설정 (최종 확정값). 실험 페이지의 비교 후보·로그는 쓰지 않는다. */
export const OPERATING = Object.freeze({
  modelFile: 'yolox_nano_fp32.onnx',
  modelVersion: 'yolox-nano-fp32',
  modelSha256: '24870a955c3b245df22197af2efd95abbbd319aa0cf402f199bcfbd7f2792891',
  modelBytes: 3713684,
  inputSize: [416, 416],
  scoreThreshold: 0.3,
  nmsThreshold: 0.45,
  intervalMs: 1000,
  camera: { width: 640, height: 480 },
  wasmThreads: 1,
  calibration: { mode: 'single', normalFrames: 10, waitMs: 3000 },
  timePolicy: 'E-2',
});

export const TIME_POLICY = TIME_CANDIDATES.find((p) => p.name === OPERATING.timePolicy);

/** 후처리 결과(점수 기준 전) → E 입력 박스. 검증 페이지와 같이 conf 초과만 쓴다. */
export function toBoxes(dets, conf = OPERATING.scoreThreshold) {
  return dets.filter((d) => d.score > conf).map((d) => ({ box: [d.x1, d.y1, d.x2, d.y2], score: d.score }));
}

/**
 * 화면 판정 상태 → 서버 전송 상태.
 * API는 present/absent/camera_error만 받는다. present는 '이석이 확정되지 않음'이라는 뜻으로 쓴다.
 * - 카메라 문제 → camera_error
 * - E-2로 확정된 이석(absent)만 → absent
 * - 착석·이석 확인 중·판정 보류·판정 일시 중지(탭 비활성·추론 오류·보정 중) → present
 */
export function apiStateOf({ cameraOk, display }) {
  if (!cameraOk) return 'camera_error';
  return display === 'absent' ? 'absent' : 'present';
}

export class SeatMonitor {
  constructor() {
    this.cal = new ECalibrator(E_DEFAULTS, { normalFrames: OPERATING.calibration.normalFrames, extraFrames: 6, waitMs: OPERATING.calibration.waitMs });
    this.profile = null;
    this.policy = newPolicyState();
  }

  /** E-Single 초기 보정 시작(재보정 포함). 이전 판정 상태는 버린다. */
  startCalibration(nowMs, deviceId = null) {
    this.cal.start('single', [], nowMs, deviceId);
    this.profile = null;
    this.policy = newPolicyState();
  }

  get calibrating() { return this.cal.state === 'waiting' || this.cal.state === 'collecting'; }

  calibration(nowMs) {
    const s = this.cal.summary(nowMs);
    return { state: s.state, collected: s.collected, target: s.target, waitLeftMs: Math.round(s.wait_left_ms),
      reason: this.cal.state === 'failed' ? (this.cal.profile?.reason ?? '보정 실패') : null };
  }

  /** 카메라가 바뀌었으면 보정을 다시 해야 한다 (검증 페이지와 같은 규칙) */
  blocked(deviceId) { return this.cal.blocked(deviceId); }

  /** 추론을 쉬는 구간(탭 비활성·카메라 오류·추론 오류): 시간 판정을 멈추고 그 간격을 세지 않는다 */
  pause(tS) {
    if (this.profile) updatePolicy(this.policy, 'unavailable', tS, TIME_POLICY);
  }

  /**
   * 추론 1회 결과로 상태를 갱신한다.
   * @returns {{ display: string, raw: string|null, reason: string|null, absentS: number, uncertainS: number,
   *   confidence: number|null, needsRecalibration: boolean, event: string|null }}
   */
  frame(boxes, w, h, tS, nowMs) {
    if (this.calibrating) {
      this.cal.frame(boxes, w, h, nowMs);
      if (this.cal.state === 'ok') this.profile = this.cal.profile;
      return { display: 'unavailable', raw: null, reason: '보정 중', absentS: 0, uncertainS: 0, confidence: null, needsRecalibration: false, event: null };
    }
    if (!this.profile) {
      return { display: 'unavailable', raw: null, reason: '보정 전', absentS: 0, uncertainS: 0, confidence: null, needsRecalibration: false, event: null };
    }
    const de = decideE(boxes, w, h, this.profile, E_DEFAULTS);
    const st = updatePolicy(this.policy, de.state, tS, TIME_POLICY);
    return {
      display: st.output, raw: de.state, reason: de.reason ?? null, absentS: st.absent_s, uncertainS: st.uncertain_s,
      confidence: de.chosen != null ? boxes[de.chosen].score : null, needsRecalibration: !!de.needs_recalibration, event: st.event,
      verdicts: boxVerdicts(boxes, de, w, h),
    };
  }
}

/** 진단용 숫자: 박스별 정규화 좌표·면적·점수와 E 판정 근거 (영상 없음) */
function boxVerdicts(boxes, de, w, h) {
  return boxes.map((b, i) => {
    const f = features(b.box, w, h);
    const v = de.boxes?.[i];
    const r3 = (x) => Math.round(x * 1000) / 1000;
    return { score: r3(b.score), cx: r3(f.cx), cy: r3(f.cy), w: r3(f.w), h: r3(f.h), area: r3(f.area), verdict: v?.verdict ?? null, rule: v?.rule ?? null, chosen: de.chosen === i };
  });
}

/**
 * 최근 windowMs 동안 성공한 추론 수로 계산한 실제 FPS.
 * reset(nowMs) 뒤(카메라 재연결 등)에는 그 시점부터 지난 시간(최소 1초)으로 나눠, 복구 직후 값이 10초 평균 때문에 낮게 보이지 않게 한다.
 */
export class FpsMeter {
  constructor(windowMs = 10_000) { this.windowMs = windowMs; this.times = []; this.since = null; }
  reset(nowMs) { this.times = []; this.since = nowMs; }
  tick(nowMs) { this.times.push(nowMs); this.trim(nowMs); }
  trim(nowMs) { while (this.times.length && nowMs - this.times[0] > this.windowMs) this.times.shift(); }
  fps(nowMs) {
    this.trim(nowMs);
    const span = this.since == null ? this.windowMs : Math.min(this.windowMs, Math.max(1000, nowMs - this.since));
    return Math.round((this.times.length / (span / 1000)) * 100) / 100;
  }
}

/**
 * POST /vision/events 메시지 생성 규칙 (영상 없음, 상태 숫자만).
 * - 전송 상태가 바뀌면 즉시 state_change, stateSince는 그때 갱신
 * - sentAt은 inference 메시지끼리 항상 증가 (서버가 sentAt <= last_sent_at 메시지를 무시하므로)
 * - lastInferenceAt은 실제 추론 성공 시각만. 없으면 보내지 않는다 (임의 갱신 금지)
 * - confidence는 착석 근거 박스가 있을 때만
 * - 서버가 409 SESSION_CLOSED를 주면 closed → 더 보내지 않는다
 * - 상태가 같아도 추론이 RESUME_GAP_MS 넘게 끊겼다가 다시 성공하면 새 lastInferenceAt을 담은 heartbeat를 바로 보낸다
 *   (다음 정기 heartbeat까지 서버가 옛 추론 시각으로 '추론 장애'를 유지하지 않도록)
 */
export const RESUME_GAP_MS = 5_000;

export class VisionReportState {
  constructor(examSessionId, modelVersion = OPERATING.modelVersion) {
    this.examSessionId = examSessionId;
    this.modelVersion = modelVersion;
    this.state = null;
    this.stateSince = null;
    this.lastSentAt = 0;
    this.closed = false;
    this.lastObservedInferenceAt = null;
  }

  stamp(nowMs) {
    const t = Math.max(Math.floor(nowMs), this.lastSentAt + 1);
    this.lastSentAt = t;
    return new Date(t).toISOString();
  }

  /** 스냅숏을 반영한다. 전송 상태가 바뀌면 state_change 메시지를, 아니면 null을 돌려준다. */
  update(snap, nowMs) {
    if (this.closed) return null;
    // apiState null = 카메라 준비 결과가 아직 없음(세션 복원 직후 등). 추측해서 보내지 않고 이전 상태를 유지한다.
    if (snap.apiState == null || snap.apiState === this.state) return null;
    this.state = snap.apiState;
    this.stateSince = new Date(Math.floor(nowMs)).toISOString();
    return this.message('inference', 'state_change', snap, nowMs);
  }

  /**
   * 실시간 스냅숏(추론·카메라 상태가 바뀔 때마다)을 반영한다.
   * 전송 상태가 바뀌면 state_change, 같은 상태에서 추론이 다시 성공했는데 직전 성공과 RESUME_GAP_MS 넘게 떨어져 있으면
   * inference heartbeat, 그 밖에는 null. 추론이 실패하는 동안에는 lastInferenceAt이 그대로라 아무것도 보내지 않는다.
   */
  observe(snap, nowMs) {
    if (this.closed) return null;
    const prev = this.lastObservedInferenceAt;
    if (snap.lastInferenceAt != null) this.lastObservedInferenceAt = snap.lastInferenceAt;
    const changed = this.update(snap, nowMs);
    if (changed || this.state == null || snap.lastInferenceAt == null || prev == null) return changed;
    if (snap.lastInferenceAt - prev > RESUME_GAP_MS) return this.message('inference', 'heartbeat', snap, nowMs);
    return null;
  }

  heartbeat(source, snap, nowMs) {
    if (this.closed) return null;
    // 아직 보낸 상태가 없으면 heartbeat 대신 첫 state_change를 보낸다(준비 중이면 아무것도 보내지 않음)
    if (this.state == null) return this.update(snap, nowMs);
    return this.message(source, 'heartbeat', snap, nowMs);
  }

  message(source, type, snap, nowMs) {
    const msg = {
      exam_session_id: this.examSessionId, source, type, state: this.state, stateSince: this.stateSince,
      modelVersion: this.modelVersion, fps: snap.fps,
      sentAt: source === 'inference' ? this.stamp(nowMs) : new Date(Math.floor(nowMs)).toISOString(),
    };
    if (snap.lastInferenceAt != null) msg.lastInferenceAt = new Date(snap.lastInferenceAt).toISOString();
    if (this.state === 'present' && snap.confidence != null) msg.confidence = Math.round(snap.confidence * 1000) / 1000;
    return msg;
  }
}
