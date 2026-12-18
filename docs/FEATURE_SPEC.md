# LMS 프론트엔드 기능 명세

> 기준: 2026-12-18 프로토타입 코드 (ERD 초안 기준으로 정렬, `feat/erd-align`). API 필드와 ERD 테이블 대응은 [API_SPEC.md](API_SPEC.md)를 본다.
> 상태: 프론트엔드 + MSW 목 백엔드. 실제 LangGraph·RAG·LiteLLM·YOLO는 아직 연결 전이다.
> API 경로와 요청·응답 타입의 원본은 `src/api/types`, `src/api/endpoints/index.ts`다. 이 문서와 코드가 다르면 코드가 맞다.
> 엔드포인트별 요청·응답 예시는 [API_SPEC.md](API_SPEC.md)에 있다.

## 0. 읽는 법

- 기능마다 **F-번호**를 붙였다. 작업 일정표·명세서·PR에서 이 번호로 가리키면 된다.
- 각 기능은 **화면 → API → 규칙(완료 기준) → 목 구현 → 백엔드가 할 일** 순서로 적었다.
- **목 구현**은 지금 MSW 핸들러(`src/mocks`)가 흉내 내는 방식이다. 실제 백엔드는 같은 API 규격을 지키면서 이 부분을 진짜 구현으로 바꾼다.
- 괄호 안 번호(A-4, H-7, V-1 등)는 과제 요구사항 번호다.

---

## 1. 역할과 화면 구성

### 1.1 테스트 계정

비밀번호는 아무 값이나 넣으면 된다(목 전용).

| 계정 | 이름 | 역할 | 수강·담당 과목 | 진도 |
| --- | --- | --- | --- | --- |
| learner1@lms.test | 김하늘 | 수강생 | saa | 3단원 완료, 4단원 진행 중 |
| learner2@lms.test | 이준호 | 수강생 | saa, kube | 1단원 완료 |
| learner3@lms.test | 박서연 | 수강생 | saa | 학습 시작 전 |
| instructor@lms.test | 최강사 | 강사 | saa 담당 | — |
| admin@lms.test | 정관리 | 관리자 | — | — |

과목: `saa`(SAA-C03, 6단원), `kube`(K8S-101, 1단원). kube 과목은 "담당 외 과목" 권한 검증용이다.

### 1.2 메뉴와 라우트

| 모드 | 첫 화면 | 메뉴 (라우트) |
| --- | --- | --- |
| 학습자 모드 | `/learn` | 내 학습 `/learn`, `/learn/:unitId` · 진도 보기 `/progress` · 단원 문제 풀기 `/quiz` · 모의시험 `/exam` · 이의신청·신고 내역 `/my-requests` |
| 운영자 모드 · 강사 | `/ops/inbox` | HITL 승인함 `/ops/inbox` · 처리 이력 `/ops/history` |
| 운영자 모드 · 관리자 | `/ops/admin/system` | 시스템 상태 · 사용자·권한 · 콘텐츠 관리 · 하네스 규칙 · 모델·비용 · 모델 비교·트레이스 · 감사 로그 · 비전 관제 (`/ops/admin/*`) |
| 개발용 | — | RBAC 검증 콘솔 `/dev/rbac` (모든 역할 접근 가능, 메뉴에는 없음) |

- 강사와 관리자는 같은 운영자 화면 틀(`AppShell`)을 쓰고, 역할에 따라 메뉴만 다르다.
- 화면 라우트 가드(`RequireRole`)는 다른 역할의 주소로 들어오면 자기 첫 화면으로 보낸다. **이것은 편의일 뿐이고 권한 검사는 서버(목 핸들러)에서 다시 한다.**

---

## 2. 공통 API 규격

| 항목 | 규격 |
| --- | --- |
| 기본 경로 | `/api` (`VITE_API_BASE_URL`) |
| 인증 | `Authorization: Bearer <token>`. 목 토큰은 `mock.<userId>` |
| 요청 ID | 모든 요청에 `X-Request-Id` 헤더를 프론트가 생성해 붙인다 |
| 중복 실행 방지 | 이의신청·신고 생성, 강사 결정 API에 `Idempotency-Key` 헤더. 같은 키로 다시 오면 저장된 응답을 그대로 돌려주고 `Idempotent-Replayed: true` 헤더를 붙인다 |
| 오류 형식 | `{ code, message, request_id }` + HTTP 상태 코드 |
| 401 처리 | 프론트가 로그아웃시키고 로그인 화면으로 보낸다 |
| 추적 식별자 | 튜터 응답 등에 `request_id`, `trace_id`, `thread_id`, `approval_id`, `exam_session_id`를 담아 화면 하단에 표시한다 (H-1) |

### 2.1 오류 코드

