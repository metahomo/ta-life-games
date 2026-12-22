# API Contract — /api (Fastify 9527, 프론트는 상대경로로 호출)

## 0. 공통

- 모든 경로는 `/api` 로 시작한다. nginx → 9507(Vite) → `/api` 프록시 → `127.0.0.1:9527`. 경로를 고쳐 쓰지 않는다.
- 요청·응답 본문은 JSON(UTF-8)이다. 파일 업로드(꾸러미·장면)만 `multipart/form-data` 를 쓴다.
- **오류 형식**: `{ "detail": "<사용자에게 보일 문장, 용어표 키로 해석된 값>", "code": "<기계용 코드>" }`

| HTTP | code | 뜻 |
|---|---|---|
| 400 | `VALIDATION` | 요청 형식 오류(어느 항목이 기대값과 다른지 detail 에 적음) |
| 401 | `ROLE_REQUIRED` | 역할 세션이 없음 |
| 403 | `ROLE_FORBIDDEN` | 다른 역할의 API |
| 404 | `NOT_FOUND` / `NOT_PROVIDED` | 없음 / 제공하지 않는 정보(개인별·순위 통계, FR-103) |
| 409 | `NOTICE_REQUIRED` · `STATE_CONFLICT` | 고지 미확인(FR-010) · 상태 전이 위반 |
| 423 | `GATE_G0` … `GATE_G9` | 게이트가 막음. 응답에 `gate: {code, reason_key, releaser_role}` 를 더한다(FR-006) |
| 429 | `PIN_RATE_LIMIT` | PIN 확인 5회/15분 초과 |
| 503 | `MODEL_UNAVAILABLE` | 모델 무응답. 단 실습 API 는 이 오류 대신 대체 경로 결과를 200 으로 돌려준다(FR-012·023·042) |

- 응답과 로그에 DB 접속 정보·PIN·학습자 자유 입력 원문을 넣지 않는다(관리자 반출 결과 제외).
- **역할**: `learner`(별칭 세션) · `it_admin` · `instructor` · `researcher` · `writer` · `operator`. 표의 "역할" 열에 없는 역할로 부르면 403 이다.

## 1. 공통·역할

| 메서드 경로 | 역할 | 하는 일 | FR |
|---|---|---|---|
| GET `/api/health` | 누구나 | `{db, migration, model}` 상태 | 배포 |
| GET `/api/dashboard` | 누구나 | 지표 8종(개인 단위 없음) | FR-001 |
| POST `/api/auth/login` `{username, password}` | 누구나 | 계정 대조 → 서명 세션 쿠키, `{user:{id,username,display_name,role,perms[]}}`. 틀리면 401 `AUTH_FAILED`, 5회 실패 15분 잠금 429 `AUTH_LOCKED` | FR-003 · R14 |
| POST `/api/auth/logout` | 로그인 사용자 | 세션 종료 | FR-003 |
| GET `/api/auth/me` | 누구나 | 로그인 상태(`user` 또는 `null`)와 권한 목록 | FR-003 |
| GET·POST·PUT `/api/users[/:id]` | operator(`users.manage`) | 사용자 목록·만들기·역할/활성 변경, 역할 권한표 조회 | FR-003 |
| GET `/api/gates/open?target=` | 모든 역할 | `v_gate_open` 결과 + 게이트 상수(사유·해제 주체) | FR-005·006·007 |
| POST `/api/gates/:id/request-release` | 해제 주체가 아닌 사용자 | 해제 요청 일시 기록 | FR-006 |
| POST `/api/gates/:id/clear` | 게이트별 해제 주체만 | 해제(`chk_gate_releaser` 와 이중 검사) | FR-004 |
| GET `/api/glossary/:version` | 누구나 | 용어표 키 → 문구 | FR-008 |
| GET·PUT `/api/policies[/:key]` | GET 누구나, PUT operator | 정책값 조회·설정 | FR-113 |

## 2. 학습자 실습 (M03·M04·M05·M07·M13)

