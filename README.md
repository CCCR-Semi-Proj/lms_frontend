# LMS 프론트엔드 프로토타입

학습 사이트 AI 서비스의 화면 흐름을 미리 확인하기 위한 React 프로토타입입니다.
화면은 **API 클라이언트만** 호출하고, 지금은 MSW(Mock Service Worker)가 브라우저에서 요청을 가로채 목 데이터로 응답합니다.
백엔드가 준비되면 환경 변수만 바꿔 실제 서버로 붙입니다.

## 로컬 실행 (팀원용)

백엔드 없이 프론트엔드만으로 모든 화면을 볼 수 있습니다. 처음 한 번만 1~3단계를 하면 됩니다.

### 1. 준비물

| 도구 | 버전 | 확인 |
| --- | --- | --- |
| Node.js | 22.12 이상 (`.nvmrc`: 22) | `node -v` |
| pnpm | 10 (`package.json`의 `packageManager`에 고정) | `pnpm -v` |
| 브라우저 | Chrome·Edge 최신 | 카메라 테스트는 localhost에서만 동작 |

Node가 없거나 낮으면 nvm으로 맞춥니다.

```bash
nvm install && nvm use
```

pnpm은 Node에 포함된 corepack으로 켭니다. npm이나 yarn으로 설치하면 lock 파일이 달라지니 pnpm만 씁니다.

```bash
corepack enable
```

### 2. 코드 받기와 설치

```bash
git clone https://github.com/CCCR-Semi-Proj/lms_frontend.git
```

```bash
cd lms_frontend && pnpm install
```

### 3. 환경 변수 파일 만들기

```bash
cp .env.example .env
```

기본값(`VITE_API_MODE=mock`)이면 목 API로 동작합니다. `.env`는 Git에 올라가지 않으니 개인 설정은 여기에만 씁니다.

| 변수 | 값 | 설명 |
| --- | --- | --- |
| `VITE_API_MODE` | `mock` / `real` | `mock`: MSW 목 서버로 응답. `real`: 실제 백엔드로 요청 |
| `VITE_API_BASE_URL` | 기본 `/api` | API 요청 경로. 다른 도메인이면 전체 URL (백엔드에 CORS 필요) |
| `API_PROXY_TARGET` | 예: `http://localhost:8000` | `real` 모드에서 개발 서버가 `/api` 요청을 넘길 백엔드 주소 |

`.env`를 바꾸면 개발 서버를 껐다 켜야 반영됩니다.

### 4. 실행

```bash
pnpm dev
```

http://localhost:5173 에 접속해 로그인 화면의 테스트 계정을 클릭하면 바로 들어갑니다. 비밀번호는 목 모드에서 아무 값이나 됩니다.

### 자주 쓰는 명령

| 명령 | 하는 일 |
| --- | --- |
| `pnpm dev` | 개발 서버 실행 (코드 저장 시 자동 반영) |
| `pnpm typecheck` | 타입 검사. PR 올리기 전에 실행 |
| `pnpm build` | 타입 검사 + 프로덕션 빌드 (`dist/`) |
| `pnpm preview` | 빌드 결과를 로컬에서 확인 |

### 실제 백엔드에 붙이기

백엔드를 로컬(예: 8000번 포트)에서 띄운 뒤 `.env`를 아래처럼 바꾸고 `pnpm dev`를 다시 실행합니다.

```
VITE_API_MODE=real
VITE_API_BASE_URL=/api
API_PROXY_TARGET=http://localhost:8000
```

브라우저는 `localhost:5173/api/...`로 요청하고, 개발 서버가 이를 백엔드로 넘깁니다. 백엔드는 아래 "API 엔드포인트" 표와 `src/api/types/`의 형식을 따르면 됩니다.

### 문제가 생기면

