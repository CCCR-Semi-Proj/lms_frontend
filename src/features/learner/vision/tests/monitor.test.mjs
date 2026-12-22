// 운영 좌석 판정 코어 확인 (가상 박스 좌표, 1,000 ms 주기). 실행: pnpm test:vision
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FpsMeter, OPERATING, RESUME_GAP_MS, SeatMonitor, TIME_POLICY, VisionReportState, apiStateOf, toBoxes } from '../monitor.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const W = 640, H = 480;
const nb = (cx, cy, w, h, score = 0.9) => ({ box: [(cx - w / 2) * W, (cy - h / 2) * H, (cx + w / 2) * W, (cy + h / 2) * H], score });
const NORMAL = nb(0.48, 0.515, 0.93, 0.955, 0.88);
const SIDE = nb(0.8, 0.5, 0.42, 0.99);          // 좌석 밖 → absent 근거
const AMBIG = nb(0.3, 0.7, 0.4, 0.6);           // 근거 부족 → uncertain (no_match)
const BOX = { P: [NORMAL], A: [], S: [SIDE], U: [AMBIG] };

function calibrated() {
  const m = new SeatMonitor();
  m.startCalibration(0, 'cam-1');
  let t = 0;
  while (m.calibrating) { m.frame([NORMAL], W, H, t / 1000, t); t += 1000; }
  return { m, t };
}

// seq: 문자열 한 글자 = 1초 한 프레임. 결과는 표시 상태와 서버 전송 상태
function play(seq, start = { ...calibrated() }) {
  const { m } = start;
  let t = start.t;
  return [...seq].map((c) => {
    const r = c === 'h' ? (m.pause(t / 1000), { display: 'unavailable' }) : m.frame(BOX[c], W, H, t / 1000, t);
    t += 1000;
    return { display: r.display, api: apiStateOf({ cameraOk: true, display: r.display }), r };
  });
}

test('운영 설정이 최종 확정값과 같다', () => {
  assert.equal(OPERATING.modelFile, 'yolox_nano_fp32.onnx');
  assert.equal(OPERATING.intervalMs, 1000);
  assert.deepEqual(OPERATING.camera, { width: 640, height: 480 });
  assert.equal(OPERATING.scoreThreshold, 0.3);
  assert.equal(OPERATING.wasmThreads, 1);
  assert.equal(TIME_POLICY.name, 'E-2');
  assert.equal(TIME_POLICY.confirmS, 1.5);
  assert.equal(TIME_POLICY.legacy, false);
});

test('edge/ 판정 파일이 검증 원본과 같다 (수정 금지)', () => {
  const src = readFileSync(here('../edge/SOURCE.md'), 'utf8');
  for (const f of ['seat.js', 'seat_profile.js', 'seat_estate.js', 'seat_time_policy.js']) {
    const buf = readFileSync(here(`../edge/${f}`));
    const sha = createHash('sha256').update(buf).digest('hex');
    assert.ok(src.includes(sha), `${f} 해시가 SOURCE.md와 다르다`);
    const orig = process.env.YOLO_BROWSER_DIR ? `${process.env.YOLO_BROWSER_DIR}/${f}` : null;
    if (orig && existsSync(orig)) assert.ok(readFileSync(orig).equals(buf), `${f}가 원본과 다르다`);
  }
});

test('E-Single 보정: 3초 대기 후 10프레임 수집, 사람이 없으면 실패하고 재시도할 수 있다', () => {
  const m = new SeatMonitor();
  m.startCalibration(0, 'cam-1');
  assert.equal(m.calibration(0).state, 'waiting');
  assert.equal(m.calibration(1000).waitLeftMs, 2000);
  let t = 0, n = 0;
  while (m.calibrating) { m.frame([NORMAL], W, H, t / 1000, t); t += 1000; n++; }
  assert.equal(m.calibration(t).state, 'ok');
  assert.equal(n, 13);  // 0·1·2초 대기 + 3초부터 10프레임
  const f = new SeatMonitor();
  f.startCalibration(0, 'cam-1');
  t = 0;
  while (f.calibrating) { f.frame([], W, H, t / 1000, t); t += 1000; }
  const c = f.calibration(t);
  assert.equal(c.state, 'failed');
  assert.ok(c.reason);
  assert.equal(apiStateOf({ cameraOk: true, display: f.frame([], W, H, t / 1000, t).display }), 'present'); // 보정 실패는 이석 아님
  f.startCalibration(t, 'cam-1');
  while (f.calibrating) { f.frame([NORMAL], W, H, t / 1000, t); t += 1000; }
  assert.equal(f.calibration(t).state, 'ok');
});

