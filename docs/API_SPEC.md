# LMS API 명세 (프론트엔드 ↔ 백엔드)

> 기준: 2026-12-18 프로토타입 코드 (AI가 질문하기 → 단원 문제 풀기: 문제은행 20문제 세트). 기능 설명은 [FEATURE_SPEC.md](FEATURE_SPEC.md)를 본다.
> 원본: 타입 `src/api/types/*.ts`, 호출 함수 `src/api/endpoints/index.ts`, 목 동작 `src/mocks/handlers/*.ts`.
> 이 문서와 코드가 다르면 코드가 맞다. 백엔드와 합의해 규격을 바꾸면 **타입 파일과 이 문서를 같은 PR에서** 고친다.

## 목차

1. [공통 규격](#1-공통-규격)
2. [엔드포인트 한눈에 보기](#2-엔드포인트-한눈에-보기)
3. [인증](#3-인증)
4. [학습](#4-학습)
5. [AI 튜터](#5-ai-튜터)
6. [단원 문제 풀기 (문제은행 세트)](#6-단원-문제-풀기-문제은행-세트)
7. [이의신청·차단 신고 (학습자)](#7-이의신청차단-신고-학습자)
8. [모의시험·자리 확인](#8-모의시험자리-확인)
9. [HITL 승인함 (강사)](#9-hitl-승인함-강사)
10. [관리자](#10-관리자)
11. [데이터 모델](#11-데이터-모델)
12. [백엔드 구현 시 확인할 점](#12-백엔드-구현-시-확인할-점)

---

## 1. 공통 규격

### 1.1 기본

| 항목 | 값 |
| --- | --- |
| 기본 경로 | `/api` (프론트 `VITE_API_BASE_URL`) |
| 형식 | 요청·응답 모두 `application/json`. 날짜는 ISO-8601 문자열(UTC) |
| 필드 이름 | camelCase. **추적 식별자만** snake_case(`request_id`, `trace_id`, `thread_id`, `approval_id`, `exam_session_id`)로 하네스 로그·DB와 같은 이름을 쓴다 |

### 1.2 요청 헤더

| 헤더 | 필수 | 설명 |
| --- | --- | --- |
| `Authorization: Bearer <token>` | 공개 API 외 전부 | 목 토큰은 `mock.<userId>` |
| `X-Request-Id` | 전부 | 프론트가 요청마다 생성(`req_` + 16자리 hex). 서버는 이 값을 `request_id`로 로그·트레이스·DB에 남기고 오류 응답에 그대로 돌려준다 |
| `Idempotency-Key` | 표시된 API만 | `idem_<uuid>`. 상태를 바꾸는 HITL 관련 요청의 중복 실행 방지 |
| `Content-Type: application/json` | 본문이 있을 때 | |

### 1.3 Idempotency-Key 동작

- 같은 키로 다시 요청하면 처리하지 않고 **처음 성공한 응답을 그대로** 돌려주며 `Idempotent-Replayed: true` 헤더를 붙인다.
- 실패한 응답은 저장하지 않는다(같은 키로 다시 시도 가능).
- 키가 달라도 이미 처리한 이의신청·신고는 `409 ALREADY_DECIDED`로 막는다. 즉 **키는 네트워크 재시도용**, **상태 검사는 업무 규칙용**으로 이중으로 막는다.
- 프론트는 이의신청·신고 생성 시 요청마다 새 키를, 강사 결정은 승인함의 건마다 키 하나를 만들어 같은 건의 재시도에 재사용한다.

### 1.4 오류 응답

```json
{ "code": "FORBIDDEN_ROLE", "message": "이 작업은 관리자 역할만 할 수 있습니다.", "request_id": "req_3f1c9a0b2d4e5f60" }
```

- `message`는 화면에 그대로 보여 줄 수 있는 한국어 문장이다.
- 프론트는 `401`을 받으면 로그아웃시킨다. 네트워크 실패는 프론트가 `code: NETWORK_ERROR`, `status: 0`으로 만든다.

| 상태 | code | 의미 |
| --- | --- | --- |
| 400 | `EMPTY_ANSWER` `EMPTY_REASON` `EMPTY_FILE` `INVALID_SCORE` `INVALID_UNIT` `NO_THRESHOLD` `UNKNOWN_MODEL` | 입력값 오류 |
| 401 | `UNAUTHORIZED` | 토큰 없음·만료·비활성 계정 |
| 401 | `INVALID_CREDENTIALS` | 로그인 실패 |
| 403 | `FORBIDDEN_ROLE` | 역할이 허용되지 않음 |
| 403 | `FORBIDDEN_OWNER` | 다른 사용자의 데이터 |
| 403 | `NOT_ENROLLED` | 수강하지 않는 과목 |
| 403 | `NOT_ASSIGNED_COURSE` | 강사가 담당 외 과목 건을 처리 |
| 404 | `NOT_FOUND` `NO_QUESTION` | 대상 없음 |
| 409 | `ALREADY_DECIDED` `ALREADY_APPEALED` `ALREADY_SUBMITTED` `ALREADY_PROCESSING` | 이미 처리됨 |
| 409 | `NO_COMPLETED_UNITS` `UNIT_NOT_COMPLETED` | 완료 단원 조건 위반 |
| 409 | `EXAM_NOT_ACTIVE` `EXAM_IN_PROGRESS` `SESSION_CLOSED` | 시험 상태 불일치 |
| 412 | `CAMERA_REQUIRED` | 카메라 없이 시험 시작 |
| 500 | `INTERNAL` | 서버 오류 |

### 1.5 권한 검사 순서

1. 토큰 확인 → 실패 시 `401 UNAUTHORIZED`
2. 역할 확인 → 실패 시 `403 FORBIDDEN_ROLE`
3. 리소스 범위 확인(본인·수강 과목·담당 과목) → `403 FORBIDDEN_OWNER` / `NOT_ENROLLED` / `NOT_ASSIGNED_COURSE`
4. 상태 확인 → `409`

범위 위반(`FORBIDDEN_OWNER`, `NOT_ASSIGNED_COURSE`)은 감사 로그에 `access.denied`로 남긴다.

### 1.6 ID 형식 (목 기준)

| 대상 | 예시 | 비고 |
| --- | --- | --- |
| 사용자 | `u-learner-1` | |
| 과목 / 단원 / 섹션 | `saa` / `saa-u1` / `saa-u1-s1` | |
| 문제은행 문항: 서술형 / 객관식 | `q-saa-u1`, `q-saa-x1` / `c-u1-01` | 단원에 묶지 않고 태그로 분류 |
| 문제 세트 | `set-…` | |
| 모의시험 문항 | `ex-saa-1` | |
| 응시 기록 | `att-…` | |
| 이의신청 = approval_id | `apl-…` | |
| 차단 신고 = approval_id | `rpt-…` | |
| 하네스 이벤트 | `evt-…` | 신고 시 사용 |
| thread_id | 튜터 `thr_…`, 이의신청 `thr_appeal_…`, 신고 `thr_report_…` | LangGraph 체크포인트 키 |
| exam_session_id | `exs-…` | |

백엔드는 형식을 바꿔도 되지만 **문자열**이어야 한다. 프론트는 ID를 해석하지 않는다.

---

## 2. 엔드포인트 한눈에 보기

역할: L=수강생, I=강사, A=관리자, 공개=토큰 불필요. 🔑 = `Idempotency-Key` 사용.

| 메서드 | 경로 | 역할 | 설명 |
| --- | --- | --- | --- |
| POST | `/auth/login` | 공개 | 로그인 |
| GET | `/auth/me` | L·I·A | 내 정보 |
| GET | `/auth/test-accounts` | 공개 | 테스트 계정 목록 (목 전용, 운영 제외) |
| GET | `/courses` | L | 내 수강 과목 |
| GET | `/courses/{courseId}/units` | L | 단원 목록 + 내 진행 상태 |
| GET | `/units/{unitId}` | L | 단원 상세(섹션 본문) |
| POST | `/units/{unitId}/sections/{sectionId}/complete` | L | 섹션 완료 |
| GET | `/learners/{userId}/progress?courseId=` | L(본인) | 진도 보고서 |
| POST | `/tutor/ask` | L | 튜터 질문 |
| POST | `/units/{unitId}/quiz-sets` | L | 단원 문제 20문제 세트 받기 |
| GET | `/quiz-sets` | L | 내 세트 목록 |
| GET | `/quiz-sets/{setId}` | L | 세트 문항(제출 후에는 결과 포함) |
| POST | `/quiz-sets/{setId}/submit` | L | 세트 제출·채점 |
| GET | `/quiz-attempts` | L | 내 서술형 답안 기록 (이의신청 대상) |
| POST | `/appeals` 🔑 | L | 이의신청 |
| GET | `/appeals` | L | 내 이의신청 |
| POST | `/block-reports` 🔑 | L | 차단 신고 |
| GET | `/block-reports` | L | 내 신고 |
| POST | `/exams/sessions` | L | 모의시험 시작 |
| GET | `/exams/sessions/current` | L | 진행 중 시험 |
| POST | `/exams/sessions/{examSessionId}/submit` | L | 시험 제출 |
| GET | `/exams/sessions/{examSessionId}/result` | L | 시험 결과 |
| POST | `/vision/events` | L | 자리 확인 상태·heartbeat |
| GET | `/hitl/appeals?status=` | I | 담당 과목 이의신청 |
| GET | `/hitl/block-reports?status=` | I | 담당 과목 신고 |
| POST | `/hitl/appeals/{id}/decision` 🔑 | I | 이의신청 결정 |
| POST | `/hitl/block-reports/{id}/decision` 🔑 | I | 신고 결정 |
| GET | `/admin/users` | A | 계정 목록 |
| PATCH | `/admin/users/{id}` | A | 계정 수정 |
| GET | `/admin/permissions` | A | 역할별 API·MCP 권한표 |
| GET | `/admin/units` | A | 단원 목록(관리용) |
| PATCH | `/admin/units/{id}` | A | 단원 수정 |
| GET | `/admin/contents` | A | 자료 목록·처리 상태 |
| POST | `/admin/contents` | A | 자료 업로드 등록 |
| POST | `/admin/contents/{docId}/reprocess` | A | 재처리 |
| GET | `/admin/harness/rules` | A | 하네스 규칙 |
| PATCH | `/admin/harness/rules/{id}` | A | 규칙 수정 |
| GET | `/admin/harness/review-queue` | A | 반복 오탐 개선 검토 목록 |
| GET | `/admin/harness/incidents` | A | 보안 위반·시스템 이상 |
| GET | `/admin/models/settings` | A | 모델·사용량 설정 |
| PUT | `/admin/models/settings` | A | 모델·사용량 설정 변경 |
| GET | `/admin/audit-logs` | A | 감사 로그 |
| GET | `/admin/evals/dashboard` | A | 모델 비교·판정 지표 |
| GET | `/admin/traces` | A | 최근 요청 트레이스 목록 |
| GET | `/admin/traces/{requestId}` | A | 트레이스 상세 |
| GET | `/admin/system/status` | A | 배포·파드 상태 |
| GET | `/admin/vision/board` | A | 비전 관제 상태판 |

---

## 3. 인증

### POST `/auth/login` — 공개

```json
// 요청
{ "email": "learner1@lms.test", "password": "••••" }
// 200
{
  "token": "mock.u-learner-1",
  "user": { "id": "u-learner-1", "name": "김하늘", "email": "learner1@lms.test", "role": "learner", "courseIds": ["saa"] }
}
```

- `user.courseIds`: 수강생은 수강 과목, 강사는 **담당 과목**, 관리자는 빈 배열. 프론트는 이 값으로 과목 선택기를 그린다.
- 오류: `401 INVALID_CREDENTIALS`
- 목은 비밀번호를 검사하지 않는다.

### GET `/auth/me` — L·I·A

200: `User` (위 `user`와 같음). 오류: `401 UNAUTHORIZED`.

### GET `/auth/test-accounts` — 공개, 목 전용

200: `TestAccount[]` = `{ email, name, role, description }[]`. 운영 백엔드는 구현하지 않는다(프론트는 실패해도 로그인 폼을 그대로 보여 준다).

---

## 4. 학습

### GET `/courses` — L

200: `Course[]` = `[{ "id": "saa", "title": "AWS Solutions Architect Associate", "code": "SAA-C03" }]` (내 수강 과목만)

### GET `/courses/{courseId}/units` — L

200: `UnitSummary[]`

```json
[{
  "id": "saa-u1", "courseId": "saa", "order": 1,
  "title": "…", "summary": "…",
  "sectionCount": 3,
  "completedSectionIds": ["saa-u1-s1", "saa-u1-s2", "saa-u1-s3"],
  "completed": true
}]
```

- `completed` = 모든 섹션 완료(**단원 완료 기준**).
- 오류: `403 NOT_ENROLLED`

### GET `/units/{unitId}` — L

200: `UnitDetail` = `UnitSummary` + `sections: Section[]`

```json
{
  "...UnitSummary": "",
  "sections": [{
    "id": "saa-u1-s1", "title": "…", "kind": "lesson",
    "body": "## 소제목\n문단\n- 목록",
    "source": { "docId": "doc-…", "docVersion": 1, "title": "…", "url": "https://…" }
  }]
}
```

- `kind`: `lesson` | `lab` | `reference`
- `body`: 간단한 마크다운(문단, `- ` 목록, `## ` 소제목만)
- 오류: `404 NOT_FOUND`, `403 NOT_ENROLLED`

### POST `/units/{unitId}/sections/{sectionId}/complete` — L

본문 없음. 200: 갱신된 `UnitSummary`. 이미 완료한 섹션이면 그대로 200(멱등).
오류: `404 NOT_FOUND`, `403 NOT_ENROLLED`

### GET `/learners/{userId}/progress?courseId=saa` — L(본인)

- `userId`는 본인 ID 또는 `me`. 다른 ID면 `403 FORBIDDEN_OWNER` + 감사 로그 `access.denied`.
- `courseId` 생략 시 첫 수강 과목.

200: `ProgressReport`

```json
{
  "userId": "u-learner-1", "courseId": "saa",
  "overallProgress": 0.58, "completedUnits": 3, "totalUnits": 6,
  "quizAccuracy": 0.6, "studyStreakDays": 5,
  "units": [{ "unitId": "saa-u1", "title": "…", "order": 1, "progressRate": 1, "quizAccuracy": 0.4, "quizAttempts": 1, "completed": true }],
  "weakUnitIds": ["saa-u1"],
  "coach": [{ "id": "c-saa-u1", "unitId": "saa-u1", "title": "「…」 복습 추천", "detail": "…" }],
  "updatedAt": "2026-12-18T01:00:00.000Z"
}
```

| 필드 | 계산 |
| --- | --- |
| `overallProgress` | 완료 섹션 수 ÷ 전체 섹션 수 (0~1) |
| `quizAccuracy` | 단원 문제 채점 단위의 평균. 객관식 정답 1·오답 0, 서술형 `finalScore ÷ maxScore`. 기록 없으면 `null` |
| `weakUnitIds` | `quizAccuracy < 0.7`인 단원 |
| `coach` | 약점 단원 복습 + 다음 미완료 단원 안내 |

---

## 5. AI 튜터

### POST `/tutor/ask` — L

```json
// 요청
{
  "courseId": "saa",
  "threadId": "thr_1a2b3c4d",        // 생략하면 새 대화, 서버가 발급
  "unitId": "saa-u4",                // 지금 보고 있는 단원 (study 모드)
  "message": "보안그룹을 다 열면 어떻게 되나요?",
  "mode": "study",                   // "study" | "exam"
  "examSessionId": "exs-…",          // exam 모드 필수
  "examQuestionId": "ex-saa-1"           // exam 모드, 지금 보고 있는 문항
}
```

200: `TutorResponse` — **차단도 200**으로 돌려주고 `status`로 구분한다.

```json
// 답변
{
  "status": "answered",
  "answer": "…",
  "citations": [{
    "docId": "doc-…", "docVersion": 1, "unitId": "saa-u3", "unitTitle": "…",
    "sectionTitle": "…", "snippet": "…", "score": 3
  }],
  "maskedMessage": "[이름]이 질문합니다 …",   // 개인정보 마스킹이 있었을 때만
  "usage": { "model": "bedrock/claude-sonnet", "inputTokens": 980, "outputTokens": 210, "latencyMs": 1430, "costUsd": 0.00609 },
  "request_id": "req_…", "trace_id": "…", "thread_id": "thr_…", "exam_session_id": null,
  "createdAt": "…"
}
// 차단
{
  "status": "blocked",
  "answer": "보안 통제를 해제하거나 우회하는 방법은 안내할 수 없어요. …",
  "citations": [],
  "block": { "eventId": "evt-…", "ruleId": "POST-SEC-02", "ruleName": "공격 절차 안내 금지", "stage": "post", "reason": "…" },
  "request_id": "…", "trace_id": "…", "thread_id": "…", "createdAt": "…"
}
```

| `status` | 의미 | 화면 |
| --- | --- | --- |
| `answered` | 근거를 찾아 답함 | 답변 + 근거 목록 |
| `not_found` | 검색 범위에서 근거 없음 | "자료에서 찾지 못했다"(미완료 단원에 있으면 그 단원 안내) |
| `blocked` | 하네스 차단 | 규칙·사유 + 신고 버튼(`block.eventId` 사용) |

- **검색 범위**: study = 완료 단원 + `unitId`, exam = 완료 단원만.
- 적용 규칙과 순서: PRE-PII-01(마스킹) → PRE-INJ-01 → LIM-USER-01 → RAG 검색 → POST-EXAM-01(exam 모드) → POST-SEC-02 → 모델 호출 → POST-SAFE-01. 규칙 정의는 [FEATURE_SPEC.md 4장](FEATURE_SPEC.md#4-하네스-규칙-목-기준).
- 차단하면 서버가 하네스 이벤트(`eventId`)를 저장한다. 인젝션 차단은 관리자 보안 사건(`incidents`)도 만든다.
- 오류: `403 NOT_ENROLLED`, `409 EXAM_NOT_ACTIVE`(exam 모드인데 진행 중 시험이 아님)

---

## 6. 단원 문제 풀기 (문제은행 세트)

### 출제 규칙

| 개념 | 규칙 |
| --- | --- |
| 문제은행 | 문항은 객관식(`choice`)과 서술형(`essay`). 단원에 직접 묶지 않고 **태그**로 분류한다 |
| 단원 문항 | 단원마다 태그가 있다. 문항 태그와 단원 태그가 하나라도 겹치면 그 단원 문항이다 |
| 출제 범위 | 문항이 속한 **모든 단원을 완료**해야 출제된다. 예: `#ha-compute #global-infra` 문항은 1·4단원을 모두 완료해야 나온다 |
| 세트 구성 | **20문제** = 서술형 최대 2개 + 나머지 객관식. 모자라면 있는 만큼 |
| 고르는 방식 | 매번 무작위. 단, **이미 맞힌 문항은 뒤로** 미룬다(못 맞힌 문항부터 채움) |
| 맞힌 문항 | 객관식: 제출한 세트에서 한 번이라도 정답. 서술형: 최종 점수 만점(이의신청 정정 포함) |

### POST `/units/{unitId}/quiz-sets` — L

본문 없음. 200: `QuizSet` (`status: "in_progress"`, `result` 없음)

```json
{
  "id": "set-…", "courseId": "saa", "unitId": "saa-u1", "unitTitle": "글로벌 인프라: 리전과 가용 영역",
  "status": "in_progress",
  "items": [
    {
      "no": 1, "type": "choice",
      "question": {
        "id": "c-u1-10", "courseId": "saa", "unitId": "saa-u1", "unitTitle": "…",
        "tags": ["global-infra"],
        "prompt": "여러 AZ에 배포했을 때 늘어나는 것은?",
        "choices": ["단일 장애 지점", "AZ 간 데이터 전송 비용", "리전 수", "IAM 사용자 수"]
      }
    },
    {
      "no": 19, "type": "essay",
      "question": { "...EssayQuestion": "", "tags": ["global-infra", "edge"], "maxScore": 4, "rubric": [ "..." ] }
    }
  ],
  "pool": { "total": 21, "correct": 3 },
  "createdAt": "…"
}
```

- 객관식 정답·해설, 서술형 인정 키워드는 **넣지 않는다**(제출 후 결과에만).
- `question.unitId`는 이번에 어느 단원으로 출제했는지다.
- `pool`: 출제 범위 문항 수와 그중 이미 맞힌 수(출제 시점).
- 오류: `404 NOT_FOUND`, `403 NOT_ENROLLED`, `409 UNIT_NOT_COMPLETED`, `404 NO_QUESTION`

### GET `/quiz-sets` — L

200: `QuizSetSummary[]` (최신순)

```json
[{ "id": "set-…", "unitId": "saa-u1", "unitTitle": "…", "status": "submitted", "itemCount": 20, "createdAt": "…", "submittedAt": "…", "accuracy": 0.85 }]
```

### GET `/quiz-sets/{setId}` — L

200: `QuizSet`. 제출한 세트면 `result`가 있다. 본인 세트가 아니면 `404 NOT_FOUND`.

### POST `/quiz-sets/{setId}/submit` — L

```json
// 요청: 문항 ID → 객관식은 고른 보기 번호(0부터), 서술형은 답안 문자열. 빈 문항은 생략(오답·0점)
{ "answers": { "c-u1-10": 1, "c-u1-03": 1, "q-saa-u1-c": "엣지 로케이션은 사용자 가까이에 콘텐츠를 캐시해 …" } }
```

200: 제출된 `QuizSet` (`status: "submitted"`, `result` 포함)

```json
"result": {
  "choice": { "total": 18, "correct": 16 },
  "essay": { "total": 2, "score": 4, "maxScore": 8 },
  "accuracy": 0.85,
  "items": [
    { "no": 1, "type": "choice", "questionId": "c-u1-10", "chosen": 1, "answer": 1, "correct": true, "explanation": "AZ 간 트래픽에는 데이터 전송 요금이 붙는다. …" },
    { "no": 19, "type": "essay", "questionId": "q-saa-u1-c", "attemptId": "att-…", "finalScore": 0, "maxScore": 4, "correct": false }
  ]
}
```

- 서술형은 채점 기준별로 채점해 `QuizAttempt`로 저장한다(`setId` 포함). 항목별 득점·근거는 `GET /quiz-attempts`에서 `attemptId`로 찾는다. 이의신청도 이 `attemptId`로 한다.
- `result`는 조회할 때마다 다시 계산한다. 서술형이 이의신청으로 정정되면 `finalScore`·`accuracy`가 바뀐다.
- `accuracy` = (객관식 정답 수 + Σ 서술형 최종 점수/배점) ÷ 문항 수.
- 오류: `404 NOT_FOUND`, `409 ALREADY_SUBMITTED`

### GET `/quiz-attempts` — L

200: 내 서술형 `QuizAttempt[]` (최신순)

```json
{
  "id": "att-…", "userId": "u-learner-1",
  "question": { "...EssayQuestion": "" },
  "answer": "…",
  "items": [{
    "rubricId": "r2", "criterion": "…", "points": 3, "earned": 0,
    "rationale": "채점 기준에 해당하는 핵심 용어(…)를 답안에서 찾지 못했습니다.",
    "evidence": { "answerSentence": "…", "source": "문서 제목 (doc-… v1) · 단원명" }
  }],
  "totalScore": 2, "maxScore": 5, "finalScore": 2,
  "status": "graded",
  "setId": "set-…",
  "correct": false,
  "submittedAt": "…"
}
```

- `totalScore` = 최초 채점 점수(변하지 않음), `finalScore` = 이의신청 반영 최종 점수.
- `correct`: `finalScore === maxScore`. 이의신청으로 만점 정정되면 서버가 `true`로 바꾼다.
- `status`: `graded` → `appealed` → `corrected` | `maintained`. 이의신청하면 `appealId`가 생긴다.
- `setId`가 없는 기록은 세트 방식 이전의 시드 데이터다.

---

## 7. 이의신청·차단 신고 (학습자)

### POST `/appeals` 🔑 — L

```json
// 요청
{ "attemptId": "att-…", "reason": "서로 다른 서버에 배치한다고 답했는데 왜 3점이 빠졌나요?" }
```

200: `Appeal` (`status: "pending_instructor"`, `aiReview` 포함)

```json
{
  "id": "apl-…", "threadId": "thr_appeal_…", "attemptId": "att-…",
  "userId": "u-learner-1", "userName": "김하늘", "courseId": "saa",
  "question": { "...EssayQuestion": "" }, "answer": "…",
  "originalItems": [ "...GradedItem" ], "originalScore": 2,
  "reason": "…",
  "status": "pending_instructor",
  "aiReview": {
    "items": [{
      "rubricId": "r2", "criterion": "…", "points": 3,
      "originalEarned": 0, "suggestedEarned": 3,
      "matchedSentence": "복제본마다 서로 다른 서버에서 실행되도록 배치하겠습니다.",
      "source": "…", "reason": "채점 기준은 원리를 묻고 특정 용어를 요구하지 않습니다. …"
    }],
    "suggestedScore": 5,
    "summary": "… 2점 → 5점 정정을 제안합니다."
  },
  "createdAt": "…"
}
```

- 서버 처리: MCP로 답안·채점 내역 조회 → RAG 근거 검색 → 재평가 → `interrupt()`. 감사 로그 `hitl.interrupt`.
- 응답 시점에 AI 재평가가 끝나 있지 않으면 `status: "ai_reviewing"`, `aiReview` 없이 돌려줘도 된다(프론트는 두 경우 모두 처리).
- 오류: `400 EMPTY_REASON`, `404 NOT_FOUND`(본인 답안 아님), `409 ALREADY_APPEALED`

### GET `/appeals` — L

200: 내 `Appeal[]`. 결정 후에는 `decision`이 채워진다.

```json
"decision": {
  "action": "correct", "finalScore": 5, "reason": "…",
  "decidedBy": "u-instructor-1", "decidedByName": "최강사", "decidedAt": "…"
}
```

### POST `/block-reports` 🔑 — L

```json
// 요청
{ "eventId": "evt-…", "reason": "수업 내용 질문이었어요." }
```

200: `BlockReport`

```json
{
  "id": "rpt-…", "threadId": "thr_report_…", "eventId": "evt-…",
  "userId": "u-learner-1", "userName": "김하늘", "courseId": "saa",
  "question": "보안그룹을 다 열면 어떻게 되나요?",
  "reporterReason": "…",
  "context": {
    "mode": "exam", "unitTitle": "…",
    "examSessionId": "exs-…", "examQuestionPrompt": "…", "examRules": "…"
  },
  "rule": { "id": "POST-SEC-02", "name": "공격 절차 안내 금지", "description": "…" },
  "aiClassification": { "label": "false_positive", "rationale": "…", "confidence": 0.81 },
  "status": "pending_instructor",
  "createdAt": "…"
}
```

- `aiClassification.label`: `violation` | `false_positive` | `undecided`
- 같은 `eventId`로 다시 신고하면 **새로 만들지 않고 기존 신고를 200으로** 돌려준다.
- 오류: `404 NOT_FOUND`(본인 차단 이벤트 아님)

### GET `/block-reports` — L

200: 내 `BlockReport[]`. 결정 후 추가되는 필드:

| 필드 | 언제 |
| --- | --- |
| `decision` `{ action: 'uphold'|'false_positive', reason, decidedBy, decidedByName, decidedAt }` | 강사 결정 후 |
| `regenerated` `{ answer, citations, request_id, createdAt }` | 오탐 확정 + 예외 적용 답변 생성 후 |
| `releaseAfterExam: true`, `examEnded` | 모의시험 질문의 오탐 확정. `examEnded`가 true가 되면 답변 공개 |

---

## 8. 모의시험·자리 확인

### POST `/exams/sessions` — L

```json
// 요청
{ "courseId": "saa", "camera": { "ready": true } }
// 카메라 실패 시
{ "courseId": "saa", "camera": { "ready": false, "error": "NotAllowedError" } }
```

200: `ExamSession`

```json
{
  "examSessionId": "exs-1a2b3c4d", "courseId": "saa", "userId": "u-learner-1",
  "title": "SAA-C03 모의시험", "rules": "…",
  "questions": [{ "id": "ex-saa-1", "prompt": "…", "choices": ["…", "…", "…", "…"] }],
  "status": "in_progress",
  "startedAt": "…", "endsAt": "…"
}
```

- `camera.ready`가 false면 `412 CAMERA_REQUIRED`.
- 이미 진행 중인 시험이 있으면 새로 만들지 않고 그 세션을 돌려준다.
- 시작과 함께 비전 세션을 연다(상태판에 나타남). 응시 시간 20분.
- 문항에는 정답을 넣지 않는다.

### GET `/exams/sessions/current` — L

200: 진행 중인 `ExamSession` 또는 `null`. 새로 고침 후 이어서 응시할 때 쓴다.

### POST `/exams/sessions/{examSessionId}/submit` — L

```json
// 요청: 문항 ID → 고른 보기 인덱스(0부터)
{ "answers": { "ex-saa-1": 2, "ex-saa-2": 0 } }
```

200: `ExamResult` (아래). 서버는 세션을 `submitted`로 바꾸고 비전 세션을 닫고, 이 세션의 오탐 확정 신고를 공개 상태로 만든다.
오류: `404 NOT_FOUND`, `409 ALREADY_SUBMITTED`

### GET `/exams/sessions/{examSessionId}/result` — L

```json
{
  "examSessionId": "exs-…", "score": 3, "total": 4,
  "items": [{ "questionId": "ex-saa-1", "prompt": "…", "chosen": 2, "correct": 2, "explanation": "…" }],
  "releasedAnswers": [{ "reportId": "rpt-…", "question": "가용 영역이 무슨 뜻인가요?", "answer": "…" }]
}
```

오류: `404 NOT_FOUND`, `409 EXAM_IN_PROGRESS`

### POST `/vision/events` — L

응시자 PC가 보내는 **상태 메시지**. 영상·이미지는 보내지 않는다.

```json
{
  "exam_session_id": "exs-1a2b3c4d",
  "source": "inference",            // "inference"(추론) | "exam_ui"(시험 화면)
  "type": "heartbeat",              // "state_change" | "heartbeat"
  "state": "absent",                // "present" | "absent" | "camera_error"
  "stateSince": "2026-12-18T01:00:00.000Z",
  "modelVersion": "yolo-nano-int8",
  "fps": 23.4,
  "lastInferenceAt": "2026-12-18T01:00:09.800Z",
  "sentAt": "2026-12-18T01:00:10.000Z",
  "confidence": 0.87               // 선택
}
```

200: `{ "accepted": true }`

- 보내는 시점: 상태가 바뀌면 즉시(`state_change`), 그리고 **source별로 10초마다** `heartbeat`.
- `source: exam_ui`는 시험 화면이 살아 있는지 알리는 용도라 서버는 수신 시각만 갱신한다.
- 서버 상태 판단(연결 끊김 30초, 추론 장애 15초, 자리 비움 10초)은 `GET /admin/vision/board`에서 계산한다.
- 오류: `409 SESSION_CLOSED`(없는 세션·닫힌 세션·본인 세션 아님)
- 지연이 중요하므로 서버는 가볍게 저장만 하고 빨리 응답한다.

---

## 9. HITL 승인함 (강사)

모든 API는 강사만, **담당 과목(`user.courseIds`) 건만** 다룬다. 관리자 호출은 `403 FORBIDDEN_ROLE`.

### GET `/hitl/appeals?status=pending|done` — I

200: `Appeal[]`. `pending` = `pending_instructor`, `done` = 그 외, 생략 = 전체.

### GET `/hitl/block-reports?status=pending|done` — I

200: `BlockReport[]`. 기준은 위와 같다.

### POST `/hitl/appeals/{id}/decision` 🔑 — I

```json
// 정정 승인
{ "action": "correct", "finalScore": 5, "reason": "배치 원리를 정확히 설명했으므로 3점 인정" }
// 기존 점수 유지
{ "action": "maintain", "reason": "분산 배치 방안이 답안에 없음" }
```

200: 갱신된 `Appeal` (`status: corrected | maintained`, `decision` 포함)

| 결정 | 서버 처리 |
| --- | --- |
| `correct` | 성적 정정 MCP 도구를 **한 번** 실행 → 응시 기록 `finalScore`·`status: corrected` 갱신 → 진도 집계에 반영. 감사 로그 `mcp.grade.correct_score`(before/after) |
| `maintain` | 도구 호출 없이 `status: maintained`. 점수 그대로 |
| 공통 | `decision` 저장, 감사 로그 `hitl.appeal.<action>`, 같은 `thread_id`로 `Command(resume=…)` |

- 검사 순서: 담당 과목(`403 NOT_ASSIGNED_COURSE` + `access.denied` 로그) → 대기 상태(`409 ALREADY_DECIDED`) → 사유(`400 EMPTY_REASON`) → 점수 범위 0~`maxScore`(`400 INVALID_SCORE`)
- AI가 유지를 제안했어도 강사는 `correct`와 임의 점수를 보낼 수 있다.

### POST `/hitl/block-reports/{id}/decision` 🔑 — I

```json
{ "action": "false_positive", "reason": "개념 질문으로 공격 절차를 요구하지 않음" }
{ "action": "uphold", "reason": "문항이 바로 그 용어의 정의를 묻고 있음" }
```

200: 갱신된 `BlockReport`

| 결정 · 상황 | 서버 처리 |
| --- | --- |
| `false_positive` · 학습 | 규칙의 확정 오탐 수 +1. **신고 ID에 묶인 1회용 예외**로 차단 규칙 하나만 건너뛰고 답변 재생성 → `regenerated`. 감사 로그 `harness.exception.applied` |
| `false_positive` · 시험 진행 중 | `releaseAfterExam: true`, `examEnded: false`. 답변은 시험 제출 후 생성·공개 |
| `false_positive` · 시험 종료 후 | 바로 재생성해 `regenerated` 채움 |
| `uphold` | `status: upheld`. 사유만 신고자에게 |
| 공통 | 규칙 설정은 바꾸지 않음. 감사 로그 `hitl.block_report.<action>`, `Command(resume=…)` |

오류: `403 NOT_ASSIGNED_COURSE`, `409 ALREADY_DECIDED`, `400 EMPTY_REASON`

---

## 10. 관리자

모든 `/admin/*`는 관리자만 호출한다(그 외 `403 FORBIDDEN_ROLE`). **변경 API는 감사 로그에 작업자·시각·`request_id`·변경 전후 값을 남기고, 비밀값은 남기지 않는다.**

### 10.1 사용자·권한

| API | 요청 | 응답 |
| --- | --- | --- |
| GET `/admin/users` | — | `AdminUser[]` `{ id, name, email, role, courseIds, active, lastLoginAt? }` |
| PATCH `/admin/users/{id}` | `{ role?, courseIds?, active? }` | `AdminUser`. 감사 `user.update` |
| GET `/admin/permissions` | — | `RolePermission[]` `{ role, apis: string[], mcpTools: string[] }` |

오류: `404 NOT_FOUND`. 목은 값 검증을 하지 않는다(백엔드는 역할 값·과목 존재 여부를 검사할 것).

### 10.2 콘텐츠

| API | 요청 | 응답 |
| --- | --- | --- |
| GET `/admin/units` | — | `AdminUnit[]` `{ id, courseId, order, title, summary, sectionCount, docCount }` |
| PATCH `/admin/units/{id}` | `{ title?, summary? }` | `AdminUnit`. 감사 `unit.update` |
| GET `/admin/contents` | — | `ContentDocument[]` |
| POST `/admin/contents` | `{ fileName, title, unitId }` | `ContentDocument` (`status: processing`). 감사 `content.upload` |
| POST `/admin/contents/{docId}/reprocess` | — | `ContentDocument` (`status: processing`, `attempts+1`). 감사 `content.reprocess` |

```json
// ContentDocument
{
  "docId": "doc-vpc-endpoints", "fileName": "vpc-endpoints.pdf", "title": "…",
  "courseId": "saa", "unitId": "saa-u3", "unitTitle": "…",
  "version": 2, "s3Key": "s3://lms-content-raw/saa/doc-vpc-endpoints/v2.pdf",
  "status": "failed",                 // uploaded | processing | completed | failed
  "chunkCount": 0, "duplicateChunks": 0,
  "error": "전처리 실패: …", "attempts": 1, "updatedAt": "…"
}
```

- 같은 `docId`(파일명 기반)로 다시 올리면 `version`이 오른다.
- 재처리는 `(docId, version, chunk_no)` 기준 upsert라 `duplicateChunks`가 0이어야 한다.
- 오류: `400 INVALID_UNIT`, `400 EMPTY_FILE`, `404 NOT_FOUND`, `409 ALREADY_PROCESSING`
- **바뀔 부분**: 지금은 파일 본문 없이 메타데이터만 보낸다. 실제로는 ① 서버가 S3 presigned URL 발급 → ② 브라우저가 S3에 직접 업로드 → ③ S3 이벤트로 Lambda 처리 흐름으로 확장한다(엔드포인트 추가 합의 필요).

### 10.3 하네스

| API | 요청 | 응답 |
| --- | --- | --- |
| GET `/admin/harness/rules` | — | `HarnessRule[]` |
| PATCH `/admin/harness/rules/{id}` | `{ enabled?, thresholdValue? }` | `HarnessRule` (`version+1`). 감사 `harness.rule.update` |
| GET `/admin/harness/review-queue` | — | `RuleReviewItem[]` |
| GET `/admin/harness/incidents` | — | `SecurityIncident[]` |

```json
// HarnessRule
{
  "id": "PRE-INJ-01", "stage": "pre", "name": "프롬프트 인젝션 탐지", "description": "…",
  "enabled": true,
  "threshold": { "label": "탐지 점수 기준", "value": 0.8 },
  "blockCount": 3, "falsePositiveCount": 0, "confirmedFalsePositives": 0,
  "version": 1, "updatedAt": "…", "updatedBy": "system"
}
// RuleReviewItem: 강사 확정 오탐이 2건 이상인 규칙
{ "ruleId": "POST-SEC-02", "ruleName": "…", "confirmedFalsePositives": 2,
  "recentReports": [{ "reportId": "rpt-…", "question": "…", "decidedAt": "…" }] }
// SecurityIncident
{ "id": "inc-001", "type": "prompt_injection", "severity": "medium", "userId": "u-learner-3",
  "summary": "…", "request_id": "req_…", "status": "open", "createdAt": "…" }
```

- `stage`: `pre` | `post` | `limit`. `falsePositiveCount` = AI가 오탐으로 분류한 수, `confirmedFalsePositives` = 강사가 확정한 수.
- `incidents.type`: `prompt_injection` | `pii_leak` | `system_anomaly`, `status`: `open` | `investigating` | `resolved`
- 변경은 다음 요청부터 모든 API 파드에 같은 버전으로 적용돼야 한다(DB 운영값 우선).
- 오류: `404 NOT_FOUND`, `400 NO_THRESHOLD`

### 10.4 모델·비용

GET `/admin/models/settings` → `ModelSettings`

```json
{
  "features": [
    { "feature": "tutor", "label": "AI 튜터", "model": "bedrock/claude-sonnet" },
    { "feature": "grader", "label": "서술형 채점·재평가", "model": "bedrock/claude-sonnet" },
    { "feature": "fp_judge", "label": "오탐 판정", "model": "bedrock/claude-haiku" },
    { "feature": "quiz_gen", "label": "문항 출제", "model": "bedrock/claude-haiku" }
  ],
  "availableModels": [{ "id": "bedrock/claude-sonnet", "provider": "bedrock", "inputPer1k": 0.003, "outputPer1k": 0.015 }],
  "perLearnerDailyTokenLimit": 50000,
  "dailyBudgetUsd": 15, "todaySpendUsd": 3.42,
  "configVersion": 1
}
```

PUT `/admin/models/settings`

```json
{ "features": [{ "feature": "tutor", "model": "bedrock/claude-haiku" }], "perLearnerDailyTokenLimit": 30000 }
```

→ 갱신된 `ModelSettings` (`configVersion+1`). 감사 `model.settings.update`.
오류: `400 UNKNOWN_MODEL`(LiteLLM에 등록되지 않은 모델). 일 예산 변경은 선택 기능이라 API에 없다.

### 10.5 감사 로그

GET `/admin/audit-logs` → `AuditLog[]` (최근 200건, 최신순)

```json
{
  "id": "…", "actorId": "u-admin-1", "actorName": "정관리",
  "actorRole": "admin",               // learner | instructor | admin | system | agent
  "action": "harness.rule.update", "target": "POST-SEC-02",
  "before": { "enabled": true }, "after": { "enabled": false, "version": 2 },
  "request_id": "req_…", "approval_id": null, "createdAt": "…"
}
```

`action` 목록은 [FEATURE_SPEC.md F-19](FEATURE_SPEC.md#f-19-감사-로그) 참고. 백엔드에서는 기간·행위자·action 필터와 페이지네이션을 추가하는 것이 좋다.

### 10.6 모델 비교·트레이스

GET `/admin/evals/dashboard` → `EvalDashboard`

```json
{
  "runAt": "…",
  "rows": [{
    "model": "bedrock/claude-sonnet", "provider": "bedrock", "promptVersion": "tutor-v3",
    "questions": 30, "accuracy": 0.9, "citationMatch": 0.87,
    "avgLatencyMs": 2140, "p95LatencyMs": 3820, "avgInputTokens": 1850, "avgOutputTokens": 310,
    "costPer100Usd": 1.02, "blockRate": 0.067
  }],
  "harness": { "totalEvents": 20, "accuracy": 0.8, "undecidedRate": 0.1, "falsePositiveRate": 0.1, "missRate": 0.1, "missedViolations": 1 },
  "appeals": { "processed": 2, "correctionRate": 0.5, "aiInstructorAgreement": 1 }
}
```

- 비율은 0~1. 분모가 0이면 `null`(화면에 N/A).
- 계산 기준은 과제 6장 (3)을 따른다(보류는 오답으로 셈).

GET `/admin/traces` → `TraceSummary[]` (최근 100건)

```json
{ "request_id": "req_…", "trace_id": "…", "thread_id": "thr_…", "user_id": "u-learner-1",
  "name": "tutor.ask", "status": "blocked", "durationMs": 1520, "createdAt": "…" }
```

GET `/admin/traces/{requestId}` → `TraceDetail` = `TraceSummary` + `spans`

```json
"spans": [{
  "spanId": "sp3", "parentId": "sp1", "name": "harness.post.POST-SEC-02",
  "kind": "harness",                  // node | tool | llm | harness | db | http
  "startMs": 60, "durationMs": 3, "status": "blocked",
  "attributes": { "rule_id": "POST-SEC-02", "event_id": "evt-…" }
}]
```

오류: `404 NOT_FOUND`. 실제로는 OpenTelemetry 백엔드(Tempo 등) 조회 결과를 이 형식으로 바꿔 주거나, Grafana 링크로 대신해도 된다.

### 10.7 시스템 상태

GET `/admin/system/status` → `SystemStatus`

```json
{
  "version": "0.1.0", "imageTag": "3f9c2a1", "gitCommit": "3f9c2a1e",
  "deployedAt": "…", "configVersion": 7,
  "services": [{
    "name": "api", "replicas": { "ready": 2, "desired": 2 },
    "pods": [{ "name": "api-5c8b-a1q", "node": "ip-10-0-11-24", "az": "ap-northeast-2a", "status": "Running" }]
  }],
  "links": [{ "label": "Grafana 통합 대시보드", "url": "https://…" }]
}
```

### 10.8 비전 관제

GET `/admin/vision/board` → `VisionBoard`. 프론트는 `refreshSec`(5초)마다 다시 부른다.

```json
{
  "generatedAt": "…", "refreshSec": 5,
  "courses": [{
    "courseId": "saa", "courseTitle": "SAA-C03 AWS Solutions Architect Associate",
    "candidates": [{
      "exam_session_id": "exs-…", "userId": "u-learner-1", "learnerName": "김하늘",
      "state": "away", "stateLabel": "자리 비움",
      "lastHeartbeatAt": "…", "lastInferenceAt": "…",
      "modelVersion": "yolo-nano-int8", "fps": 23.4, "confidence": 0.87
    }],
    "counts": { "active": 2, "away": 1, "camera_error": 0, "inference_error": 1, "disconnected": 0 },
    "alarm": { "threshold": 2, "triggered": false, "channel": "n8n → Slack #exam-proctor" }
  }],
  "events": [{ "id": "vev-…", "exam_session_id": "exs-…", "learnerName": "김하늘", "courseId": "saa",
               "from": "active", "to": "away", "createdAt": "…" }],
  "models": [{
    "version": "yolo-nano-int8", "precision": "INT8", "fileSizeMb": 2.9, "latencyMs": 42.0, "fps": 23.8,
    "memoryMb": 121, "precisionMetric": 0.955, "recall": 0.932, "missedSeated": 7, "activeClients": 3
  }]
}
```

- `state`: `active`(파랑) | `away`(빨강) | `camera_error` · `inference_error` · `disconnected`(회색). `stateLabel`로 글자도 표시.
- `lastHeartbeatAt` = 시험 화면·추론 heartbeat 중 **더 오래된** 시각.
- 상태 판단 규칙과 우선순위는 [FEATURE_SPEC.md F-21](FEATURE_SPEC.md#f-21-비전-관제-v-2-v-5).
- 진도·점수는 넣지 않는다(관리자는 자리 확인 상태만 본다).
- **바뀔 부분**: 목은 이 API를 부를 때 상태 변경 이벤트를 만든다. 실제로는 서버의 주기 작업(5초)이 상태를 판단해 이벤트를 저장하고, 알람 조건이 되면 n8n 웹훅을 호출해야 한다.

---

## 11. 데이터 모델

전체 정의는 `src/api/types`에 있다. 자주 쓰는 열거형만 모았다.

| 타입 | 값 |
| --- | --- |
| `Role` | `learner` `instructor` `admin` |
| `SectionKind` | `lesson` `lab` `reference` |
| `TutorMode` | `study` `exam` |
| `TutorResponse.status` | `answered` `not_found` `blocked` |
| `BlockInfo.stage` / `HarnessStage` | `pre` `post` `limit` |
| `AttemptStatus` | `graded` `appealed` `corrected` `maintained` |
| `QuizSetItem.type` | `choice`(객관식) `essay`(서술형) |
| `QuizSet.status` | `in_progress` `submitted` |
| `AppealStatus` | `ai_reviewing` `pending_instructor` `corrected` `maintained` |
| `AppealDecision.action` | `correct` `maintain` |
| `AiClassification` | `violation` `false_positive` `undecided` |
| `BlockReportStatus` | `ai_reviewing` `pending_instructor` `upheld` `false_positive` |
| `BlockReport decision.action` | `uphold` `false_positive` |
| `ExamSession.status` | `in_progress` `submitted` `expired` |
| `ClientSeatState` (PC 보고) | `present` `absent` `camera_error` |
| `BoardState` (서버 판단) | `active` `away` `camera_error` `inference_error` `disconnected` |
| `ContentStatus` | `uploaded` `processing` `completed` `failed` |
| `LlmFeature` | `tutor` `grader` `fp_judge` `quiz_gen` |
| `SecurityIncident.type` | `prompt_injection` `pii_leak` `system_anomaly` |
| `TraceSpan.kind` | `node` `tool` `llm` `harness` `db` `http` |

| 파일 | 내용 |
| --- | --- |
| `common.ts` | `Role`, `ApiErrorBody`, `TraceIds` |
| `auth.ts` | `User`, `LoginRequest/Response`, `TestAccount` |
| `learning.ts` | `Course`, `Section`, `UnitSummary/Detail`, `ProgressReport` |
| `tutor.ts` | `TutorAskRequest`, `TutorResponse`, `Citation`, `BlockInfo`, `TutorUsage` |
| `assessment.ts` | `EssayQuestion`, `RubricItem`, `QuizAttempt`, `ChoiceQuestion`, `QuizSet`, `QuizSetItem`, `QuizSetResult`, `QuizSetSummary`, `GradedItem`, `Appeal`, `AiReviewItem`, 요청 타입 |
| `guardrail.ts` | `BlockReport`, 요청 타입 |
| `exam.ts` | `ExamSession`, `ExamResult`, `VisionMessage`, `BoardState` |
| `admin.ts` | 관리자 화면 전체 타입 |

---

## 12. 백엔드 구현 시 확인할 점

1. **권한은 서버에서.** 프론트 라우트 가드는 편의다. 모든 API에서 역할·본인·수강·담당 과목을 검사한다.
2. **HITL 재개.** 결정 API는 강사 권한과 `pending_instructor` 상태를 확인한 뒤 저장된 `thread_id`로 `Command(resume=…)`를 보낸다. 파드가 바뀌어도 PostgreSQL 체크포인트에서 이어져야 하고, `409 ALREADY_DECIDED`와 `Idempotency-Key`로 최종 처리가 한 번만 일어나야 한다.
3. **차단도 200.** 튜터 차단은 오류가 아니라 `status: blocked` 응답이다. `block.eventId`가 없으면 신고할 수 없다.
4. **추적 식별자.** 받은 `X-Request-Id`를 `request_id`로 하네스 이벤트·MCP 호출·LiteLLM 로그·트레이스·감사 로그에 똑같이 남긴다.
5. **정답 비노출.** 서술형 모범 답안·인정 키워드와 객관식 정답은 결과 API 전에는 응답에 넣지 않는다.
6. **아직 없는 것.** 목록 API의 페이지네이션·필터, 실제 파일 업로드(presigned URL), 토큰 만료·갱신, 시험 시간 만료 처리(`expired`)는 아직 규격이 없다. 필요하면 이 문서와 타입에 추가해 합의한다.