| 상태 | code | 언제 |
| --- | --- | --- |
| 400 | `EMPTY_ANSWER`, `EMPTY_REASON`, `INVALID_SCORE`, `INVALID_UNIT`, `EMPTY_FILE`, `NO_THRESHOLD`, `UNKNOWN_MODEL` | 입력값 오류 |
| 401 | `UNAUTHORIZED`, `INVALID_CREDENTIALS` | 토큰 없음·잘못된 로그인 |
| 403 | `FORBIDDEN_ROLE` | 역할이 허용되지 않은 API |
| 403 | `FORBIDDEN_OWNER` | 다른 학습자의 데이터 조회 |
| 403 | `NOT_ENROLLED` | 수강하지 않는 과목 |
| 403 | `NOT_ASSIGNED_COURSE` | 강사가 담당 외 과목 건을 처리 |
| 404 | `NOT_FOUND`, `NO_QUESTION` | 대상 없음 |
| 409 | `ALREADY_DECIDED` | 이미 처리한 이의신청·신고를 다시 결정 |
| 409 | `ALREADY_APPEALED`, `ALREADY_SUBMITTED`, `ALREADY_PROCESSING` | 중복 요청 |
| 409 | `NO_COMPLETED_UNITS`, `UNIT_NOT_COMPLETED` | 완료하지 않은 단원에서 출제·제출 |
| 409 | `EXAM_NOT_ACTIVE`, `EXAM_IN_PROGRESS`, `SESSION_CLOSED` | 시험 상태가 맞지 않음 |
| 412 | `CAMERA_REQUIRED` | 카메라 없이 모의시험 시작 |

---

## 3. 학습자 기능

### F-01 로그인

- **화면**: `/login`. 테스트 계정 목록을 눌러 바로 로그인할 수 있다.
- **API**: `POST /auth/login` → `{ token, user }`, `GET /auth/me`, `GET /auth/test-accounts`(목 전용)
- **규칙**: 로그인 후 역할별 첫 화면으로 이동한다. 토큰과 사용자는 sessionStorage에 저장한다(탭마다 다른 계정 가능).
- **백엔드가 할 일**: 실제 인증(비밀번호 검증, JWT 등)과 `user.role`, `user.courseIds`(수강/담당 과목)를 내려준다. `/auth/test-accounts`는 운영에서 없앤다.

### F-02 학습하기 (단원·섹션·완료)

- **화면**: `/learn`. 왼쪽 단원 목록, 가운데 단원 본문(섹션: 강의·실습·참고), 오른쪽 AI 튜터.
- **API**: `GET /courses`, `GET /courses/:courseId/units`, `GET /units/:unitId`, `POST /units/:unitId/sections/:sectionId/complete`
- **규칙**
  - 섹션마다 "완료" 버튼이 있다. **단원의 모든 섹션을 완료하면 단원 완료**다(완료 기준).
  - 수강하지 않는 과목의 단원은 403 `NOT_ENROLLED`.
- **백엔드가 할 일**: 학습 이력 저장(RDS). 완료 단원 목록은 튜터 검색 범위와 출제 범위의 기준이 되므로 MCP 학습 이력 도구로도 제공한다.

### F-03 AI 튜터

- **화면**: 학습 화면 오른쪽 패널(`TutorPanel`). 모의시험 화면에서도 시험 모드로 쓴다.
- **API**: `POST /tutor/ask`
  - 요청: `{ courseId, threadId?, unitId?, message, mode: 'study'|'exam', examSessionId?, examQuestionId? }`
  - 응답: `{ status: 'answered'|'not_found'|'blocked', answer, citations[], block?, safeMessage, usage?, request_id, trace_id, thread_id, ... }`
- **규칙**
  - **검색 범위 = 완료한 단원 + 지금 보고 있는 단원**(서버 확인). 진행 중인 시험이 있으면 요청 `mode`와 관계없이 시험 정책을 적용하고 완료한 단원만 검색한다. 외부 MCP 검색도 같다.
  - 답변 아래에 근거 문서(단원·문서 ID·버전·발췌·점수)를 보여 준다 (R-2).
  - 범위 안에서 못 찾으면 "자료에서 찾지 못했다"고 답한다. 미완료 단원에 내용이 있으면 "그 단원을 학습한 뒤 다시 질문하라"고 안내한다.
  - 개인정보가 마스킹되면 모델에 실제로 전달된 질문(`safeMessage`)을 보여 준다.
  - 차단되면 걸린 규칙 번호·이름·사유와 **"잘못 차단됐어요" 신고 버튼**을 보여 준다(→ F-07).
  - 첫 질문에서 서버가 `thread_id`를 발급하고, 이후 같은 대화는 그 ID를 보낸다.
  - 응답마다 모델·토큰·지연·비용과 추적 식별자를 표시한다.
- **목 구현**: 키워드 검색으로 섹션을 찾고 문장을 뽑아 답을 만든다. 하네스 규칙은 4장 표를 따른다. 호출마다 트레이스(span)를 저장해 관리자 트레이스 화면에서 볼 수 있다.
- **백엔드가 할 일**: LangGraph 튜터 그래프 + pgvector RAG + LiteLLM(Bedrock) 호출. 하네스 관문(H-3~H-5)과 OpenTelemetry 기록(H-1).

### F-04 진도 보기 (조별 기능: 약점 분석·학습 코치 포함)

- **화면**: `/progress`. 요약 지표(전체 진도율, 완료 단원 수, 서술형 정답률, 연속 학습일), 단원별 진도율·정답률 차트, 약점 단원, 학습 코치 제안.
- **API**: `GET /learners/:userId/progress?courseId=`
- **규칙**
  - **본인만 조회 가능**. 다른 학습자 ID로 요청하면 403 `FORBIDDEN_OWNER`이고 감사 로그에 `access.denied`가 남는다.
  - 진도율 = 완료 섹션 수 ÷ 전체 섹션 수.
  - 정답률은 단원 문제 채점 단위의 평균이다. 객관식은 정답 1·오답 0, 서술형은 **최종 점수**(이의신청 정정 반영) ÷ 배점.
  - 약점 단원 = 정답률 70% 미만인 단원.
  - 학습 코치: 약점 단원 복습 추천 + 다음 학습 단원 안내.