test('착석 중 순간 검출 실패(1초)는 이석으로 보내지 않는다', () => {
  const r = play('PPPAPPP');
  assert.deepEqual(r.map((x) => x.api), Array(7).fill('present'));
  assert.equal(r[3].display, 'absent_pending');
});

test('지속 이석: 첫 이석 근거 2초 뒤(1초 주기에서 1.5초 이상) absent, 복귀는 즉시 present', () => {
  const r = play('PPAAAAAPP');
  assert.deepEqual(r.map((x) => x.display), ['present', 'present', 'absent_pending', 'absent_pending', 'absent', 'absent', 'absent', 'present', 'present']);
  assert.deepEqual(r.map((x) => x.api), ['present', 'present', 'present', 'present', 'absent', 'absent', 'absent', 'present', 'present']);
  assert.equal(r[4].r.event, 'absent_confirmed');
  assert.equal(play('PPSSSSP')[4].api, 'absent');   // 좌석 밖 사람만 보이는 경우도 같다
});

test('판정 보류는 이석으로 보내지 않고, 길어지면 기존 이석 상태를 해제한다', () => {
  const short = play('PPUUPP');
  assert.deepEqual(short.map((x) => x.api), Array(6).fill('present'));
  const long = play('PP' + 'U'.repeat(60));
  assert.ok(long.every((x) => x.api === 'present'));
  assert.equal(long.at(-1).display, 'uncertain');
  const afterAway = play('PAAAA' + 'U'.repeat(8));
  assert.equal(afterAway[4].api, 'absent');
  const firstUnc = afterAway.findIndex((x, i) => i > 4 && x.display === 'uncertain');
  assert.ok(firstUnc > 0, '5초 넘는 보류에서 판정 보류로 바뀐다');
  assert.equal(afterAway[firstUnc].api, 'present');      // 보류 진입 = 연속 이석 해제
  assert.ok(afterAway.slice(5, firstUnc).every((x) => x.api === 'absent'));
});

test('반복 착석·이석', () => {
  const r = play('PAAAAPPAPAAAAP');
  const changes = r.map((x) => x.api).filter((v, i, a) => i === 0 || v !== a[i - 1]);
  assert.deepEqual(changes, ['present', 'absent', 'present', 'absent', 'present']);
});

test('탭 비활성·추론 중단 구간은 이석 시간으로 세지 않는다', () => {
  const r = play('PA' + 'h'.repeat(30) + 'AP');
  assert.ok(r.every((x) => x.api === 'present'));
  assert.equal(r.at(-2).r.absentS, 0);   // 재개 첫 간격은 세지 않음 (이전 근거 0초 유지)
});

test('해상도 변경은 재보정 필요(판정 불가)이며 이석이 아니다', () => {
  const { m, t } = calibrated();
  const r = m.frame([nb(0.5, 0.5, 0.9, 0.9)], 1280, 720, t / 1000, t);
  assert.equal(r.display, 'unavailable');
  assert.equal(r.needsRecalibration, true);
  assert.equal(apiStateOf({ cameraOk: true, display: r.display }), 'present');
  assert.equal(m.blocked('cam-2'), '카메라 변경 - 재보정 필요');
  assert.equal(m.blocked('cam-1'), null);
});

test('카메라 오류는 판정과 관계없이 camera_error', () => {
  for (const d of ['present', 'absent', 'absent_pending', 'uncertain', 'unavailable', null]) {
    assert.equal(apiStateOf({ cameraOk: false, display: d }), 'camera_error');
  }
});

test('confidence는 착석 근거 박스 점수, 이석·보류에서는 없음', () => {
  const r = play('PUA');
  assert.equal(r[0].r.confidence, 0.88);
  assert.equal(r[1].r.confidence, null);
  assert.equal(r[2].r.confidence, null);
});

