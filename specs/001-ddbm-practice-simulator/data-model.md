# Data Model — 001-ddbm-practice-simulator

**원본**: `design/SD_03_데이터베이스설계서_DDBM캔버스.md` · `design/ddbm_ddl.sql`(27 테이블·4 뷰·5 인덱스). 이 문서는 DDL 을 바꾸지 않는다. DDL 의 제약을 spec FR 에 연결하고, DBMS 를 PostgreSQL 로 정하면서 생기는 추가분(마이그레이션 002~004)을 적는다. 004 는 SD_03 개정(plan §1-2)이 끝난 뒤에 만든다.

## 1. 마이그레이션

| 번호 | 파일 | 내용 | 근거 |
|---|---|---|---|
| 001 | `001_ddbm_ddl.sql` | `design/ddbm_ddl.sql` 바이트 그대로 | 배포 조건 "SD_03 의 DDL 을 따른다" |
| 002 | `002_identity.sql` | (MariaDB) 26 테이블 정수 PK 에 `MODIFY ... AUTO_INCREMENT`(외래 키 검사를 잠시 끄고 적용). `policy_setting`(문자열 PK)은 제외 | DDL 머리 주석 "PK 자동 증가 방식은 DBMS 별" · research R13 |
| 003 | `003_triggers.sql` | (MariaDB) TRG-G0·G1·G4·G5·G6·G9 를 `CREATE OR REPLACE TRIGGER` 로 정의, `SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='GATE_G#'` | DDL 끝 트리거 명세 · SD_03 §13 · research R13 |
| 004 | `004_spec_columns.sql` | 아래 §3 의 추가 컬럼(`ADD COLUMN IF NOT EXISTS`, 모두 NULL 허용 또는 기본값 있음) + `admin_role_pin` | spec FR-003·013·017·024·033·041·044 · IMPL R-05~R-07 |

초기 정책 키(값 NULL): `judge_confidence_min` · `agreement_min` · `sample_size_min` · `group_min_size` · `withdraw_deadline_days` · `retention_days` · `spec_memory_min_mb` · `spec_speed_min` · `llm_timeout_ms`. 시드로 넣는다.

## 2. 엔티티와 제약 ↔ FR

| 영역 | 테이블 | 핵심 제약(DDL) | FR | 소유 모듈(SD_04) |
|---|---|---|---|---|
| A 실습 환경 | `institution` | 기관명은 `display_name_masked` 만 | FR-111 | M01 |
| | `install_profile` | `chk_ip_model`(medium/small) · `free_input_allowed` | FR-090·091·016 | M01 |
| | `package_apply` | 누적만 함(UPDATE 금지는 저장소 함수에서 강제) | FR-092·093·011 | M01 |
| | `help_contact` | `chk_hc_kind`(crisis_center/school_counsel) · `confirmed_at` | FR-094·024 | M01 |
| | `policy_setting` | 값 NULL 로 시작 | FR-113 | M02 |
| B 콘텐츠·버전 | `glossary_version` | 판본 라벨 | FR-008 | M02 |
| | `scenario_version` | `chk_sv_degree`(1~3) · `chk_sv_status` · `chk_sv_bundle`(승인만 묶음) · `uq_sv_version` | FR-084·085·086 | M10 |
| | `model_prompt_version` | `chk_mpv_status` · `chk_mpv_approved` + TRG-G4 | FR-060·063·064 | M06 |
| C 회차 기록 | `learner` | 별칭만, 실명·연락처 컬럼 없음 | FR-111 | M03 |
| | `session` | `chk_session_notice` · `chk_session_mode` · `chk_session_end` · `chk_session_record_state` · `uq_session_no` + TRG-G0 · TRG-G9 | FR-010·011·015·016·017·035·037 | M03 |
| | `turn` | `uq_turn_seq` · `chk_turn_kind` · `chk_turn_payload` · `replaced_default` + TRG-G1 | FR-012·013·014·022 | M03 |
| | `capture_event` · `device_use_log` · `role_trace` | `chk_du_kind` · `chk_rt_role` | FR-050·052·053·054 | M03 |
| D 판정·검증 | `judgment` | `chk_judgment_g2` · `chk_judgment_conf` | FR-042·044 | M05 |
| | `researcher_label` | 표본 정답 | FR-061 | M06 |
| | `agreement_run` | `chk_ar_rate` · `chk_ar_size` · 승인 뒤 UPDATE 금지 | FR-062·064·065 | M06 |
| E 안전·동의·반출 | `stop_log` | `chk_sl_source` · `chk_sl_resolution` | FR-024·022 | M04 |
| | `consent` | `chk_consent_status` · `chk_consent_key` · `chk_consent_withdraw` · `uq_consent_pseudo` | FR-034·071·073 | M13 |
| | `export_batch` · `export_item` · `anonymization_log` | TRG-G5 | FR-070·072·075 | M08 |
| F 집필·감수 | `submission` · `schema_check` | `chk_sc_field` + TRG-G6 | FR-080·081 | M09 |
| | `review` | `chk_review_decision` · `chk_review_g7` | FR-083·084 | M10 |
| G 게이트·보고 | `gate_event` | `chk_gate_code` · `chk_gate_release` · `chk_gate_releaser` | FR-004·007·114 | M12 |
| | `group_report` | `uq_group_report` · `chk_gr_mode`, G8 통과 행만 | FR-100~104 | M11 |