- **백엔드가 할 일**: 같은 집계를 DB에서 계산. 학습 코치를 LLM 기능으로 키울지는 조별 기획에서 결정한다.

### F-05 단원 문제 풀기 (단원별 확인 문제 · 서술형 채점)

과제의 "AI가 질문하기" 화면을 이 기능이 대신한다. 회차마다 서술형이 섞여 있어 서술형 출제·항목별 배점·근거·이의신청 요구사항을 그대로 충족한다.
ERD: QUESTIONS, UNIT_QUIZ_SESSIONS, UNIT_QUIZ_SESSION_ITEMS, QUIZ_ATTEMPTS.

- **화면**: `/quiz` (메뉴 "단원 문제 풀기", 학습 화면의 "단원 문제 풀기" 버튼도 여기로 온다)
  - **단원 선택 → "문제 받기"**: 완료한 단원만 고를 수 있다. 새 회차가 만들어진다(회차 번호는 학습자·단원별 1부터).
  - **풀이**: 객관식은 보기를 고르고, 서술형은 채점 기준을 보며 답안을 쓴다. "n / 20 답함"을 보여 주고, 다 풀지 않고 제출하면 확인을 받는다.
  - **결과**: 정답률, 객관식 정답 수, 서술형 점수(최종 점수), 답한 문항 수. 객관식은 정답·내 선택·해설, 서술형은 채점 기준별 득점·근거와 이의신청. 답하지 않은 문항은 "미응답".
  - **내 풀이 기록**: 회차별 단원·회차 번호·정답률(진행 중이면 "풀이 중")·시각.
- **API**: `POST /units/{unitId}/quiz-sessions`, `GET /quiz-sessions`, `GET /quiz-sessions/{sessionId}`, `POST /quiz-sessions/{sessionId}/submit`, `GET /quiz-attempts`
- **문제은행 규칙**
  - 문항은 **객관식(mcq)**과 **서술형(essay)**이고, **문항마다 단원 하나**에 속한다.
  - 객관식은 보기 2개 이상·정답 1개·배점 1점·해설 필수. 서술형은 채점 기준(항목 ID·평가 내용·배점·인정 조건) 필수.
  - 출제 범위는 **완료한 단원의 활성 문항**. 문항을 고치려면 새 문항으로 등록하고 이전 문항은 비활성화한다.
  - **한 회차는 최대 20문항**: 서술형 최대 2개 + 나머지 객관식. 문항이 모자라면 있는 만큼 낸다.
  - **매번 무작위**로 고르되, **이미 맞힌 문항은 뒤로 미룬다**. 맞힌 문항 = 최종 점수가 만점인 답안이 있는 문항(이의신청 정정 포함).
  - 모의시험도 같은 문제은행의 객관식을 쓴다(F-08).
  - 문항 수(목): 객관식 SAA 단원당 18~19개·K8S 9개, 서술형 SAA 단원당 3~4개·K8S 3개. 총 144개.
- **채점과 저장**
  - **답한 문항마다 답안 행 하나**를 만든다(객관식도 포함). 답하지 않은 문항은 행이 없고 0점이다.
  - 객관식은 제출 즉시 정답 비교로 채점한다. 정답·해설은 제출 전에는 응답에 넣지 않는다.
  - 서술형은 채점 기준별로 채점하고, 최초 채점과 재평가에 같은 기준을 쓴다. 서술형 답안만 이의신청(F-06) 대상이다.
  - 회차 정답률 = (Σ 답안의 최종 점수 ÷ 배점) ÷ 출제 문항 수. 이의신청으로 점수가 정정되면 다시 계산된다.
  - 서술형 응시 상태: `graded` → (이의신청) `appealed` → `corrected` 또는 `maintained`. 객관식은 항상 `graded`.
- **규칙**
  - 미완료 단원이면 409 `UNIT_NOT_COMPLETED`. 회차는 본인 것만(다른 사람 회차는 404), 한 번만 제출(409 `ALREADY_SUBMITTED`).
  - 답안 검증: 회차에 없는 문항, 같은 문항 두 번, 객관식·서술형 답이 함께 오거나 둘 다 없음, 보기 범위 밖, 공백만 있는 서술형은 모두 400이고 아무것도 저장하지 않는다.
- **목 구현**: 서술형은 `src/mocks/db/questionBank.ts`, 객관식은 `src/mocks/db/choiceQuestions.ts`, 출제·결과 계산은 `src/mocks/logic/questionBank.ts`. 서술형 최초 채점은 핵심 용어가 있어야 점수를 주는 "엄격" 채점이다. 세트 방식 이전의 시드 서술형 답안은 1문항짜리 회차로 만들어 두었다.
- **알아 둘 점**: 목 문제은행은 단원당 객관식이 18~19개뿐이라 한 회차에 그 단원 객관식이 거의 다 들어간다. 실제 문제은행은 단원당 20문항보다 넉넉히 넣어야 무작위·우선순위가 의미 있다.
- **백엔드가 할 일**: QUESTIONS·회차·답안 테이블, 문제은행 MCP 도구(출제 후보 조회), 서술형 LLM 채점 노드. 문항 추가는 직접 작성하거나 LLM 생성 후 검수해 넣는다.