| 증상 | 해결 |
| --- | --- |
| 로그인 화면에 테스트 계정이 안 보이거나 API가 404 | MSW가 아직 안 켜졌습니다. 새로고침(Cmd/Ctrl+Shift+R) 하고, `.env`의 `VITE_API_MODE=mock`과 `public/mockServiceWorker.js` 파일이 있는지 확인 |
| `real`로 바꿨는데 계속 목 데이터가 나옴 | 개발 서버를 재시작하고, 개발자 도구 → Application → Service Workers에서 `mockServiceWorker`를 Unregister |
| 화면 데이터가 꼬였거나 처음부터 다시 하고 싶음 | 왼쪽 아래 **목 데이터 초기화** (또는 개발자 도구에서 localStorage의 `lms-mock-db` 삭제) |
| `pnpm install`에서 Node 버전 오류 | `node -v`가 22.12 이상인지 확인 후 `nvm use` |
| `Found another Vite dev process for this project` | 같은 폴더에서 개발 서버가 이미 실행 중입니다. 다른 터미널의 `pnpm dev`를 끄고 다시 실행 |
| 5173 포트를 다른 프로그램이 사용 중 | `pnpm dev --port 5174` |
| 모의시험 카메라 권한 창이 안 뜸 | `localhost` 주소로 접속했는지 확인 (IP 주소로는 카메라가 막힘). 카메라가 없으면 "가상 카메라 사용" |

| 계정 | 역할 | 상태 |
| --- | --- | --- |
| learner1@lms.test (김하늘) | 수강생 | 1~3단원 완료, 4단원 진행 중 |
| learner2@lms.test (이준호) | 수강생 | 1단원 완료, SAA·K8S 2과목 수강 |
| learner3@lms.test (박서연) | 수강생 | 학습 시작 전 |
| instructor@lms.test (최강사) | 강사 | SAA-C03 담당 |
| admin@lms.test (정관리) | 관리자 | 서비스 관리 |

- 로그인 정보는 탭마다(sessionStorage) 저장됩니다. 탭 두 개에 각각 수강생·관리자로 로그인하면 모의시험과 비전 관제를 동시에 볼 수 있습니다.
- 목 데이터는 localStorage에 저장되어 계정을 바꿔도 이어집니다. 왼쪽 아래 **목 데이터 초기화**로 처음 상태로 돌립니다.

## 기술 스택

| 영역 | 선택 |
| --- | --- |
| 빌드 | Vite 8, React 19, TypeScript |
| 라우팅 | React Router (역할별 라우트 가드) |
| 서버 상태 | TanStack Query (캐시, 폴링, 변경 후 갱신) |
| 클라이언트 상태 | Zustand (로그인 세션, 선택 과목) |
| 목 API | MSW 3 |
| 스타일 | Tailwind CSS 4, lucide-react |
| 차트 | Recharts |

## 구조: 백엔드와의 분리

```
src/
  api/                  ← 백엔드와의 경계. 화면은 여기만 import 한다
    types/              ← 요청·응답 타입 = API 명세 초안
    client.ts           ← fetch 래퍼: baseURL, Bearer 토큰, X-Request-Id, Idempotency-Key, 공통 오류 형식
    endpoints/          ← 도메인별 API 함수
  mocks/                ← 목 서버 (이 폴더를 지워도 화면 코드는 그대로)
    db/                 ← 시드 데이터(content.ts)와 localStorage 저장소
    logic/              ← 목 튜터·하네스, 채점, 비전 상태 판단
    handlers/           ← 엔드포인트별 응답 + 서버 측 RBAC·멱등성 검사
  features/             ← learner / instructor / admin / auth / dev 화면
  components/           ← 레이아웃, 공용 UI
  stores/, routes/, lib/
```

- `VITE_API_MODE=mock`이면 MSW가 켜지고, `real`이면 `VITE_API_BASE_URL`로 실제 요청을 보냅니다 (`.env.example` 참고).
- 화면의 라우트 가드와 별개로 **목 서버도 역할·담당 과목·본인 여부를 검사**합니다. 실제 백엔드도 같은 응답(403/409/412)을 주도록 맞추면 됩니다.
- 모든 요청에 `X-Request-Id`를 붙이고, 응답의 `request_id`, `thread_id`, `approval_id`, `exam_session_id`를 화면에 작게 표시해 추적 식별자 흐름을 확인할 수 있습니다.

