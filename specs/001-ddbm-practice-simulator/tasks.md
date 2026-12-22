# Tasks: Life Games People Play — 001-ddbm-practice-simulator

**Input**: Intent-Tasks.md(마스터-디테일) · plan.md(개정 2026-12-21) · research.md(R1~R14) · data-model.md · contracts/ · design/ UC_00~UC_10 · SD_01 · SD_02 · SD_03 · ddbm_ddl.sql · style-guide.html
**작성 규칙**: `~/miniproject-kms/2_intent/Intent-Tasks.md` — 작업마다 파일·완료(검증)·근거를 적는다. 시험은 작업 안에 넣는다(공용 시험 도구만 따로 둔다). `[P]` 는 다른 파일만 건드리는 작업에만 붙인다.
**순서(요청)**: 0 설계 → 1 DB 스키마·시드 → 2 백엔드 API(/api) → 3 인증·RBAC → 4 화면 → 5 대시보드 → 6 check_project.sh → 7 통합 점검

표기: `[x]` = 실행해서 확인함. 확인 못 한 것은 `(미검증: …)` 으로 남긴다.

## 0. 설계 먼저

- [x] T000 plan·research·data-model·spec 개정(MariaDB, 계정 로그인 + RBAC)
      파일: specs/001-…/plan.md · research.md(R13·R14) · data-model.md · spec.md(FR-001·003·110, Assumptions)
      완료: 개정 머리줄과 R13·R14 가 있다
      근거: 구현 요청 2026-12-21 · R13 · R14
- [x] T002 Intent-* 4종 재대조 → spec FR-130~134·§0-1, plan 개정 ⓪, research R13 해결
      파일: spec.md · plan.md · research.md
      완료: Intent-Specify 12절 모두 §0-1 표에 대응 요구가 있다
      근거: 사용자 요청 2026-12-21 "Intent 저장되었어 다시 점검"
- [x] T001 SD_03 DDL 원문이 MariaDB 에서 무수정·멱등으로 도는지 확인
      파일: design/ddbm_ddl.sql(읽기만)
      완료: 빈 DB 에 2회 실행 → 오류 0, 테이블 27·뷰 4
      근거: 배포 조건 "SD_03 DDL 을 따른다" · R13

## 1. DB 스키마·시드

- [x] T010 워크스페이스 골격과 공용 시험 도구(시험 DB 초기화, 모델 가짜 어댑터, 네트워크 차단)
      파일: package.json · apps/api/package.json · apps/web/package.json · apps/api/tests/helpers.ts · apps/api/vitest.config.ts · .env.example
      완료: `npm run test -w apps/api` 가 빈 시험으로 통과
      근거: plan Constitution ②
- [x] T011 마이그레이션 실행기 + 001(DDL 원문 복사) + 002(AUTO_INCREMENT)
      파일: db/migrations/001_ddbm_ddl.sql · 002_identity.sql · apps/api/src/storage/migrate.ts
      완료: 시험 — 001 과 design/ddbm_ddl.sql 바이트 일치, 2회 적용 후 객체 수 불변(T-01·T-02)
      근거: FR-114 · R8 · R13
- [x] T012 003 트리거 6종(TRG-G0·G1·G4·G5·G6·G9)
      파일: db/migrations/003_triggers.sql
      완료: 시험 — 위반 6건 모두 거부, DDL 위반 3문(chk_judgment_g2·chk_review_g7·chk_gate_releaser) 거부(T-03·T-04)
      근거: FR-016·022·035·063·070·081·084·004
- [x] T013 004 spec 컬럼 + app_user · role_permission · audit_log
      파일: db/migrations/004_spec_columns.sql
      완료: 시험 — 컬럼 존재, learner 역할인데 learner_id 없는 사용자 거부
      근거: FR-003·013·017·024·033·041·044 · R14