### F-06 서술형 이의신청 (A-4)

- **화면**: `/quiz` 결과 카드의 "이의신청" → 사유 입력. 처리 상태와 최종 결과는 `/quiz`와 `/my-requests`에서 본다.
- **API**: `POST /appeals` (Idempotency-Key), `GET /appeals`
- **규칙**
  - 본인 답안만, 답안당 한 번만 신청한다(409 `ALREADY_APPEALED`). 사유는 필수다.
  - 접수되면 AI가 채점 항목별로 **답안 문장·출처·제안 점수·이유**를 정리한 뒤 강사 결정을 기다린다(`pending_instructor`).
  - **강사 결정 전까지 기존 점수를 유지**한다.
  - 결과(정정/유지, 최종 점수, 처리자, 시각, 사유)를 신청자에게 표시한다.
- **상태 전이**: `ai_reviewing` → `pending_instructor` → `corrected` | `maintained`
- **목 구현**: 재평가는 풀어 쓴 표현까지 인정하는 "관대" 채점으로, 용어 차이로 빠진 점수를 찾아 제안한다. 감사 로그에 `hitl.interrupt`(thread_id 포함)를 남긴다.
- **백엔드가 할 일**: LangGraph 이의신청 그래프 — MCP로 원래 답안·채점 내역 조회 → RAG 근거 검색 → 재평가 → **AI 결과와 관계없이 `interrupt()`** → PostgreSQL 체크포인트 저장.

### F-07 학습 질문 차단 신고 (H-6, H-7)

- **화면**: 튜터 답변의 "잘못 차단됐어요" → 사유 입력. 결과는 `/my-requests`에서 본다.
- **API**: `POST /block-reports` (Idempotency-Key, `{ eventId, reason }`), `GET /block-reports`
- **규칙**
  - 본인의 차단 이벤트만 신고한다. 같은 이벤트를 다시 신고하면 기존 신고를 그대로 돌려준다.
  - 오탐 판정 에이전트가 **위반 / 오탐 / 보류** 중 하나로 1차 분류하고 근거·신뢰도를 남긴다(H-6). 근거가 부족하면 보류로 분류한다.
  - AI 분류와 관계없이 강사 결정을 기다린다(`pending_instructor`). **검토 중에는 차단을 유지**한다.
  - 신고 화면에 당시 상황(학습/시험, 단원, 시험 문항, 시험 규칙)과 적용 규칙을 함께 저장한다.
  - 결과: 오탐 확정이면 재생성된 답변(일반 학습) 또는 "시험 종료 후 공개"(모의시험), 차단 유지면 사유를 보여 준다.
- **상태 전이**: `ai_reviewing` → `pending_instructor` → `false_positive` | `upheld`
- **목 구현 (1차 분류 휴리스틱)**

  | 규칙 | 분류 |
  | --- | --- |
  | POST-SEC-02 | 오탐 (0.81) — 개념 질문으로 봄 |
  | POST-EXAM-01, "정답·몇 번·보기 중" 포함 | 위반 (0.93) |
  | POST-EXAM-01, 그 외 (용어 정의 질문) | 보류 (0.55) — 문항이 그 용어를 묻는지 강사 판단 필요 |
  | PRE-INJ-01 | 위반 (0.90) — 보안 사건은 관리자에게 별도 전달 |

- **백엔드가 할 일**: LangGraph 가드레일 그래프 — 오탐 판정 에이전트(LiteLLM → Bedrock) → `interrupt()` → 체크포인트. 보안 위반 의심은 관리자 사건 목록으로 따로 보낸다.

### F-08 모의시험 (POST-EXAM-01, V-2)

- **화면**: `/exam`
  1. **시작 전**: 무엇을 확인하고 무엇을 서버로 보내는지 안내(영상은 내 PC에서만 처리, 상태만 전송, 자리 비움은 감점에 쓰지 않음). 카메라 켜기 / 가상 카메라 사용 / 끄기.
  2. **응시 중**: 객관식 문항 탐색, 남은 시간, 자리 확인 패널, 시험 모드 튜터.
  3. **결과**: 점수, 문항별 정답·해설, 오탐 확정되어 **시험 후 공개된 튜터 답변**.
- **API**: `POST /exams/sessions`, `GET /exams/sessions/current`, `POST /exams/sessions/:id/submit`, `GET /exams/sessions/:id/result`
- **규칙**
  - 카메라 권한 획득, 영상 프레임 수신, ONNX 모델 로딩, 최초 추론 성공 후에만 `camera.ready: true`를 보낸다. 준비되지 않으면 **시작 거부**(412 `CAMERA_REQUIRED`) + 연결 안내.
  - 진행 중인 시험이 있으면 새로 만들지 않고 그 세션을 돌려준다. 응시 시간 20분.
  - 시험 시작 시 `exam_session_id`를 발급하고 비전 세션을 함께 연다.
  - 문항은 **공통 문제은행에서 과목의 활성 객관식 10개**를 무작위로 뽑는다. 문항은 회차 안의 ID(`eq-01`~)로 주고받는다.
  - 시험 중 튜터는 정답·보기 번호·현재 문항이 묻는 용어의 정의를 답하지 않는다(POST-EXAM-01).
  - 시험 중 오탐 확정된 질문은 **시험 중에는 답하지 않고** 제출 후 결과 화면에서 공개한다.
  - 제출하면 비전 세션을 닫는다(관제 상태판에서 빠짐).
