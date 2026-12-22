# 모의시험 자리 확인(YOLO) 배포 명세

시험 화면의 자리 확인 기능을 배포할 때 필요한 정적 파일, HTTP 설정, 환경 변수, 배포 후 확인 순서입니다. 기능 설명과 평가 결과는 `lms_backend/edge/yolo/README.md`에 있습니다.

표의 "실측"은 로컬에서 운영 빌드(`vite build` → `vite preview`)를 Chrome으로 열어 Network 기록으로 확인한 값이고, 그 밖은 코드와 설정에서 읽은 요구사항입니다. 실제 AWS 환경에서는 아직 확인하지 않았습니다.

## 1. 정적 파일

| 파일 | 요청 경로 | 크기 · 해시 | 실측 |
|---|---|---|---|
| 모델 `yolox_nano_fp32.onnx` | `/vision/models/yolox_nano_fp32.onnx` (기본값, `VITE_VISION_MODEL_URL`로 변경 가능) | 3,713,684 bytes, SHA-256 `24870a955c3b245df22197af2efd95abbbd319aa0cf402f199bcfbd7f2792891` | 200, 전송 3,390,483 bytes(gzip) |
| ONNX Runtime WASM | `/assets/ort-wasm-simd-threaded-<빌드 해시>.wasm` | 14,848,852 bytes, SHA-256 `4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d` | 200, `application/wasm`, 전송 3,812,780 bytes(gzip) |
| 앱 JS·CSS | `/assets/index-<빌드 해시>.js`, `.css` | 약 1.2 MB / 37 kB (gzip 358 kB / 7 kB) | 200 |
| ONNX Runtime JS 글루 `ort-wasm-simd-threaded.mjs` | — | 앱 JS에 포함 | 요청 없음(별도 배포 불필요) |

- 모델 원본은 `lms_backend/edge/yolo/models/yolox_nano_fp32.onnx`에서 만들며 두 저장소 모두 Git에 올리지 않습니다. 따라서 빌드 산출물에 모델을 넣는 단계가 따로 필요합니다.
  - 방법 A (정적 파일): 빌드 전에 `pnpm vision:model [원본 경로]`로 해시를 확인해 `public/vision/models/`에 복사하면 `dist/vision/models/`에 포함됩니다.
  - 방법 B (S3·CloudFront 등): 모델을 별도 경로에 올리고 빌드할 때 `VITE_VISION_MODEL_URL`에 전체 주소를 넣습니다. 다른 출처라면 CORS가 필요합니다.
  - 어느 방법이든 배포된 파일의 SHA-256이 위 값과 같아야 합니다.
- ONNX Runtime Web은 `onnxruntime-web` 1.31.1로 고정합니다(`package.json`). WASM 빌드(`onnxruntime-web/wasm`), SIMD, 1스레드를 쓰며 WebGPU·WebGL은 쓰지 않습니다.

## 2. HTTP 설정

| 항목 | 요구 | 이유 |
|---|---|---|
| HTTPS | 필수. 인증서 도메인과 접속 주소가 같아야 합니다 | 카메라(`getUserMedia`)는 HTTPS 또는 localhost에서만 열립니다 |
| `.wasm` MIME | `application/wasm` | 다르면 스트리밍 컴파일이 실패해 느린 경로로 넘어가거나 오류가 날 수 있습니다 |
| `.onnx` MIME | `application/octet-stream` 권장 | 코드는 `fetch → arrayBuffer`로 읽어 MIME을 보지 않습니다. 로컬 `vite preview`는 빈 Content-Type으로 응답했고 정상 동작했습니다(실측) |
| 압축 | `.wasm`·`.onnx`에 gzip 또는 br 권장 | 실측 전송량: WASM 14.8 → 3.8 MB, 모델 3.7 → 3.4 MB |
| 캐시 `/assets/*` | `Cache-Control: public, max-age=31536000, immutable` | 파일명에 빌드 해시가 들어갑니다 |
| 캐시 모델 | `no-cache`(ETag·Last-Modified 재검증) 또는 버전이 들어간 경로 + 장기 캐시 | 파일명이 고정입니다. 모델을 바꾸면 `OPERATING.modelVersion`·`modelSha256`도 함께 바꿉니다 |
| 캐시 `index.html` | `no-cache` | 새 빌드 파일을 바로 가리키게 합니다 |
| CORS | 같은 출처면 불필요. 모델을 다른 출처에서 받으면 그 출처에 `Access-Control-Allow-Origin: <LMS 주소>`, `GET` 허용 | 교차 출처 `fetch` |
| COOP/COEP | 불필요 | 1스레드라 `SharedArrayBuffer`를 쓰지 않습니다. `crossOriginIsolated=false`에서 모델 로딩과 추론이 정상 동작했습니다(실측) |
| SPA 라우팅 | `/exam`, `/ops/admin/vision` 등을 `index.html`로 연결 | React Router |
| CSP (사용하는 경우) | `script-src`에 `'wasm-unsafe-eval'`, `connect-src`에 API·모델 출처 | WASM 컴파일, 모델 `fetch` |