- [x] T014 시드 — 화면마다 보일 만큼: 기관 2·설치 프로파일 2·꾸러미 적용 3·연락처, 용어표 2판, 장면 9벌(게임 3 × 1~3도, 상태 섞임), 판정 버전 4(승인 2·후보 1·반려 1), 계정 12(역할 6종), 학습자 8·회차 40(결말·탈출·정지·중단·진행 중), 판정·연구자 정답·일치율 측정, 정지 로그, 동의(동의·거절·철회), 반출 1, 제출·형식 검사·감수, 게이트 이력(열린 것 포함), 집단 보고, 정책 키(NULL)
      파일: db/seed/seed.ts · content/scenarios/*.yaml · content/glossary.yaml · content/crisis-keywords.yaml · content/prompts/*
      완료: 시험 — 시드 2회 실행 후 행 수 같음(멱등), 화면별 최소 행 수 검사
      근거: 구현 요청(시드) · FR-008·112

## 2. 백엔드 API (/api, Fastify 9527)

- [x] T020 서버 골격: 127.0.0.1:9527, prefix /api, 오류 {detail, code}, /api/health
      파일: apps/api/src/server.ts · app.ts · errors.ts
      완료: 시험 — /api/health 200 {db,migration,model}, 없는 경로 404 {detail,code}
      근거: contracts/api §0 · 배포 조건
- [x] T021 M02 용어·정책, M12 게이트 원장(/api/gates/open·request-release·clear), 게이트 상수표
      파일: apps/api/src/modules/reference.ts · gates.ts · packages/shared(→ apps/api/src/shared/gates.ts)
      완료: 시험 — 열린 게이트 수 = v_gate_open 행 수, 잘못된 역할 해제 거부
      근거: FR-004·005·006·007·113·114
- [x] T022 LLM 어댑터(로컬 Ollama 127.0.0.1 만, 제한 시간, 직렬 큐, 가짜 어댑터) + 장면 YAML 로더·엔진(effect advance/hold/exit)
      파일: apps/api/src/llm/adapter.ts · apps/api/src/content/scenes.ts · engine.ts
      완료: 시험 — 비루프백 MODEL_BASE_URL 기동 거부, effect 3종, 같은 응답 열 재생 결과 일치(T-05·SC-009)
      근거: FR-012·014·110 · R3·R4
- [x] T023 UC_01·UC_04·UC_03·UC_02 실습 API — 회차 생성·고지·시작·차례(위기 점검 → 판정 → effect)·장치·멈춤·거절·재개
      파일: apps/api/src/modules/play.ts · crisis.ts · judge.ts
      완료: 시험 — 고지 없이 시작 409(T-07), 역할 이탈 대사 → 기본 대사(T-08), 위기 키워드 → 정지·다음 차례 423(T-10), 깨진 판정 미기록·선택지 모드(T-12), 자유 입력 불허 PC 의 mixed 거부(T-15), 포착·힌트 로그(T-17)
      근거: FR-010~025 · FR-040~054 · FR-120
- [x] T024 UC_05 돌아보기·동의·기록 정리 API
      파일: apps/api/src/modules/review.ts
      완료: 시험 — 추이가 판정 버전·모드별로 갈림, 정지 회차 제외(T-19), 정리 전 새 회차 423 G9(T-20), 삭제 시 본문 비움
      근거: FR-030~039 · FR-025
- [x] T025 UC_09 설치·갱신 API(S0)
      파일: apps/api/src/modules/install.ts
      완료: 시험 — 사양 미달이면 G0 열리고 설치는 계속, 연락처 없으면 완료 409, 손상 꾸러미 판본 불변
      근거: FR-090~095
- [x] T026 UC_06 판정 재검증 API(S3)
      파일: apps/api/src/modules/validation.ts
      완료: 시험 — 통과 측정 없이 승인 423 G4(T-22), 정답 0건 재측정 409(T-23)
      근거: FR-060~065
- [x] T027 UC_07 익명 반출 API(S4)
      파일: apps/api/src/modules/exports.ts
      완료: 시험 — 동의 유효 건만 묶음, 키 대응표 없음, 익명화 내역 기록(T-24)
      근거: FR-070~075
- [x] T028 UC_08 장면 제출·감수 API(S5-W·S5-R)
      파일: apps/api/src/modules/scenes.ts
      완료: 시험 — 결함 YAML 필드별 오류·3도 대화 반려(T-25), 오류 제출 감수 거부(T-26), 점검 미충족 승인 거부
      근거: FR-080~086
- [x] T029 UC_10 집단 통계·보고 API(S6)
      파일: apps/api/src/modules/stats.ts
      완료: 시험 — group_min_size NULL 이면 수치 가림, 개인별 요청 404 NOT_PROVIDED(T-27), 판정 버전별 분리
      근거: FR-100~104
- [x] T02A 대시보드 API(지표 8종, 개인 단위 없음)
      파일: apps/api/src/modules/dashboard.ts
      완료: 시험 — 8개 키 존재, 응답에 별칭·자유 입력 없음
      근거: FR-001

## 3. 인증·RBAC

- [x] T030 로그인·로그아웃·현재 사용자(/api/auth/*), scrypt, 서명 세션 쿠키, 5회 실패 잠금
      파일: apps/api/src/auth/auth.ts · session.ts
      완료: 시험 — 맞는 비밀번호 200·쿠키, 틀린 비밀번호 401, 6번째 시도 429
      근거: FR-003 · R14
- [x] T031 역할 권한표(role_permission) + requirePerm 을 모든 라우트에 적용, 사용자 관리 API(operator)
      파일: apps/api/src/auth/rbac.ts · apps/api/src/modules/users.ts
      완료: 시험 — 역할 6 × 보호 라우트 전수: 권한 없으면 401/403, 있으면 2xx·4xx(업무 오류). operator 아닌 역할의 역할 변경 403(SC-008)
      근거: FR-003·004 · SC-008

## 4. 화면 (React + Vite 9507)

- [x] T040 프런트 골격: vite.config(host:true·allowedHosts p7.axcamp.com·/api 프록시, server·preview 동일), 상대경로 api 클라이언트, style-guide 토큰, 공통 C1 진행 레일·C2 차단 블록·우측 상단 로그인 바
      파일: apps/web/vite.config.ts · src/api.ts · src/theme.css · src/components/{Rail,GateBlock,LoginBar,EgoMark,MasterDetail}.tsx · src/App.tsx
      완료: 정적 시험 — src 안에 절대 URL·포트 0건. 빌드 성공
      근거: 배포 조건 · FR-005·006·122·123·130·134 · R2·R11 · Intent-Tasks(마스터-디테일: 리사이즈 패널·선택 강조·화살표 이동·모바일 쌓기)
- [x] T041 S1 장면 실습 + S1-X 위기 정지 (UC_01·UC_02·UC_03·UC_04)
      파일: apps/web/src/pages/Play.tsx · components/{CrisisOverlay,JudgmentCard,EgoInput,Coach}.tsx
      완료: e2e — 고지 확인 전 시작 비활성, 숫자 키 선택, 정지 화면 닫기 없음·버튼 비활성(T-11·T-16)
      근거: FR-010~025 · FR-040~054 · FR-120·121·125·127~129
- [x] T042 S2 회차 돌아보기 (UC_05)
      파일: apps/web/src/pages/Review.tsx
      완료: e2e — 느낌 확인 → 해설 → 추이(같은 판정 버전) → 동의 → 잠금/삭제 후 다음 회차 활성
      근거: FR-030~039 · FR-126
- [x] T043 [P] S0 설치·갱신 (UC_09)
      파일: apps/web/src/pages/Install.tsx
      완료: e2e — 진단 결과·G0 블록·연락처 저장 표시
      근거: FR-090~095
- [x] T044 [P] S3 판정 재검증 (UC_06)
      파일: apps/web/src/pages/Validate.tsx
      완료: e2e — 일치율 표, 승인 버튼 비활성 + G4 사유
      근거: FR-060~065
- [x] T045 [P] S4 익명 반출 (UC_07)
      파일: apps/web/src/pages/Export.tsx
      완료: e2e — 가명 키 마스킹, 제외 건수, 동의 요청 버튼 0개
      근거: FR-070~075
- [x] T046 [P] S5-W 장면 제출 · S5-R 감수 (UC_08)
      파일: apps/web/src/pages/SceneWrite.tsx · SceneReview.tsx
      완료: e2e — 형식 오류 시 감수 요청 비활성, 점검 4항
      근거: FR-080~086
- [x] T047 [P] S6 집단 통계 (UC_10)
      파일: apps/web/src/pages/Stats.tsx
      완료: e2e — 작은 집단 `차단` 셀, 개인 수치 없음
      근거: FR-100~104 · FR-132·133
- [x] T048 [P] 사용자·권한 관리(operator)
      파일: apps/web/src/pages/Users.tsx
      완료: e2e — 역할 변경 반영, 권한표 표시
      근거: FR-003

## 5. 대시보드

- [x] T050 메인 대시보드: 서비스 소개, 지표 8종, 기능 지도(UC 10건·화면 9개), 역할별 진입 카드, 최근 활동(개인 없음)
      파일: apps/web/src/pages/Dashboard.tsx
      완료: e2e — 로그인 없이 8지표·기능 카드 표시(T-28), 로그인 역할에 따라 카드 활성 바뀜
      근거: FR-001·002 · 구현 요청(메인 대시보드)

## 6. 운영

- [x] T060 check_project.sh start|stop|restart|status(+ logs), pm2 앱 2개, 헬스 확인(9527·9507·도메인)
      파일: /Users/pioneer7/Project2612/check_project.sh · ecosystem.config.cjs
      완료: stop → 두 포트 닫힘, start → health 200, status 표 출력, restart 후 다시 200
      근거: 구현 요청 · plan 배포 구성

## 7. 통합 점검

- [x] T070 전체 시험 + 정적 검사(저장소 경계: mysql2 import 는 storage 안에서만, 절대 URL 0, 비밀값 하드코딩 0, 추적 .env 0)
      파일: apps/api/tests/static.test.ts
      완료: `npm test` 전부 통과
      근거: Constitution ①③⑤ · SC-001·014
- [x] T071 배포 확인: https://p7.axcamp.com/ · /api/health · 로그인 → 화면별 열림, 헤드리스 브라우저로 화면마다 DOM 확인
      파일: specs/001-…/tasks.md(결과 기록)
      완료: 도메인에서 화면 9개 + 사용자 관리가 열리고 데이터가 보인다
      근거: 구현 요청 · quickstart §3·§5

## 실행 기록 (2026-12-21)

- `cd apps/api && npx vitest run` → **29 passed / 29** (schema 5 · auth 6 · play 7 · admin 7 · static 4). 시험 DB = 로컬 MariaDB 13.1 `ABC43pioneer7_test`, 모델 = 가짜 어댑터.
- 팀 DB `ABC43pioneer7`(MariaDB 12.1, 127.0.0.1:3306): 마이그레이션 001~004 적용, 시드 — 회차 39 · 차례 100여 · 학습자 8 · 계정 16(역할 6) · 장면 판본 11(승인 8·감수 대기 1·초안 1·반려 1) · 열린 게이트 G0·G1·G4·G6·G8·G9.
- `./check_project.sh stop → status → start`: 중지 시 9507·9527 닫힘, 도메인 503(camp nginx 준비 중) / 시작 후 pm2 online 2, health ok, 프록시 200, `https://p7.axcamp.com/` 200, `/api/health` 200.
- 도메인 경유 실측: 역할 6종 로그인, 역할×API 표본 18건(허용 200 / 금지 403) 기대대로. 실제 로컬 모델(gemma3:4b)로 자유 입력 판정 1건 기록(약 17초 — 위기 판단·판정·상대역 대사 세 번 호출).
- 브라우저(헤드리스 Chromium, `tests/e2e/`): 역할별 화면 11개 모두 그려지고 콘솔 오류 0. 학습자 흐름(고지 → 힌트·포착·삼각형 → 숫자 키 선택 → 탈출 → 돌아보기 → 잠금) 통과. 화면을 보고 고친 것: 첫 화면 카드 글자색, 2주 막대 축, G0 안내 조건, 코치 문구, 돌아보기 응답 문장.
- 접근성(axe-core, WCAG 2 A·AA, `tests/e2e/axe.mjs`): 화면 11개 × 폭 1360px·390px = 22회 모두 위반 0건(FR-130). 첫 측정에서 나온 대비 부족·분리자 ARIA·스크롤 표 키보드 접근·좁은 화면 상단 바 넘침을 고친 뒤의 결과.
- 남은 한계: pm2 부팅 자동 시작(`pm2 startup`)은 관리자 권한이 필요해 걸지 않았다.