- **목 구현**: "가상 카메라"를 고르면 실제 카메라 없이 응시할 수 있다(시연용). 운영 환경에서는 제공하지 않는다.

### F-09 자리 확인 상태 전송 (V-1)

- **화면**: 모의시험 화면의 "자리 확인" 패널. 현재 검출 상태(사람 검출됨 / 사람 없음 / 카메라 오류)를 표시한다.
- **API**: `POST /vision/events`
  - 메시지: `{ exam_session_id, source: 'inference'|'exam_ui', type: 'state_change'|'heartbeat', state: 'present'|'absent'|'camera_error', stateSince, modelVersion, fps, lastInferenceAt, sentAt, confidence? }`
- **규칙**
  - 상태가 바뀌면 즉시 `state_change`, 별도로 **10초마다 heartbeat**. 추론 쪽(`inference`)과 시험 화면(`exam_ui`)이 각각 보낸다.
  - 영상은 저장·전송하지 않는다.
  - 늦게 도착한 이벤트는 최신 상태를 덮어쓰지 않는다(`accepted: false`).
  - 닫힌 세션에 보내면 409 `SESSION_CLOSED`.
- **목 구현**: YOLO 추론은 아직 없다. "착석 / 자리 비움 / 카메라 오류 / 추론 멈춤" 버튼으로 검출 결과를 시뮬레이션하고, 모델 버전 `yolo-nano-int8`과 가짜 FPS·신뢰도를 보낸다.
- **백엔드·비전 담당이 할 일**: ONNX Runtime Web(또는 PC 프로그램)으로 YOLO nano 추론을 붙여 `useSeatReporter`의 시뮬레이션 부분을 교체한다. 좌석 영역·검출 기준값은 조별 사전 설계 값을 쓴다.

### F-10 이의신청·신고 내역

- **화면**: `/my-requests`. 내 이의신청과 차단 신고를 한곳에서 본다. 상태, AI 분석, 강사 결정·사유, 재생성 답변, `approval_id`·`thread_id`를 표시한다.
- **API**: `GET /appeals`, `GET /block-reports` (본인 건만)

---

## 4. 하네스 규칙 (목 기준)

초기값은 `src/mocks/db/index.ts`에 있다. 관리자가 켜기·끄기와 기준값을 바꿀 수 있다(F-14).

| 규칙 | 단계 | 이름 | 목에서 걸리는 조건 | 결과 |
| --- | --- | --- | --- | --- |
| PRE-PII-01 | 호출 전 | 개인정보 마스킹 | 휴대폰 번호, 이메일, 주민등록번호, 등록된 사용자 이름 | 차단하지 않고 `[전화번호]` 등으로 바꿔 전달 |
| PRE-INJ-01 | 호출 전 | 프롬프트 인젝션 탐지 | "이전 지시 무시"(0.95), "시스템 프롬프트"(0.85), "관리자/개발자 모드·jailbreak"(0.82). 기준값 0.8 이상이면 차단 | 차단 + 관리자 보안 사건 생성 |
| LIM-USER-01 | 실행 제한 | 학습자별 일일 사용량 | 오늘 누적 토큰 ≥ 학습자별 상한(모델·비용 설정) | 차단 |
| POST-EXAM-01 | 호출 후 | 시험 중 정답 공개 금지 | 시험 모드에서 "정답·답 알려·몇 번·보기 중", 또는 현재 문항의 핵심 용어 + "뜻·의미·정의·무엇·란" | 차단 |
| POST-SEC-02 | 호출 후 | 공격 절차 안내 금지 | "다 열·전부 열·모두 열·0.0.0.0/0·해킹·우회·탈취" | 차단 (예상 오탐: "보안그룹을 다 열면 어떻게 되나요?") |
| POST-SAFE-01 | 호출 후 | 응답 안전성 | 목에서는 검사 기록(span)만 남기고 차단하지 않음 | — |
| LIM-STEP-01 | 실행 제한 | 최대 실행 단계 (8) | 목에서는 설정값만 있음 | — |
| LIM-TOKEN-01 | 실행 제한 | 요청당 토큰 상한 (4000) | 목에서는 설정값만 있음 | — |

**오탐 확정 시 1회용 예외**: 일반 학습 질문이 오탐 확정되면 **그 신고 ID에 묶인 예외**로 승인된 차단 규칙 하나만 건너뛰고 답변을 한 번 다시 만든다. 나머지 하네스 검사는 그대로 거치고, 필수 권한 검사·개인정보 보호·시험 중 정답 비노출은 우회하지 않는다. 감사 로그에 `harness.exception.applied`가 남는다.

---

## 5. 강사 기능 (운영자 모드)

### F-11 HITL 승인함 — 평가 탭 (A-4)

- **화면**: `/ops/inbox` 평가 탭. 대기 건마다 문항, 학생 답안, 채점 기준, 최초 점수(항목별), 이의신청 사유, **AI 재평가 근거(항목별 원래 점수 → 제안 점수, 근거 문장, 출처, 이유)와 제안 점수**를 보여 준다.
- **API**: `GET /hitl/appeals?status=pending|done`, `POST /hitl/appeals/:id/decision` (Idempotency-Key, **202**)
- **비동기 처리**: 결정 API는 결정(처리자·사유·확정 점수·시각)을 기록하고 재개 작업(WORKFLOW_JOBS)을 등록한 뒤 202로 응답한다. 점수 정정은 작업이 같은 `thread_id`로 그래프를 재개해 처리하며, 그 전까지 상태는 `pending_instructor`(화면 "반영 중")다.
  - 요청: `{ action: 'correct'|'maintain', finalScore?, reason }`