뷰: `v_session_metric`(FR-025·032 — G1 정지·삭제 회차 제외) · `v_learner_trend`(FR-032) · `v_gate_open`(FR-007) · `v_export_eligible`(FR-070). 포착 성공률은 `v_session_metric` 한 곳에서만 계산한다(SD_03 §2-3).

## 3. 004 추가분 (SD_03 개정 대기)

| 테이블 | 컬럼 | 타입 | 뜻 | FR |
|---|---|---|---|---|
| `session` | `hidden_mode` | BOOLEAN NOT NULL DEFAULT FALSE | 숨김 모드 여부 | FR-013 |
| `session` | `stop_point` | VARCHAR(64) | 중단 때 멈춘 장면·분기 키 | FR-017 |
| `session` | `class_mode` | BOOLEAN NOT NULL DEFAULT FALSE | 수업 모드(공동 검토 표시) | FR-045 |
| `turn` | `formula_mark` | VARCHAR(32) | 그 차례의 게임 공식 표지(용어표 키) | FR-014·050·051 |
| `judgment` | `con_flag` · `gimmick_flag` · `crossup_flag` | BOOLEAN | 콘·기믹·크로스업 판정 | FR-041 |
| `judgment` | `self_ego_state` | VARCHAR(64) | 학습자 자기 매김(자기 인식 차이 계산) | FR-033·044 |
| `stop_log` | `rule_version` · `detect_path` · `contact_missing` | VARCHAR(32) · VARCHAR(16) · BOOLEAN DEFAULT FALSE | 규칙 판본·판정 경로·연락처 미비 | FR-024 |
| `app_user` (신규, R14) | `user_id` PK · `username` UNIQUE · `display_name` · `password_hash` · `role` · `learner_id` FK NULL · `active` · `failed_count` · `locked_until` · `created_at` | CHECK role IN (learner,it_admin,instructor,researcher,writer,operator), learner 역할이면 learner_id NOT NULL | 로그인·RBAC | FR-003·004·111 |
| `role_permission` (신규, R14) | (`role`, `perm`) PK | 역할별 허용 권한 키 | RBAC 판정표 | FR-003 |
| `audit_log` (신규) | `audit_id` PK · `user_id` · `action` · `target` · `at` | 관리자 동작(승인·반출·역할 변경·게이트 해제) 기록 | FR-004·072 |

추가 컬럼은 DDL 의 CHECK 를 하나도 바꾸지 않는다. `chk_judgment_g2` 의 정신(깨진 판정은 내용을 남기지 않음)을 새 컬럼에도 넓히기 위해 004 에 `chk_judgment_g2_ext CHECK (format_ok OR (con_flag IS NULL AND gimmick_flag IS NULL AND crossup_flag IS NULL))` 를 더한다.

## 4. 상태 전이

| 대상 | 전이 | 강제 |
|---|---|---|
| session.record_state | `open → locked` · `open → deleted`(본문 컬럼 NULL 로 비움) | CHECK + 저장소 함수. deleted 는 되돌릴 수 없다 |
| session.end_kind | NULL → escaped·game_end·stopped_g1·abandoned (한 번만) | 저장소 함수(UPDATE ... WHERE end_kind IS NULL) |
| scenario_version.status | draft → in_review → approved·rejected | M09·M10 |
| model_prompt_version.status | candidate → approved·rejected | TRG-G4 |
| consent.status | agreed ↔ declined, agreed → withdrawn (끝) | CHECK + M13 |
| gate_event | 발생 → (해제 요청) → 해제(역할 고정) | `chk_gate_release` · `chk_gate_releaser` |

## 5. 저장소 함수 규약

- `pg` 는 `apps/api/src/storage/` 안에서만 import 한다. 함수는 `packages/shared` 의 타입(평범한 객체)을 돌려준다.
- 한 API 요청 안의 여러 쓰기(예: 차례 추가 + 위기 정지 기록 + gate_event)는 한 트랜잭션으로 묶는다.
- 트리거 오류(`GATE_G#`)와 CHECK 위반(`23514`)은 저장소 층에서 `GateError(code)` 로 바꿔, API 가 contracts/api 의 오류 형식으로 돌려준다.