test('후처리 박스는 conf 0.3 초과만 판정에 쓴다', () => {
  const b = toBoxes([{ x1: 0, y1: 0, x2: 10, y2: 10, score: 0.3 }, { x1: 0, y1: 0, x2: 10, y2: 10, score: 0.31 }]);
  assert.equal(b.length, 1);
});

test('FPS는 최근 10초 동안 실제 성공한 추론 수', () => {
  const f = new FpsMeter(10_000);
  for (let t = 0; t < 10_000; t += 1000) f.tick(t);
  assert.equal(f.fps(9_999), 1);
  assert.equal(f.fps(30_000), 0);  // 추론이 멈추면 0으로 떨어진다
});

test('전송 메시지: 상태가 바뀔 때만 state_change, sentAt 증가, 실제 추론 시각만, 종료 후 전송 안 함', () => {
  const r = new VisionReportState('exs-1');
  const snap = (apiState, extra = {}) => ({ apiState, fps: 1, lastInferenceAt: 1_000, confidence: 0.9, ...extra });
  const a = r.update(snap('present'), 5_000);
  assert.equal(a.type, 'state_change');
  assert.equal(a.state, 'present');
  assert.equal(a.stateSince, new Date(5_000).toISOString());
  assert.equal(a.confidence, 0.9);
  assert.equal(r.update(snap('present'), 6_000), null);
  const hb = r.heartbeat('inference', snap('present'), 6_000);
  assert.equal(hb.type, 'heartbeat');
  assert.equal(hb.stateSince, a.stateSince);
  const b = r.update(snap('absent'), 6_000);              // 같은 ms라도 sentAt은 증가
  assert.ok(b.sentAt > hb.sentAt);
  assert.equal(b.stateSince, new Date(6_000).toISOString());
  assert.equal(b.confidence, undefined);                  // 이석에는 confidence 없음
  const c = r.update(snap('camera_error', { lastInferenceAt: null, fps: 0 }), 7_000);
  assert.equal('lastInferenceAt' in c, false);            // 추론 성공 시각이 없으면 보내지 않음
  const ui = r.heartbeat('exam_ui', snap('camera_error'), 8_000);
  assert.equal(ui.source, 'exam_ui');
  for (const k of Object.keys(c)) {
    assert.ok(['exam_session_id', 'source', 'type', 'state', 'stateSince', 'modelVersion', 'fps', 'lastInferenceAt', 'sentAt', 'confidence'].includes(k), k);
  }
  assert.equal(c.modelVersion, 'yolox-nano-fp32');
  r.closed = true;
  assert.equal(r.update(snap('present'), 9_000), null);
  assert.equal(r.heartbeat('exam_ui', snap('present'), 9_000), null);
});

test('세션 복원 직후 카메라 준비 결과가 없으면(apiState null) 아무것도 보내지 않는다', () => {
  const r = new VisionReportState('exs-restore');
  const pending = { apiState: null, fps: 0, lastInferenceAt: null, confidence: null };
  assert.equal(r.update(pending, 1000), null);
  assert.equal(r.heartbeat('inference', pending, 2000), null);
  assert.equal(r.heartbeat('exam_ui', pending, 3000), null);
  const first = r.update({ apiState: 'present', fps: 0, lastInferenceAt: null, confidence: null }, 4000);
  assert.equal(first.type, 'state_change');
  assert.equal(first.state, 'present');
  // 이미 보낸 상태가 있으면 준비 중(null) 스냅숏은 상태를 바꾸지 않는다
  assert.equal(r.update(pending, 5000), null);
  assert.equal(r.heartbeat('inference', pending, 6000).state, 'present');
});