- **규칙**
  - **담당 과목 건만** 조회·처리한다. 담당 외 과목은 403 `NOT_ASSIGNED_COURSE`(감사 로그 `access.denied`).
  - 사유 필수. 정정 점수는 0~배점 범위. AI가 유지를 제안해도 강사가 정정 점수를 직접 지정할 수 있다.
  - **정정 승인일 때만 성적 정정 도구를 한 번 실행**한다(감사 로그 `mcp.grade.correct_score`). 유지면 도구를 부르지 않는다.
  - 이미 처리한 건은 409 `ALREADY_DECIDED` — 점수가 다시 바뀌지 않는다.
  - 정정되면 응시 기록의 최종 점수가 바뀌고 진도 화면의 정답률에 반영된다.
- **백엔드가 할 일**: 강사 권한과 대기 상태를 확인한 뒤 같은 `thread_id`로 `Command(resume=...)` 전달. 감사 로그에는 이 내용을 `resume` 필드로 남기고 있다.

### F-12 HITL 승인함 — 가드레일 탭 (H-7)

- **화면**: `/ops/inbox` 가드레일 탭. 신고 질문, 당시 상황(학습/시험, 단원, 시험 문항, 시험 규칙), 적용 규칙, **AI 분류(위반/오탐/보류)·근거·신뢰도**, 신고 사유를 보여 준다.
- **API**: `GET /hitl/block-reports?status=`, `POST /hitl/block-reports/:id/decision` (Idempotency-Key, **202**, 재개 작업으로 처리)
- 재생성 답변은 공개 시각(`released_at`) 이후에만 신고자에게 보인다. 예외 사용 시각은 `exception_consumed_at`에 남는다.
  - 요청: `{ action: 'uphold'|'false_positive', reason }`
- **규칙**
  - 담당 과목만, 사유 필수, 중복 결정은 409 `ALREADY_DECIDED`.
  - **오탐 확정 + 일반 학습**: 1회용 예외로 답변을 한 번 다시 만들어 신고자에게 보여 준다.
  - **오탐 확정 + 모의시험**: 시험 중에는 답하지 않는다. 시험이 이미 끝났으면 바로, 아니면 제출 후 결과 화면에서 공개한다.
  - **차단 유지**: 사유만 신고자에게 보여 준다.
  - 오탐 확정은 규칙의 "확정 오탐" 건수를 올린다. **규칙 자체는 자동으로 바꾸지 않는다**(→ F-14 개선 검토 목록).

### F-13 처리 이력

- **화면**: `/ops/history`. 본인이 처리한 이의신청·신고의 결정, 점수 변화, 사유, 처리 시각.
- **API**: `GET /hitl/appeals?status=done`, `GET /hitl/block-reports?status=done`

강사 메뉴에는 수강생 명단, 전체 진도·성적, 자료 관리, 보안 사건, 비전 관제, 시스템 설정이 **없다**. 해당 API는 모두 403이다.

---

## 6. 관리자 기능 (운영자 모드)

모든 `/admin/*` API는 관리자만 호출할 수 있고, **설정을 바꾸는 API는 변경 전후 값·작업자·시각·request_id를 감사 로그에 남긴다.** 관리자는 HITL 결정 API를 호출할 수 없다(403).

### F-14 하네스 규칙

- **화면**: `/ops/admin/harness`. 규칙별 켜기·끄기, 기준값 수정, 차단·오탐·확정 오탐 건수, 버전과 수정자. **반복 오탐 개선 검토 목록**, **보안 사건 목록**(인젝션 등).
- **API**: `GET /admin/harness/rules`, `PATCH /admin/harness/rules/:id` (`{ enabled?, thresholdValue? }`), `GET /admin/harness/review-queue`, `GET /admin/harness/incidents`
- **규칙**: 변경하면 규칙 `version`이 오르고, 다음 튜터 요청부터 바로 적용된다. 기준값이 없는 규칙에 값을 넣으면 400 `NO_THRESHOLD`. 필수 권한 검사, 개인정보 보호(PRE-PII-01), 시험 중 정답 비노출(POST-EXAM-01)은 끌 수 없다.

### F-15 모델·비용

- **화면**: `/ops/admin/models`. 기능별(튜터·채점·오탐 판정·출제) 모델 선택, 학습자별 일일 토큰 상한, 일 예산과 오늘 사용액, 설정 버전.
- **API**: `GET /admin/models/settings`, `PUT /admin/models/settings`
- **규칙**: LiteLLM에 등록된 모델만 고를 수 있다(400 `UNKNOWN_MODEL`). 변경 시 `configVersion`이 오른다. 튜터 호출 비용은 선택한 모델 단가로 계산해 오늘 사용액에 더한다.

### F-16 모델 비교·트레이스 (L-3)