## 3. 환경 변수와 빌드

| 변수 | 운영 값 | 설명 |
|---|---|---|
| `VITE_API_MODE` | `real` | `mock`이면 MSW 목 응답이므로 운영에서 쓰지 않습니다 |
| `VITE_API_BASE_URL` | `/api` | 백엔드 라우터 접두사 (백엔드는 기존 `/api/v1`도 지원) |
| `VITE_VISION_MODEL_URL` | 비움(같은 출처 `/vision/models/...`) 또는 모델 전체 URL | 1절 방법 B |
| `VITE_VISION_DEMO` | 비우거나 `false` | `true`면 시연용 가상 카메라 버튼이 보입니다. 운영에서 가상 카메라로 대체하지 않습니다 |
| `API_PROXY_TARGET` | 운영 불필요 | 개발 서버 프록시 전용 |

```bash
pnpm install --frozen-lockfile
pnpm vision:model /path/to/yolox_nano_fp32.onnx   # 방법 A. 해시가 다르면 실패합니다
VITE_API_MODE=real VITE_API_BASE_URL=/api pnpm build   # 결과: dist/
```

- 운영 빌드에는 개발용 진단 도구(`window.__seatDiag`)가 들어가지 않습니다(실측: 번들에서 0회, 페이지에서 `undefined`).
- 백엔드는 API(`POST /api/vision/events`, `GET /api/admin/vision/board`)와 별도로 비전 작업자(`python -m app.safety.vision.worker`, 5초 주기)가 실행 중이어야 관제 상태가 바뀝니다. 작업자는 API와 같은 DB와 `search_path`를 씁니다. 작업자 복제 수와 중복 처리는 백엔드 담당 확인이 필요합니다.

## 4. 배포 후 확인 순서

1. HTTPS 주소에서 수강생으로 로그인해 모의시험 → 동의 → "카메라 켜고 준비 시작"을 누르면 카메라 권한 요청이 뜨는지 확인합니다. 거부하면 시험을 시작할 수 없어야 합니다(412 `CAMERA_REQUIRED`).
2. 개발자 도구 Network에서 `.wasm`이 200 `application/wasm`, `.onnx`가 200이고 크기가 1절과 같은지 확인합니다. 다시 접속했을 때 `/assets/*`는 캐시에서, 모델은 304 또는 캐시로 오는지, `.mjs` 요청이 없는지 확인합니다.
3. 준비 단계 4개(카메라 연결 → 자리 확인 기능 준비 → 카메라 영상 확인 → 좌석 위치 확인)가 끝나고 시험 시작 버튼이 켜지는지 확인합니다.
4. Console에 ONNX Runtime 오류나 CSP 오류가 없는지 확인합니다.
5. Network의 `vision/events` 요청 본문에 영상·이미지·base64가 없는지 확인합니다. 키는 `exam_session_id, source, type, state, stateSince, modelVersion, fps, lastInferenceAt, sentAt, confidence`입니다.
6. 관리자 `/ops/admin/vision`에서 응시 중 → 자리를 비우면 자리 비움 → 복귀 시 응시 중 → 카메라 분리 시 카메라 오류(응시자 화면은 문항이 가려지고, 재연결 후 첫 추론이 끝나면 다시 표시) → 제출 후 목록에서 빠짐을 확인합니다. 서버는 `absent`가 7초 이어지면 자리 비움으로 판정하며, 서버 판정 주기와 화면 조회 주기 때문에 관리자 화면 표시는 이석 후 약 10~20초 걸립니다(시뮬레이션 9.5~19.6초, 로컬 가상 입력 측정 16.8~17.5초).
7. 응시자 브라우저를 강제로 닫으면 약 35초 뒤 연결 끊김으로 바뀌는지 확인합니다(로컬 측정 35.6초·38.7초).

## 5. 배포 전에 정할 것

- 모델 배포 방식(정적 파일 또는 S3·CDN)과 캐시·버전 관리 규칙
- 비전 작업자 배포 형태와 복제 수
- 비전 상태·이벤트 보존 기간
