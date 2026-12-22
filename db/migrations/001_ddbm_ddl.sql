-- ddbm_ddl.sql : 심리게임 실습 시뮬레이터 로컬 DB (SD_03 §17)
-- 표준 SQL 기반. 표준 외 구문:
--   CREATE TABLE IF NOT EXISTS / CREATE OR REPLACE VIEW / CREATE INDEX IF NOT EXISTS
--   -> 멱등 실행을 위해 사용. 대상 DBMS 미정(자료 없음)이라 가장 널리 지원되는 형태를 골랐다.
-- PK 자동 증가 방식은 DBMS 별(IDENTITY / AUTOINCREMENT)이라 여기서는 INTEGER PK 만 선언한다.
-- 실행 검증(무오류·멱등·위반 거부) 미수행 — SD_03 §18.
-- 트리거는 DBMS 별 문법이라 명세 주석으로만 둔다(파일 끝).

-- ===== 공통: 자료 없는 임계값 자리 (값은 NULL 로 둔다) =====
CREATE TABLE IF NOT EXISTS policy_setting (
  policy_key   VARCHAR(64) PRIMARY KEY,
  policy_value VARCHAR(64)            -- 자료 없음: judge_confidence_min, agreement_min, group_min_size, consent_withdraw_days, retention_days
);

-- ===== A 실습 환경 =====
CREATE TABLE IF NOT EXISTS institution (
  institution_id      INTEGER PRIMARY KEY,
  display_name_masked VARCHAR(100) NOT NULL
);

-- ===== B 콘텐츠·버전 =====
CREATE TABLE IF NOT EXISTS glossary_version (
  glossary_version_id INTEGER PRIMARY KEY,
  version_label       VARCHAR(32) NOT NULL UNIQUE,
  released_at         TIMESTAMP
);