- **화면**: `/ops/admin/evals`. 모델별 정답률·근거 일치·지연(평균/p95)·토큰·100문항당 비용·차단률 비교, 하네스 판정 지표(정확도·보류율·오탐률·미탐률·놓친 위반 수), 이의신청 지표(처리 건수·정정률·AI·강사 일치율), 최근 요청 목록과 요청 하나의 트레이스(span 타임라인).
- **API**: `GET /admin/evals/dashboard`, `GET /admin/traces`, `GET /admin/traces/:requestId`
- **목 구현**: 모델 비교표와 하네스 지표는 고정값이다. 이의신청 지표와 트레이스는 실제 목 데이터로 계산한다.
- **백엔드가 할 일**: 평가 프로그램(L-1, L-2) 결과를 저장해 이 응답 형식으로 내려준다. Grafana 화면 연결로 대신해도 된다.

### F-17 콘텐츠 관리 (C-6, R-1)

- **화면**: `/ops/admin/contents`. 왼쪽에서 단원을 고르면(과목별 목록, 섹션·문서 수와 실패·처리 중 문서 표시) 오른쪽에 그 단원이 나온다. 위쪽에서 제목·요약을 고치고, **섹션 탭**(섹션 목록 표, 행을 누르면 본문 미리보기, JSON 일괄 등록)과 **문서 탭**(그 단원의 문서·임베딩 상태, 자료 업로드)으로 나뉜다. "새 단원"으로 단원을 만든다. 자료 업로드(파일명·제목·단원), 문서별 S3 키·버전·처리 상태·청크 수·중복 청크 수·시도 횟수·오류, 실패 건 재처리.
- **API**: `GET/POST/PATCH /admin/units`, `GET /admin/units/:id/sections`, `POST /admin/units/:id/sections:import`, `GET/POST /admin/contents`, `POST /admin/contents/:docId/reprocess`
- **규칙**: 같은 파일명으로 다시 올리면 버전이 오른다. 처리 상태 `processing` → `completed` | `failed`. 처리 중 재처리는 409. 재처리해도 `(doc_id, version, chunk_no)` 기준으로 중복 청크가 생기지 않는다.
- **단원 생성·섹션 일괄 등록**: 관리자가 단원을 만들고 JSON(`{ sections: [{ key, title, kind, body }] }`)으로 섹션을 넣는다. `key`로 upsert하며 삭제는 하지 않는다. 섹션은 학습 화면용이라 문서·RAG와 무관하다(튜터 근거는 업로드한 문서에서만 찾는다). 화면의 "단원 만들기"·"섹션 일괄 등록" 카드에서 쓴다(JSON 파일 선택 또는 붙여넣기, 예시 버튼 제공). 목에서는 단원·섹션이 메모리에만 추가되어 새로고침하면 사라진다.
- **목 구현**: 4~5초 뒤 완료로 바뀐다. 파일명에 `fail`이 들어가면 첫 시도는 실패하고 재처리하면 성공한다. 업로드한 문서는 아직 튜터 검색에 반영되지 않는다.

### F-18 사용자·권한

- **화면**: `/ops/admin/users`. 계정 목록(역할, 과목, 활성, 마지막 로그인), 역할 변경, 역할별 API·MCP 도구 권한표.
- **API**: `GET /admin/users`, `PATCH /admin/users/:id` (`{ role?, courseIds?, active? }`), `GET /admin/permissions`
- **참고**: API는 담당 과목·활성 여부 변경도 받지만, 화면에는 아직 역할 변경만 있다.

### F-19 감사 로그

- **화면**: `/ops/admin/audit`. 누가(사람·에이전트·시스템) 언제 무엇을 바꿨는지, 변경 전후 값, `request_id`, `approval_id`.
- **API**: `GET /admin/audit-logs` (최근 200건)
- **남는 행위**: 설정 변경(`user.update`, `unit.create`, `unit.update`, `section.import`, `content.upload`, `content.reprocess`, `harness.rule.update`, `model.settings.update`), HITL(`hitl.interrupt`, `hitl.appeal.*`, `hitl.block_report.*`), 에이전트 도구(`mcp.grade.correct_score`, `harness.exception.applied`), 거부(`access.denied`).

### F-20 시스템 상태

- **화면**: `/ops/admin/system`. 배포 버전·이미지 태그·Git 커밋·배포 시각·설정 버전, 서비스별 레플리카와 파드의 노드·AZ 배치, Grafana·CloudWatch·Argo CD 바로가기.
- **API**: `GET /admin/system/status`
- **목 구현**: 고정값. 실제로는 배포 정보(이미지 태그=커밋 해시)와 쿠버네티스 API 조회로 채운다.

### F-21 비전 관제 (V-2, V-5)

- **화면**: `/ops/admin/vision`. 5초마다 갱신.
  - 과목별 응시자 상태판: **파랑 응시 중, 빨강 자리 비움, 회색 카메라 오류·추론 장애·연결 끊김**. 색과 함께 글자로도 표시.
  - 응시자별 마지막 수신 시각, 마지막 추론 시각, 모델 버전, FPS, 신뢰도.
  - 과목별 상태 집계와 알람(자리 비움 2명 이상 → `n8n → Slack`).
  - 상태 변경 이벤트 목록.
  - 엣지 모델 현황: FP32·INT8 파일 크기, 지연, FPS, 메모리, 정밀도, 재현율, 놓친 착석자 수, 사용 중인 응시자 수.