### 공통 오류 형식

```json
{ "code": "FORBIDDEN_ROLE", "message": "이 작업은 관리자 역할만 할 수 있습니다.", "request_id": "req_..." }
```

## 화면

| 역할 | 메뉴 | 경로 |
| --- | --- | --- |
| 수강생 | 내 학습 (단원·섹션·완료 + AI 튜터 근거 표시) | `/learn`, `/learn/:unitId` |
| | 진도 보기 (진도율·정답률·약점·학습 코치 자리) | `/progress` |
| | 단원 문제 풀기 (문제은행 20문제 세트: 객관식 + 서술형 → 채점·해설 → 서술형 이의신청) | `/quiz` |
| | 모의시험 (카메라 확인 → 응시 → 튜터 차단·신고 → 결과) | `/exam` |
| | 이의신청·신고 내역 (강사 결정과 사유) | `/my-requests` |
| 강사 | HITL 승인함 (평가·가드레일 탭) | `/ops/inbox` |
| | 처리 이력 | `/ops/history` |
| 관리자 | 시스템 상태, 사용자·권한, 콘텐츠, 하네스 규칙, 모델·비용, 모델 비교·트레이스, 감사 로그, 비전 관제 | `/ops/admin/*` |
| 공통 | 권한 검증 콘솔 (6장 (1) 시나리오를 현재 토큰으로 직접 호출) | `/dev/rbac` |

## 따라 해 볼 흐름

1. **학습 → 단원 문제 → 진도**: 김하늘로 4단원의 마지막 섹션을 완료하고 "단원 문제 풀기"에서 "문제 받기"를 누르면 객관식 18개와 서술형 2개가 나옵니다. 제출하면 정답·해설과 서술형 채점 근거가 나오고 진도 보기의 정답률에 반영됩니다. 다시 받으면 이미 맞힌 문제는 뒤로 밀립니다.
2. **서술형 이의신청**: 세트에 4단원 서술형 "API 파드 두 개가 같은 워커 노드에…"가 나오면 "두 복제본이 한꺼번에 내려가… 서로 다른 서버에서 실행되도록 배치" 식으로 답하면 2/5점이 나옵니다. 이의신청하면 AI 재평가가 5점을 제안하고, 강사 승인 전까지 2점이 유지됩니다. 강사가 정정을 승인하면 점수·진도·신청자 화면이 바뀝니다.
3. **일반 학습 오탐**: 튜터에 "보안그룹을 다 열면 어떻게 되나요?"를 물으면 `POST-SEC-02`로 차단됩니다. 신고 → AI 1차 분류(오탐) → 강사 "오탐 확정"을 거치면 이 신고 한 건에만 예외를 두고 답변을 다시 생성합니다. 같은 규칙에서 오탐 확정이 2건 이상이면 관리자 규칙 개선 검토 목록에 오릅니다.
4. **모의시험 차단**: 1번 문항(가용 영역)을 보면서 "가용 영역이 무슨 뜻인가요?"를 물으면 `POST-EXAM-01`로 차단됩니다(AI 분류: 보류). 오탐이 확정돼도 시험 중에는 답하지 않고, 시험이 끝난 뒤 공개합니다.
5. **자리 확인**: 카메라를 끈 채 시작하면 412로 거부됩니다. "가상 카메라"로 시작한 뒤 "자리 비움"을 누르면 관리자 비전 관제에 10초 뒤 빨간불이 들어옵니다. 수강생 탭을 닫으면 30초 뒤(+화면 갱신 5초) "연결 끊김"으로 바뀌고 상태 변경 이벤트가 남습니다.
6. **권한**: 강사·관리자로 `/dev/rbac`에서 시나리오를 실행해 서버 거부(403/409)를 확인합니다.