test('실시간 반영: 카메라 오류 후 첫 추론 성공 시 최신 추론 시각과 상태를 바로 보낸다', () => {
  const r = new VisionReportState('exs-cam');
  const s = (apiState, lastInferenceAt, extra = {}) => ({ apiState, fps: 1, lastInferenceAt, confidence: apiState === 'present' ? 0.9 : null, ...extra });
  assert.equal(r.observe(s('present', 1_000), 1_000).type, 'state_change');
  for (let t = 2_000; t <= 5_000; t += 1_000) assert.equal(r.observe(s('present', t), t), null); // 정상 1초 추론: 추가 전송 없음
  const err = r.observe(s('camera_error', 5_000, { fps: 0 }), 6_000);                            // 카메라 오류: 추론 시각은 그대로
  assert.equal(err.state, 'camera_error');
  // 재연결 후 첫 추론 전: runtime이 이전 전송 상태(camera_error)를 유지하므로 보내지 않는다
  assert.equal(r.observe(s('camera_error', 5_000, { fps: 0 }), 25_000), null);
  const back = r.observe(s('present', 26_000), 26_000);                                          // 첫 추론 성공
  assert.equal(back.type, 'state_change');
  assert.equal(back.state, 'present');
  assert.equal(back.lastInferenceAt, new Date(26_000).toISOString());
  assert.equal(r.observe(s('present', 27_000), 27_000), null);                                   // 중복 전송 없음
});

test('실시간 반영: 같은 상태에서 추론이 끊겼다가 다시 성공하면 heartbeat를 한 번 보낸다', () => {
  const r = new VisionReportState('exs-inf');
  const s = (lastInferenceAt) => ({ apiState: 'present', fps: 1, lastInferenceAt, confidence: 0.9 });
  r.observe(s(1_000), 1_000);
  for (let t = 2_000; t <= 20_000; t += 1_000) assert.equal(r.observe(s(1_000), t), null);      // 추론 실패 중: 시각이 그대로라 보내지 않음
  const hb = r.observe(s(21_000), 21_000);
  assert.equal(hb.type, 'heartbeat');
  assert.equal(hb.source, 'inference');
  assert.equal(hb.lastInferenceAt, new Date(21_000).toISOString());
  assert.equal(r.observe(s(22_000), 22_000), null);
  assert.equal(r.observe(s(22_000 + RESUME_GAP_MS), 22_000 + RESUME_GAP_MS), null);           // 간격이 기준과 같으면 보내지 않음
  r.closed = true;
  assert.equal(r.observe(s(60_000), 60_000), null);
});

test('초기 보정 중에는 사람이 없어도 이석 판정이 나오지 않는다 (보정 실패로 끝남)', () => {
  const m = new SeatMonitor();
  m.startCalibration(0, 'cam');
  const displays = [];
  for (let i = 0; i < 20; i++) displays.push(m.frame([], W, H, i, i * 1000).display);
  assert.ok(!displays.includes('absent'), displays.join(','));
  assert.equal(m.calibration(20000).state, 'failed');
  // 보정 중·보정 실패(running 아님)는 runtime이 display=null로 넘기므로 전송 상태는 present
  assert.equal(apiStateOf({ cameraOk: true, display: null }), 'present');
});

test('FPS: 카메라 재연결(reset) 직후에는 재연결 뒤 지난 시간으로 계산해 10초 평균 때문에 낮게 보이지 않는다', () => {
  const f = new FpsMeter();
  for (let t = 0; t < 10_000; t += 1000) f.tick(t);
  f.reset(20_000);
  assert.equal(f.fps(20_500), 0);         // 재연결 직후 아직 추론 없음
  for (const t of [21_000, 22_000, 23_000]) f.tick(t);
  assert.equal(f.fps(23_000), 1);         // 재연결 후 3초 동안 3회 → 1.0 (10초 평균이면 0.3)
  const plain = new FpsMeter();
  for (let t = 21_000; t <= 40_000; t += 1000) plain.tick(t);
  for (let t = 24_000; t <= 40_000; t += 1000) f.tick(t);
  assert.equal(f.fps(40_000), plain.fps(40_000)); // 10초가 지나면 기존 10초 창 계산과 같다
});

test('진단용 숫자: 박스별 정규화 좌표·면적·점수와 E 판정 근거만 담는다 (영상 없음)', () => {
  const { m, t } = calibrated();
  const r = m.frame([NORMAL, SIDE], W, H, t / 1000, t);
  assert.equal(r.verdicts.length, 2);
  for (const v of r.verdicts) {
    assert.deepEqual(Object.keys(v).sort(), ['area', 'chosen', 'cx', 'cy', 'h', 'rule', 'score', 'verdict', 'w']);
    assert.ok(v.area > 0 && v.area <= 1);
  }
  assert.equal(r.verdicts.filter((v) => v.chosen).length, 1);
});