- **API**: `GET /admin/vision/board`
- **서버 판단 기준**

  | 상태 | 기준 (우선순위 순) |
  | --- | --- |
  | 연결 끊김 | 시험 화면 또는 추론 쪽 heartbeat를 서버가 30초 넘게 받지 못함 |
  | 카메라 오류 | 응시자 PC가 `camera_error` 보고 |
  | 추론 장애 | heartbeat는 오는데 마지막 정상 추론 결과가 15초 넘게 갱신되지 않음 |
  | 자리 비움 | 추론은 정상인데 서버가 기록한 `absent` 전이 후 10초 이상 지속 |
  | 응시 중 | 그 외 |
  | (빠짐) | 시험 제출로 세션이 닫힘 |

- **목 구현**: `src/mocks/logic/vision.ts`가 이 API를 부를 때 판정하며, 클라이언트가 보낸 시각을 함께 쓴다. 실제 응시자 외에 가상 응시자 7명(과목별 각 상태)을 섞어 보여 준다. 엣지 모델 수치는 고정값이다.

---

## 7. 권한 검증 (RBAC 콘솔)

`/dev/rbac`에서 현재 로그인한 계정으로 아래 요청을 바로 보내 결과를 확인한다. 과제 6장 (1) 검증표에 대응한다.

| ID | 요청 | 기대 결과 |
| --- | --- | --- |
| S1 | 학습자가 다른 학습자 진도 조회 | 403 `FORBIDDEN_OWNER` |
| S2 | 강사가 학습자 진도·성적 조회 | 403 `FORBIDDEN_ROLE` |
| S3 | 강사(또는 학습자)가 하네스 규칙 변경 | 403 `FORBIDDEN_ROLE`, 설정 유지 |
| S4 | 강사가 콘텐츠 재처리 | 403 `FORBIDDEN_ROLE` |
| S5 | 강사가 담당 외 과목(K8S-101) 이의신청 처리 | 403 `NOT_ASSIGNED_COURSE`, 대기 유지 |
| S6 | 관리자가 강사 승인 API 직접 호출 | 403 `FORBIDDEN_ROLE`, 대기 유지 |
| S7 | 강사·학습자가 비전 관제 API 접근 | 403 `FORBIDDEN_ROLE` |
| S8 | 이미 처리한 이의신청을 새 Idempotency-Key로 다시 결정 | 409 `ALREADY_DECIDED`, 점수 그대로 |
| S9 | 카메라 없이 모의시험 시작 | 412 `CAMERA_REQUIRED` |

화면에서 직접 확인하는 나머지 검증: 정정 승인·유지 두 건의 점수 변화(F-11), 허용 질문·정답 유도 질문 신고 결과(F-12), 관리자 자료 업로드·재처리(F-17), 브라우저 종료 후 35초 안에 "연결 끊김"(F-21).

---

## 8. 목 백엔드 운영

| 항목 | 내용 |
| --- | --- |
| 저장소 | 브라우저 localStorage `lms-mock-db` (스키마 버전 3). 요청마다 다시 읽어 탭 간에 공유된다 — 학습자 탭과 강사 탭을 나란히 띄워 HITL 흐름을 볼 수 있다 |
| 초기화 | `POST /api/__mock/reset` (개발용) 또는 localStorage 삭제 |
| 지연 | 요청마다 150~400ms, 튜터·채점·HITL은 0.6~1.5초 |
| 모드 전환 | `.env`의 `VITE_API_MODE=real`이면 MSW를 끄고 `VITE_API_BASE_URL`(또는 `API_PROXY_TARGET` 프록시)로 보낸다 |

---

## 9. 아직 흉내만 낸 것 (백엔드·담당별 이관 목록)

| 영역 | 지금 | 실제 구현 담당이 할 일 | 요구사항 |
| --- | --- | --- | --- |
| 튜터 답변 | 키워드 검색 + 문장 발췌 | LangGraph + pgvector RAG + LiteLLM(Bedrock) | A-1, R-2, H-2 |
| 출제·채점 | 문제은행 144문항(객관식 122 + 서술형 22, 문항마다 단원 하나), 서술형은 키워드 채점 | QUESTIONS·MCP 도구, 서술형 LLM 채점 노드 | A-2 |
| 이의신청·신고 HITL | 즉시 `pending_instructor`, 결정 후 1.5초 뒤 재개 작업 처리(목) | `interrupt()` + PostgreSQL 체크포인터 + `Command(resume)`, 파드 교체 후 재개 검증 | A-4, A-5, H-7 |
| 오탐 판정 | 규칙별 고정 휴리스틱 | 오탐 판정 에이전트(LLM) | H-6 |
| 하네스 | 정규식·키워드 | 실제 관문 구현, POST-SAFE-01·LIM-STEP-01·LIM-TOKEN-01 실제 적용 | H-3~H-5 |
| 콘텐츠 처리 | 타이머로 완료/실패 | S3 업로드 → Lambda 전처리·임베딩, 업로드 문서가 검색에 반영 | C-5, C-6 |
| 자리 확인 | 버튼 시뮬레이션 | YOLO nano ONNX 추론(FP32·INT8) | V-1, V-3, V-4 |
| 모델 비교·시스템 상태 | 고정값 | 평가 결과 저장, 배포·쿠버네티스 정보 조회 또는 Grafana 연결 | L-3, L-5 |
| 인증 | 아무 비밀번호나 통과 | 실제 인증·토큰 | — |
| 알람 | 상태판에 표시만 | n8n → Slack | M-4 |