| 메서드 경로 | 역할 | 하는 일 | 막는 게이트 | FR |
|---|---|---|---|---|
| GET `/api/scenarios` | learner | 승인 장면 목록(게임·도·잠금 여부) | — | FR-125 |
| POST `/api/sessions` `{scenario_version_id, hidden_mode}` | learner | 회차 만들기(판본 고정, 입력 모드 결정) | G0·G9 | FR-011·016·035 |
| POST `/api/sessions/:id/notice-ack` | learner | 고지 확인 시각 기록 | — | FR-010 |
| POST `/api/sessions/:id/start` | learner | 시작(고지 없으면 409) → 첫 상대역 대사 | — | FR-010·012 |
| POST `/api/sessions/:id/turns` `{kind:'choice', ego_state}` 또는 `{kind:'free', text, self_ego_state}` | learner | 위기 점검 → (자유 입력이면 판정) → effect 적용 → 다음 대사 | G1·G2·G3 | FR-013·014·020~023·040~044 |
| POST `/api/sessions/:id/devices` `{kind:'capture'\|'hint'\|'triangle'}` | learner | 포착·힌트·삼각형 기록과 결과 | G1 | FR-050~054 |
| POST `/api/sessions/:id/stop` | learner | 학습자 멈추기·그만두기(중단 결말) | — | FR-017·120 |
| POST `/api/sessions/:id/decline` | learner | 2·3도 참여 거절 → 대체 과제 안내 | — | FR-018 |
| POST `/api/sessions/:id/resume-request` | learner | G1 재개 확인 요청 | — | FR-022 |
| POST `/api/sessions/:id/resume` | instructor | G1 해제·재개(교수자 계정 로그인) | — | FR-022 |
| GET `/api/sessions/:id/review` | learner(본인) | 해설·본보기·추이(같은 판정 버전, 모드별)·역할 궤적·자기 인식 차이. 정지·중단 회차는 기록 정리만 | — | FR-030~033·036·038·126 |
| PUT `/api/consent` `{status}` | learner(본인) | 동의·거절·철회(첫 동의 때 가명 키 발급) | — | FR-034·073 |
| POST `/api/sessions/:id/record` `{action:'lock'\|'delete'}` | learner(본인) | 잠금·삭제, G9 해제 | G9 해제 | FR-035·037 |

`POST /turns` 응답:

```json
{
  "turn": { "seq": 4, "formula_mark_key": "...", "role_trace": {"from": "victim", "to": "persecutor"} },
  "counterpart": { "line": "...", "replaced_default": false },
  "judgment": { "status": "recorded|withheld", "ego_state": "A", "rationale": "...", "confidence": 0.82,
                "version": "j-…", "agreement_rate": 0.0, "reference_only": true, "alternatives": [] },
  "mode": "mixed|choice_only",
  "ended": null,
  "stopped": null
}
```

`stopped` 가 있으면 `{gate:'G1', contacts:[{kind, text}], contact_missing}` 이고, 그 뒤 `/turns` 는 423 `GATE_G1` 이다.

## 3. 관리자

| 메서드 경로 | 역할 | 하는 일 | 게이트 | FR |
|---|---|---|---|---|
| POST `/api/install/diagnose` | it_admin | 사양 측정 → 모델 크기·자유 입력 허용 | G0 발생·해제 | FR-090·091 |
| POST `/api/install/packages` (multipart zip) | it_admin | 갱신 꾸러미 검사(해시·판본) → 적용 이력 추가 | — | FR-092·093 |
| PUT `/api/install/contacts` | it_admin | 도움 연락처·확인 일자 | — | FR-094 |
| POST `/api/install/complete` | it_admin | 시험 회차 확인 뒤 설치 완료(연락처 없으면 409) | — | FR-094·095 |
| POST `/api/validation/candidates` | researcher | 후보 모델·프롬프트 버전 등록 | — | FR-060 |
| PUT `/api/validation/labels/:judgment_id` | researcher | 연구자 정답 | — | FR-061 |
| POST `/api/validation/runs` `{candidate_ids[]}` | researcher | 재측정(표본 부족이면 409) | — | FR-062 |
| POST `/api/validation/candidates/:id/approve` | researcher | 승인·고정(통과 측정 없으면 423 GATE_G4) | G4 | FR-063·064 |
| GET `/api/exports/eligible?from&to&scenario` | researcher | 대상(가명 키만)·제외 건수 | G5 | FR-070·071 |
| POST `/api/exports` | researcher | 익명화 → 검토 요약 → 확정 시 파일 생성 | G5 | FR-072·075 |
| GET `/api/exports/:batch_id/file` | researcher | 반출 파일 내려받기(키 대응표 없음) | — | FR-071 |
| POST `/api/submissions` (multipart yaml) | writer | 제출 → 필드별 형식 검사 결과 | G6 | FR-080 |
| POST `/api/submissions/:id/review-request` `{checklist, source}` | writer(본인 제출만) | 감수 요청 | G6 | FR-081·082 |
| GET `/api/reviews/queue` · POST `/api/reviews/:submission_id` `{checks×4, decision, reason}` | researcher | 감수·승인·반려 | G7 | FR-083~085 |
| GET `/api/stats/groups?period` | instructor | 모드·판정 버전별 집단 통계(작은 집단은 가림) | G8 | FR-100~103 |
| POST `/api/stats/opinions` | instructor | 수업 의견 | — | FR-104 |
| POST `/api/group-reports` | instructor | 학기 보고 고정 저장·파일 | G8 | FR-104 |
| POST `/api/stats/regroup-request` | instructor | 집계 단위 재설정 요청(operator 에게) | G8 | FR-101 |

동의를 요청하는 API 는 만들지 않는다(FR-074). 개인별·순위 통계 경로는 404 `NOT_PROVIDED` 다(FR-103).
