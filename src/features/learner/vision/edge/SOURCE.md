# 좌석 판정 원본 복사본 (수정 금지)

이 폴더의 `.js` 파일은 `lms_backend/edge/yolo/browser/`의 판정 원본을 수정 없이 복사한 것입니다. 원본은 같은 입력에 Python 구현과 같은 판정을 내는지 테스트합니다.
판정을 바꿀 때는 원본을 고치고 Python·JS 일치 테스트를 통과시킨 뒤 다시 복사합니다. 이 폴더에서 직접 고치지 않습니다.
`.d.ts`는 TypeScript용 타입 선언만 담습니다.

| 파일 | 역할 | SHA-256 (원본과 같음) |
|---|---|---|
| `seat.js` | 레터박스 전처리, YOLOX 후처리(person, NMS) | d165ff8385f58da75378e5f2a21bfdf59500f8019f135cd75df3d7c20ddb5e70 |
| `seat_profile.js` | 자세 목록·대상 박스 선택 (E가 사용) | f232be9c585aa00b4b45aa925a688d1e5186cd2dd253edd9626456a59ac5847d |
| `seat_estate.js` | E 공간 판정, E 초기 보정(`ECalibrator`) | 30142870a303853b6928b6c99172ae82cadc0f6ddc4bb4d80b5390f7f9c1a6dd |
| `seat_time_policy.js` | 시간 판정 후보 (운영은 E-2만 사용) | f3b1f7b0cde6795d39b6c19aedd9e105ef171bfd4cdc6b8fdd5a265afa71bed8 |

`pnpm test:vision`이 원본과 해시를 비교합니다.
