/**
 * 운영 엣지 모델(YOLOX-Nano FP32)의 측정 결과 요약 (Apple M1 Mac 1대).
 * 출처: lms_backend/edge/yolo/EVALUATION.md (3.4 처리 시간, 3.5 메모리와 CPU, 5.6 방식 비교, 8.1 실제 웹캠).
 * 백엔드 /admin/vision/board의 models는 아직 비어 있어(벤치마크 결과 파일 미연동) 이 값을 따로 보여 준다.
 * 측정하지 않은 값(브라우저 전체 메모리, 저사양 PC, Windows)은 넣지 않는다. CPU는 헤드리스 Chrome renderer 측정값이다.
 */
export const VISION_MODEL_REPORT = {
  model: 'YOLOX-Nano FP32 (yolox_nano_fp32.onnx, 416×416)',
  modelVersion: 'yolox-nano-fp32',
  fileSizeMb: 3.71,
  sha256Prefix: '24870a95',
  runtime: 'onnxruntime-web 1.31.1 · WASM SIMD · 1스레드',
  operating: '추론 1초 주기 · 카메라 640×480 · conf 0.3 · E-Single 보정 · E 공간 판정 · E-2 시간 판정(이석 확정 1.5초)',
  photo: {
    title: '정지 사진 평가 (평가 사진 187장: 착석 115 · 빈 좌석 72, 사진 1장씩)',
    rows: [
      { label: '브라우저 추론 시간 (평균 / p95)', value: '42.3 / 45.5 ms' },
      { label: '전체 처리 시간 (평균 / p95)', value: '45.7 / 50.8 ms' },
      { label: '검출 판정 (ROI 겹침 기준) 정밀도 · 재현율', value: '0.865 · 1.000 (놓친 착석 0)' },
      { label: 'E-Single 판정 (175장, 참고값)', value: '착석 115 중 누락 2 · 보류 3 / 빈 좌석 60 중 오탐 0 · 보류 1 (보정 불가 12장 제외, 서버 전송 기준 오탐 1)' },
      { label: 'Python과 판정 일치', value: '187 / 187' },
    ],
    note: 'E 판정 기준은 같은 사진과 웹캠 로그를 보고 정했으므로 E 결과는 독립된 최종 평가가 아닙니다.',
  },
  webcam: {
    title: '실시간 웹캠 평가 (1초 주기 로그 2개 · 626프레임 · 약 10.4분 · 표시 마커 없음)',
    rows: [
      { label: '추론 시간 (평균 / p50 / p95)', value: '48.1 / 48.2 / 53.8 ms' },
      { label: '프레임 처리 전체 (평균 / p95, 실험용 비교 연산 포함)', value: '64.5 / 74.0 ms' },
      { label: '정상 착석 9분 31초 (572프레임)', value: 'E-2 이석 확정 0회 · 판정 보류 1회 10초' },
      { label: '추론·카메라 오류', value: '0회' },
    ],
    note: '실제 이석·복귀 시각 표시가 없는 로그라 확정 지연은 계산하지 않았습니다. 1초 주기 빈 좌석 측정은 유효한 로그가 없습니다(카메라가 가려진 로그 1개 제외). 500 ms 주기 로그 재분석에서 E-2 확정은 첫 이석 근거 뒤 중앙값 1.5초입니다.',
  },
  /** 요약 지표(아래 상세 표의 값을 그대로 옮긴 것) */
  highlights: [
    { label: '추론 시간 (브라우저 평균)', value: '42.3 ms', sub: '정지 사진 187장, p95 45.5 ms' },
    { label: '착석 재현율', value: '1.000', sub: '놓친 착석 0 · 검출 판정 기준' },
    { label: '검출 정밀도', value: '0.865', sub: 'ROI 겹침 기준' },
    { label: '웹캠 추론·카메라 오류', value: '0회', sub: '실시간 약 10.4분 · 626프레임' },
  ],
  runtimeChips: ['onnxruntime-web 1.31.1', 'WASM SIMD', '1스레드'],
  operatingChips: ['추론 1초 주기', '카메라 640×480', 'conf 0.3', 'E-Single 보정', 'E 공간 판정', 'E-2 시간 판정(이석 확정 1.5초)'],
  comparison: {
    title: 'FP32 · INT8 비교 (브라우저 WASM 1스레드, 평가 사진 187장, 모델별 새 Chrome 프로세스 3회 중앙값)',
    /** better: 값이 더 좋은 쪽. 같으면 same */
    rows: [
      { label: '모델 파일 크기', fp32: '3.71 MB', int8: '1.54 MB', better: 'int8' },
      { label: '추론 시간 (평균 / p95)', fp32: '42.2 / 44.9 ms', int8: '55.4 / 58.0 ms', better: 'fp32' },
      { label: '최대 처리 FPS (연속)', fp32: '22.0', int8: '17.1', better: 'fp32' },
      { label: '실제 FPS (1초 주기)', fp32: '1.02', int8: '1.02', better: 'same' },
      { label: 'WASM 메모리 (세션 생성 후 → 추론 중 최대)', fp32: '19.3 → 27.8 MiB', int8: '19.3 → 33.3 MiB', better: 'fp32' },
      { label: '렌더러 프로세스 footprint (로딩 전 → 예열 후)', fp32: '18 → 86 MiB', int8: '29 → 91 MiB', better: 'fp32' },
      { label: '렌더러 CPU (1초 주기 · 코어 1개=100%)', fp32: '8.1%', int8: '8.6%', better: 'fp32' },
      { label: '검출 판정 정밀도 (Python 기준 동일 설정)', fp32: '0.865', int8: '0.798', better: 'fp32' },
      { label: '검출 판정 재현율', fp32: '1.000', int8: '0.722', better: 'fp32' },
      { label: '놓친 착석', fp32: '0', int8: '32', better: 'fp32' },
      { label: 'Python CPU 최대 RSS', fp32: '153.1 MiB', int8: '152.6 MiB', better: 'int8' },
      { label: 'Python CPU 추론 평균', fp32: '21.9 ms', int8: '11.0 ms', better: 'int8' },
    ],
    note: 'INT8은 1차 정적 양자화 모델(전 층 MinMax)입니다. 브라우저에서 INT8이 FP32보다 느리고 착석 누락이 많아 FP32를 운영 모델로 정했습니다. 렌더러 메모리에는 사진 디코딩 버퍼가 섞여 있어 모델 차이는 WASM 메모리로 봅니다.',
  },
  notMeasured: 'JS Heap·WASM 메모리는 렌더러 프로세스 메모리에 포함되므로 더하지 않습니다. 다른 PC·저사양 PC·Windows·Arm 보드는 측정하지 않았습니다.',
} as const