## API 엔드포인트 (명세 초안)

| 메서드·경로 | 역할 | 설명 |
| --- | --- | --- |
| `POST /auth/login`, `GET /auth/me` | 공개 / 모두 | 로그인, 내 정보 |
| `GET /courses`, `GET /courses/{id}/units`, `GET /units/{id}` | 수강생 | 과목·단원 |
| `POST /units/{id}/sections/{sid}/complete` | 수강생 | 섹션 완료 (모든 섹션 완료 = 단원 완료) |
| `GET /learners/{userId}/progress?courseId=` | 수강생(본인) | 진도 리포트 |
| `POST /tutor/ask` | 수강생 | 튜터 질문. 차단 시 `status=blocked`, `block.eventId` |
| `POST /units/{id}/quiz-sessions` | 수강생 | 확인 문제 회차 시작(최대 20문항, 서술형 최대 2개, 맞힌 문제는 뒤로). 미완료 단원이면 409 |
| `GET /quiz-sessions`, `GET /quiz-sessions/{id}`, `POST /quiz-sessions/{id}/submit` | 수강생 | 회차 목록·조회·제출(답한 문항마다 답안 행) |
| `GET /quiz-attempts` | 수강생 | 서술형 답안 기록 (이의신청 대상) |
| `POST /appeals`, `GET /appeals` | 수강생 | 이의신청 (Idempotency-Key) |
| `POST /block-reports`, `GET /block-reports` | 수강생 | 차단 신고 (Idempotency-Key) |
| `POST /exams/sessions` | 수강생 | 시험 시작. 카메라 꺼짐이면 412 |
| `GET /exams/sessions/current`, `POST /exams/sessions/{id}/submit`, `GET …/result` | 수강생 | 시험 진행·제출·결과 |
| `POST /vision/events` | 수강생 | 자리 확인 상태·Heartbeat (영상 없음) |
| `GET /hitl/appeals`, `GET /hitl/block-reports` | 강사(담당 과목) | 승인함 |
| `POST /hitl/appeals/{id}/decision` | 강사(담당 과목) | 정정·유지. 202로 재개 작업 등록, 이미 처리됐으면 409 |
| `POST /hitl/block-reports/{id}/decision` | 강사(담당 과목) | 차단 유지·오탐 확정 |
| `/admin/users`, `/admin/permissions` | 관리자 | 계정·역할 |
| `/admin/units`, `/admin/contents`, `…/{docId}/reprocess` | 관리자 | 단원·자료·임베딩 재처리 |
| `/admin/harness/rules`, `…/review-queue`, `…/incidents` | 관리자 | 규칙, 반복 오탐, 보안 위반 |
| `/admin/models/settings` | 관리자 | 기능별 모델, 사용량 상한, 예산 |
| `/admin/audit-logs`, `/admin/evals/dashboard`, `/admin/traces/{requestId}` | 관리자 | 감사 로그, 모델 비교, 트레이스 |
| `/admin/system/status`, `/admin/vision/board` | 관리자 | 시스템 상태, 비전 관제 |

요청·응답 필드는 `src/api/types/`를 기준으로 합니다. ERD 테이블과의 대응과 엔드포인트별 예시는 [docs/API_SPEC.md](docs/API_SPEC.md)에 있습니다.

## 목 데이터의 한계

- 튜터 답변·채점·오탐 분류는 키워드 규칙으로 흉내 낸 것입니다. 실제로는 LangGraph·RAG·LiteLLM이 처리합니다.
- 모델 비교표, 엣지 모델 측정값, 시스템 파드 배치는 예시 값입니다.
- YOLO 추론은 돌리지 않고, 검출 결과를 버튼으로 시뮬레이션합니다. 카메라 미리보기는 실제 `getUserMedia`를 씁니다 (localhost 또는 HTTPS 필요).
- 파드 교체 후 같은 thread_id로 재개하는 검증(A-5)은 실제 백엔드에서 확인해야 합니다.