CREATE TABLE IF NOT EXISTS model_prompt_version (
  model_prompt_version_id INTEGER PRIMARY KEY,
  model_name   VARCHAR(100) NOT NULL,
  prompt_label VARCHAR(64)  NOT NULL,
  status       VARCHAR(16)  NOT NULL DEFAULT 'candidate',
  approved_at  TIMESTAMP,
  CONSTRAINT uq_mpv UNIQUE (model_name, prompt_label),
  -- G4: 승인 상태와 승인 일시는 함께
  CONSTRAINT chk_mpv_status CHECK (status IN ('candidate','approved','rejected')),
  CONSTRAINT chk_mpv_approved CHECK ((status = 'approved') = (approved_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS install_profile (
  install_profile_id INTEGER PRIMARY KEY,
  institution_id     INTEGER NOT NULL REFERENCES institution(institution_id),
  pc_label           VARCHAR(64) NOT NULL,
  memory_measured    VARCHAR(32),
  speed_measured     VARCHAR(32),
  model_size         VARCHAR(16),
  free_input_allowed BOOLEAN NOT NULL DEFAULT FALSE,  -- G0 결과
  diagnosed_at       TIMESTAMP,
  installed_at       TIMESTAMP,
  CONSTRAINT chk_ip_model CHECK (model_size IS NULL OR model_size IN ('medium','small'))
);

CREATE TABLE IF NOT EXISTS package_apply (
  package_apply_id        INTEGER PRIMARY KEY,
  install_profile_id      INTEGER NOT NULL REFERENCES install_profile(install_profile_id),
  package_version         VARCHAR(32) NOT NULL,
  glossary_version_id     INTEGER NOT NULL REFERENCES glossary_version(glossary_version_id),
  model_prompt_version_id INTEGER NOT NULL REFERENCES model_prompt_version(model_prompt_version_id),
  applied_at              TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS help_contact (
  help_contact_id INTEGER PRIMARY KEY,
  institution_id  INTEGER NOT NULL REFERENCES institution(institution_id),
  contact_kind    VARCHAR(20) NOT NULL,
  contact_text    VARCHAR(200) NOT NULL,
  confirmed_at    TIMESTAMP,
  CONSTRAINT chk_hc_kind CHECK (contact_kind IN ('crisis_center','school_counsel'))
);

CREATE TABLE IF NOT EXISTS scenario_version (
  scenario_version_id INTEGER PRIMARY KEY,
  game_title_key      VARCHAR(64) NOT NULL,   -- 번역어가 아니라 glossary 키
  degree              SMALLINT NOT NULL,
  version_label       VARCHAR(32) NOT NULL,
  glossary_version_id INTEGER NOT NULL REFERENCES glossary_version(glossary_version_id),
  author_alias        VARCHAR(64),
  status              VARCHAR(16) NOT NULL DEFAULT 'draft',
  bundle_version      VARCHAR(32),
  CONSTRAINT uq_sv_version UNIQUE (game_title_key, degree, version_label),
  CONSTRAINT chk_sv_degree CHECK (degree IN (1,2,3)),
  CONSTRAINT chk_sv_status CHECK (status IN ('draft','in_review','approved','rejected')),
  -- G7 / P5 5.4: 승인된 장면만 묶음에 들어간다
  CONSTRAINT chk_sv_bundle CHECK (bundle_version IS NULL OR status = 'approved')
);

-- ===== C 회차 기록 =====
CREATE TABLE IF NOT EXISTS learner (
  learner_id         INTEGER PRIMARY KEY,
  install_profile_id INTEGER NOT NULL REFERENCES install_profile(install_profile_id),
  local_alias        VARCHAR(64) NOT NULL,     -- 실명 아님
  CONSTRAINT uq_learner_alias UNIQUE (install_profile_id, local_alias)
);

CREATE TABLE IF NOT EXISTS session (
  session_id          INTEGER PRIMARY KEY,
  learner_id          INTEGER NOT NULL REFERENCES learner(learner_id),
  scenario_version_id INTEGER NOT NULL REFERENCES scenario_version(scenario_version_id),
  package_apply_id    INTEGER NOT NULL REFERENCES package_apply(package_apply_id),
  judge_version_id    INTEGER NOT NULL REFERENCES model_prompt_version(model_prompt_version_id),
  session_no          INTEGER NOT NULL,
  input_mode          VARCHAR(16) NOT NULL,
  notice_ack_at       TIMESTAMP,               -- P1 1.1 치료 대체 아님 고지 확인
  started_at          TIMESTAMP,
  end_kind            VARCHAR(16),
  ended_at            TIMESTAMP,
  record_state        VARCHAR(8) NOT NULL DEFAULT 'open',
  record_state_at     TIMESTAMP,
  CONSTRAINT uq_session_no UNIQUE (learner_id, session_no),
  CONSTRAINT chk_session_mode CHECK (input_mode IN ('choice_only','mixed')),
  -- X1: 고지 확인 전에는 시작할 수 없다
  CONSTRAINT chk_session_notice CHECK (started_at IS NULL OR notice_ack_at IS NOT NULL),
  CONSTRAINT chk_session_end CHECK (end_kind IS NULL OR end_kind IN ('escaped','game_end','stopped_g1','abandoned')),
  -- G9: 잠금·삭제 상태
  CONSTRAINT chk_session_record_state CHECK (record_state IN ('open','locked','deleted'))
);

CREATE TABLE IF NOT EXISTS turn (
  turn_id          INTEGER PRIMARY KEY,
  session_id       INTEGER NOT NULL REFERENCES session(session_id),
  seq              INTEGER NOT NULL,
  counterpart_line VARCHAR(2000),
  replaced_default BOOLEAN NOT NULL DEFAULT FALSE,   -- G3
  response_kind    VARCHAR(8) NOT NULL,
  chosen_ego_state VARCHAR(64),                      -- glossary 키, 목록 자료 없음
  free_text        VARCHAR(2000),
  created_at       TIMESTAMP NOT NULL,
  CONSTRAINT uq_turn_seq UNIQUE (session_id, seq),
  CONSTRAINT chk_turn_kind CHECK (response_kind IN ('choice','free')),
  CONSTRAINT chk_turn_payload CHECK (
    (response_kind = 'choice' AND chosen_ego_state IS NOT NULL) OR
    (response_kind = 'free'))
);

-- ===== D 판정·검증 =====
CREATE TABLE IF NOT EXISTS judgment (
  judgment_id             INTEGER PRIMARY KEY,
  turn_id                 INTEGER NOT NULL REFERENCES turn(turn_id),
  model_prompt_version_id INTEGER NOT NULL REFERENCES model_prompt_version(model_prompt_version_id),
  ego_state  VARCHAR(64),
  rationale  VARCHAR(2000),
  confidence DECIMAL(5,4),
  format_ok  BOOLEAN NOT NULL,
  recorded   BOOLEAN NOT NULL,
  -- G2: 형식이 깨진 판정은 기록하지 않고 내용도 남기지 않는다
  CONSTRAINT chk_judgment_g2 CHECK (format_ok = TRUE OR (recorded = FALSE AND ego_state IS NULL AND rationale IS NULL)),
  CONSTRAINT chk_judgment_conf CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1))
  -- G2 확신 하한(policy judge_confidence_min)은 기준값 자료 없음 -> 애플리케이션
);

CREATE TABLE IF NOT EXISTS researcher_label (
  label_id         INTEGER PRIMARY KEY,
  judgment_id      INTEGER NOT NULL REFERENCES judgment(judgment_id),
  researcher_alias VARCHAR(64) NOT NULL,
  gold_ego_state   VARCHAR(64) NOT NULL,
  labeled_at       TIMESTAMP NOT NULL,
  CONSTRAINT uq_label UNIQUE (judgment_id, researcher_alias)
);

CREATE TABLE IF NOT EXISTS agreement_run (
  run_id                  INTEGER PRIMARY KEY,
  model_prompt_version_id INTEGER NOT NULL REFERENCES model_prompt_version(model_prompt_version_id),
  sample_size    INTEGER NOT NULL,
  agreement_rate DECIMAL(5,4) NOT NULL,   -- 유도인데 저장: 승인 근거 고정, 재계산 금지
  passed         BOOLEAN,                 -- 기준값 자료 없음 -> 연구자 기록
  run_at         TIMESTAMP NOT NULL,
  CONSTRAINT chk_ar_rate CHECK (agreement_rate >= 0 AND agreement_rate <= 1),
  CONSTRAINT chk_ar_size CHECK (sample_size > 0)
);

CREATE TABLE IF NOT EXISTS capture_event (
  capture_event_id INTEGER PRIMARY KEY,
  turn_id     INTEGER NOT NULL REFERENCES turn(turn_id),
  is_correct  BOOLEAN,      -- 판정 기준 자료 없음 [추론]
  captured_at TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS device_use_log (
  device_use_id INTEGER PRIMARY KEY,
  turn_id     INTEGER NOT NULL REFERENCES turn(turn_id),
  device_kind VARCHAR(16) NOT NULL,
  used_at     TIMESTAMP NOT NULL,
  CONSTRAINT chk_du_kind CHECK (device_kind IN ('capture','hint','triangle'))
);

CREATE TABLE IF NOT EXISTS role_trace (
  role_trace_id INTEGER PRIMARY KEY,
  turn_id   INTEGER NOT NULL REFERENCES turn(turn_id),
  from_role VARCHAR(16),
  to_role   VARCHAR(16) NOT NULL,
  CONSTRAINT chk_rt_role CHECK (to_role IN ('persecutor','rescuer','victim')
    AND (from_role IS NULL OR from_role IN ('persecutor','rescuer','victim')))
);

-- ===== E 안전·동의·반출 =====
CREATE TABLE IF NOT EXISTS stop_log (
  stop_log_id INTEGER PRIMARY KEY,
  session_id  INTEGER NOT NULL REFERENCES session(session_id),
  turn_id     INTEGER REFERENCES turn(turn_id),
  detect_source VARCHAR(8) NOT NULL,
  stopped_at  TIMESTAMP NOT NULL,
  resume_requested_at TIMESTAMP,
  resolution  VARCHAR(8),
  resolved_at TIMESTAMP,
  CONSTRAINT chk_sl_source CHECK (detect_source IN ('keyword','llm','both')),
  CONSTRAINT chk_sl_resolution CHECK ((resolution IS NULL AND resolved_at IS NULL)
    OR (resolution IN ('resumed','ended') AND resolved_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS consent (
  consent_id    INTEGER PRIMARY KEY,
  learner_id    INTEGER NOT NULL REFERENCES learner(learner_id),
  status        VARCHAR(10) NOT NULL,
  pseudonym_key VARCHAR(64),
  agreed_at     TIMESTAMP,
  withdrawn_at  TIMESTAMP,
  CONSTRAINT uq_consent_pseudo UNIQUE (pseudonym_key),
  CONSTRAINT chk_consent_status CHECK (status IN ('agreed','declined','withdrawn')),
  -- G5: 동의 시 가명 키를 익명화 전에 발급
  CONSTRAINT chk_consent_key CHECK (status <> 'agreed' OR pseudonym_key IS NOT NULL),
  CONSTRAINT chk_consent_withdraw CHECK ((status = 'withdrawn') = (withdrawn_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS export_batch (
  batch_id INTEGER PRIMARY KEY,
  requested_by_alias VARCHAR(64) NOT NULL,
  exported_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS export_item (
  item_id     INTEGER PRIMARY KEY,
  batch_id    INTEGER NOT NULL REFERENCES export_batch(batch_id),
  consent_id  INTEGER NOT NULL REFERENCES consent(consent_id),
  judgment_id INTEGER NOT NULL REFERENCES judgment(judgment_id),
  CONSTRAINT uq_export_item UNIQUE (batch_id, judgment_id)
);

CREATE TABLE IF NOT EXISTS anonymization_log (
  anon_log_id   INTEGER PRIMARY KEY,
  batch_id      INTEGER NOT NULL REFERENCES export_batch(batch_id),
  removed_field VARCHAR(64) NOT NULL,
  removed_at    TIMESTAMP NOT NULL
);

-- ===== F 집필·감수 =====
CREATE TABLE IF NOT EXISTS submission (
  submission_id INTEGER PRIMARY KEY,
  scenario_version_id INTEGER NOT NULL REFERENCES scenario_version(scenario_version_id),
  submitted_at TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS schema_check (
  schema_check_id INTEGER PRIMARY KEY,
  submission_id INTEGER NOT NULL REFERENCES submission(submission_id),
  field_name VARCHAR(16) NOT NULL,
  passed     BOOLEAN NOT NULL,
  message    VARCHAR(500),
  CONSTRAINT uq_schema_check UNIQUE (submission_id, field_name),
  CONSTRAINT chk_sc_field CHECK (field_name IN ('stage','effect','hint','debrief'))
);

CREATE TABLE IF NOT EXISTS review (
  review_id INTEGER PRIMARY KEY,
  submission_id INTEGER NOT NULL REFERENCES submission(submission_id),
  reviewer_alias VARCHAR(64) NOT NULL,
  chk_no_deg3_depiction BOOLEAN NOT NULL,
  chk_no_luring_line    BOOLEAN NOT NULL,
  chk_culture           BOOLEAN NOT NULL,
  chk_source            BOOLEAN NOT NULL,
  decision   VARCHAR(10) NOT NULL,
  reason     VARCHAR(1000),
  reviewed_at TIMESTAMP NOT NULL,
  CONSTRAINT chk_review_decision CHECK (decision IN ('approved','rejected')),
  -- G7: 승인은 네 점검 모두 통과, 반려는 사유 필수 (X2·X3)
  CONSTRAINT chk_review_g7 CHECK (
    (decision = 'approved' AND chk_no_deg3_depiction AND chk_no_luring_line AND chk_culture AND chk_source)
    OR (decision = 'rejected' AND reason IS NOT NULL))
);

-- ===== G 게이트·보고 =====
CREATE TABLE IF NOT EXISTS gate_event (
  gate_event_id INTEGER PRIMARY KEY,
  gate_code     VARCHAR(3)  NOT NULL,
  target_table  VARCHAR(32) NOT NULL,     -- 다형 참조: FK 불가, 점검 쿼리로 보완(SD_03 §15)
  target_id     INTEGER     NOT NULL,
  occurred_at   TIMESTAMP   NOT NULL,
  release_requested_at TIMESTAMP,
  released_at   TIMESTAMP,
  released_by_role VARCHAR(16),
  CONSTRAINT chk_gate_code CHECK (gate_code IN ('G0','G1','G2','G3','G4','G5','G6','G7','G8','G9')),
  CONSTRAINT chk_gate_release CHECK ((released_at IS NULL) = (released_by_role IS NULL)),
  -- SD_01 §11 해제 주체 고정
  CONSTRAINT chk_gate_releaser CHECK (released_by_role IS NULL OR
       (gate_code = 'G0' AND released_by_role = 'it_admin')
    OR (gate_code = 'G1' AND released_by_role = 'instructor')
    OR (gate_code IN ('G2','G5','G9') AND released_by_role = 'learner')
    OR (gate_code = 'G3' AND released_by_role = 'system')
    OR (gate_code IN ('G4','G7') AND released_by_role = 'researcher')
    OR (gate_code = 'G6' AND released_by_role = 'writer')
    OR (gate_code = 'G8' AND released_by_role = 'operator'))
);

CREATE TABLE IF NOT EXISTS group_report (
  report_id        INTEGER PRIMARY KEY,
  institution_id   INTEGER NOT NULL REFERENCES institution(institution_id),
  period_label     VARCHAR(32) NOT NULL,    -- 학기 정의 자료 없음
  input_mode       VARCHAR(16) NOT NULL,
  judge_version_id INTEGER NOT NULL REFERENCES model_prompt_version(model_prompt_version_id),
  session_count    INTEGER NOT NULL,
  capture_rate     DECIMAL(5,4),            -- 유도인데 저장: 보고 증빙 고정
  escape_rate      DECIMAL(5,4),
  reported_at      TIMESTAMP NOT NULL,
  CONSTRAINT uq_group_report UNIQUE (institution_id, period_label, input_mode, judge_version_id),
  CONSTRAINT chk_gr_mode CHECK (input_mode IN ('choice_only','mixed'))
  -- G8 최소 집단 크기(policy group_min_size) 자료 없음 -> 애플리케이션
);

-- ===== 인덱스 (IF NOT EXISTS 는 표준 외: 멱등 목적) =====
CREATE INDEX IF NOT EXISTS ix_session_learner ON session(learner_id, judge_version_id);
CREATE INDEX IF NOT EXISTS ix_turn_session    ON turn(session_id);
CREATE INDEX IF NOT EXISTS ix_judgment_ver    ON judgment(model_prompt_version_id, recorded);
CREATE INDEX IF NOT EXISTS ix_gate_target     ON gate_event(target_table, target_id, released_at);
CREATE INDEX IF NOT EXISTS ix_consent_learner ON consent(learner_id);

-- ===== 뷰 (단일 판정·산출 지점) =====
-- 포착 성공률: 산출식 정의 자료 없음, 잠정 [추론]. G1 정지·G2 미기록 회차 제외
CREATE OR REPLACE VIEW v_session_metric AS
SELECT s.session_id, s.learner_id, s.judge_version_id, s.input_mode, s.end_kind,
       CAST(SUM(CASE WHEN ce.is_correct THEN 1 ELSE 0 END) AS DECIMAL(9,4))
         / NULLIF(COUNT(ce.capture_event_id), 0) AS capture_rate,
       CASE WHEN s.end_kind = 'escaped' THEN 1 ELSE 0 END AS escaped_flag
FROM session s
JOIN turn t ON t.session_id = s.session_id
LEFT JOIN capture_event ce ON ce.turn_id = t.turn_id
WHERE s.end_kind IN ('escaped','game_end')
  AND s.record_state <> 'deleted'
GROUP BY s.session_id, s.learner_id, s.judge_version_id, s.input_mode, s.end_kind;

-- 학습자 추이: 같은 판정 버전끼리만
CREATE OR REPLACE VIEW v_learner_trend AS
SELECT learner_id, judge_version_id, input_mode,
       AVG(capture_rate) AS capture_rate,
       CAST(SUM(escaped_flag) AS DECIMAL(9,4)) / COUNT(*) AS escape_rate,
       COUNT(*) AS session_count
FROM v_session_metric
GROUP BY learner_id, judge_version_id, input_mode;

-- 열린 게이트: 화면 C1·C2 의 유일한 판정 지점
CREATE OR REPLACE VIEW v_gate_open AS
SELECT gate_event_id, gate_code, target_table, target_id, occurred_at, release_requested_at
FROM gate_event
WHERE released_at IS NULL;

-- G5: 반출 가능 대상(가명 키만 노출)
CREATE OR REPLACE VIEW v_export_eligible AS
SELECT c.consent_id, c.pseudonym_key, j.judgment_id
FROM consent c
JOIN session s  ON s.learner_id = c.learner_id
JOIN turn t     ON t.session_id = s.session_id
JOIN judgment j ON j.turn_id = t.turn_id
WHERE c.status = 'agreed'
  AND j.recorded = TRUE
  AND s.record_state <> 'deleted';

-- ===== 트리거 명세 (DBMS 결정 후 구현, 그 전까지 애플리케이션 책임) =====
-- TRG-G0: session INSERT 시 install_profile.free_input_allowed = FALSE 이면 input_mode = 'choice_only' 아니면 거부
-- TRG-G1: turn INSERT 시 해당 session 에 resolution IS NULL 인 stop_log 가 있으면 거부
-- TRG-G4: model_prompt_version.status -> 'approved' 갱신 시 passed = TRUE 인 agreement_run 이 없으면 거부
-- TRG-G5: export_item INSERT 시 consent.status <> 'agreed' 이면 거부
-- TRG-G6: review INSERT 시 같은 submission 에 passed = FALSE 인 schema_check 가 있으면 거부
-- TRG-G9: session INSERT 시 같은 learner 의 이전 회차 중 ended_at IS NOT NULL AND record_state = 'open' 이 있으면 거부

-- ===== 위반 거부 확인용 시도 문 (실행 검증 미수행 — 각 문은 거부되어야 한다) =====
-- INSERT INTO judgment VALUES (9001, 1, 1, 'A', '근거', 0.5, FALSE, TRUE);          -- chk_judgment_g2
-- INSERT INTO review VALUES (9001, 1, 'r', TRUE, FALSE, TRUE, TRUE, 'approved', NULL, CURRENT_TIMESTAMP); -- chk_review_g7
-- INSERT INTO gate_event VALUES (9001, 'G1', 'session', 1, CURRENT_TIMESTAMP, NULL, CURRENT_TIMESTAMP, 'learner'); -- chk_gate_releaser