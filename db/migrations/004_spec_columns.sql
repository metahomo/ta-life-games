-- 004_spec_columns.sql : spec 이 요구하나 SD_03 DDL 에 없던 항목 (IMPL R-05~R-07) + 로그인·RBAC (research R14)
-- DDL 의 CHECK 는 하나도 바꾸지 않는다. 모두 ADD COLUMN IF NOT EXISTS / CREATE TABLE IF NOT EXISTS 로 멱등.

ALTER TABLE session  ADD COLUMN IF NOT EXISTS hidden_mode BOOLEAN NOT NULL DEFAULT FALSE;   -- FR-013
ALTER TABLE session  ADD COLUMN IF NOT EXISTS class_mode  BOOLEAN NOT NULL DEFAULT FALSE;   -- FR-045
ALTER TABLE session  ADD COLUMN IF NOT EXISTS stop_point  VARCHAR(64);                      -- FR-017
ALTER TABLE session  ADD COLUMN IF NOT EXISTS current_stage VARCHAR(64);                    -- 엔진 진행 위치
ALTER TABLE turn     ADD COLUMN IF NOT EXISTS formula_mark VARCHAR(32);                     -- FR-014·050
ALTER TABLE turn     ADD COLUMN IF NOT EXISTS stage_key    VARCHAR(64);
ALTER TABLE turn     ADD COLUMN IF NOT EXISTS responded    BOOLEAN NOT NULL DEFAULT FALSE;      -- 차례 = 상대역 대사 + 학습자 응답 한 쌍
ALTER TABLE turn     ADD COLUMN IF NOT EXISTS to_role      VARCHAR(16);
ALTER TABLE judgment ADD COLUMN IF NOT EXISTS con_flag      BOOLEAN;                        -- FR-041
ALTER TABLE judgment ADD COLUMN IF NOT EXISTS gimmick_flag  BOOLEAN;
ALTER TABLE judgment ADD COLUMN IF NOT EXISTS crossup_flag  BOOLEAN;
ALTER TABLE judgment ADD COLUMN IF NOT EXISTS self_ego_state VARCHAR(64);                   -- FR-033·044
ALTER TABLE stop_log ADD COLUMN IF NOT EXISTS rule_version   VARCHAR(32);                   -- FR-024
ALTER TABLE stop_log ADD COLUMN IF NOT EXISTS detect_path    VARCHAR(16);
ALTER TABLE stop_log ADD COLUMN IF NOT EXISTS contact_missing BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE install_profile ADD COLUMN IF NOT EXISTS response_ms INTEGER;                    -- FR-095
ALTER TABLE submission ADD COLUMN IF NOT EXISTS submitted_by INTEGER;                       -- 작가(app_user)
ALTER TABLE submission ADD COLUMN IF NOT EXISTS file_name   VARCHAR(200);
ALTER TABLE submission ADD COLUMN IF NOT EXISTS checklist   VARCHAR(1000);                  -- FR-082
ALTER TABLE submission ADD COLUMN IF NOT EXISTS source_note VARCHAR(500);
ALTER TABLE submission ADD COLUMN IF NOT EXISTS review_requested_at TIMESTAMP NULL;
ALTER TABLE export_batch ADD COLUMN IF NOT EXISTS range_note VARCHAR(200);                  -- FR-072
ALTER TABLE export_batch ADD COLUMN IF NOT EXISTS item_count INTEGER;

ALTER TABLE judgment DROP CONSTRAINT IF EXISTS chk_judgment_g2_ext;
ALTER TABLE judgment ADD CONSTRAINT chk_judgment_g2_ext
  CHECK (format_ok = TRUE OR (con_flag IS NULL AND gimmick_flag IS NULL AND crossup_flag IS NULL));

CREATE TABLE IF NOT EXISTS app_user (
  user_id       INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(32)  NOT NULL,
  display_name  VARCHAR(64)  NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role          VARCHAR(16)  NOT NULL,
  learner_id    INTEGER NULL REFERENCES learner(learner_id),
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  failed_count  INTEGER NOT NULL DEFAULT 0,
  locked_until  TIMESTAMP NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_app_user UNIQUE (username),
  CONSTRAINT chk_user_role CHECK (role IN ('learner','it_admin','instructor','researcher','writer','operator')),
  CONSTRAINT chk_user_learner CHECK (role <> 'learner' OR learner_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS role_permission (
  role VARCHAR(16) NOT NULL,
  perm VARCHAR(48) NOT NULL,
  PRIMARY KEY (role, perm)
);

CREATE TABLE IF NOT EXISTS audit_log (
  audit_id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id  INTEGER NULL,
  action   VARCHAR(48) NOT NULL,
  target   VARCHAR(100),
  at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS class_opinion (                                                 -- FR-104
  opinion_id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
  institution_id INTEGER NOT NULL REFERENCES institution(institution_id),
  period_label VARCHAR(32) NOT NULL,
  body VARCHAR(1000) NOT NULL,
  written_by INTEGER NULL,
  written_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 역할 권한표 (R14). 다시 실행해도 같은 행으로 수렴
INSERT IGNORE INTO role_permission (role, perm) VALUES
 ('learner','play'),('learner','review.self'),('learner','consent.self'),
 ('instructor','stats.view'),('instructor','stats.opinion'),('instructor','report.create'),('instructor','crisis.resume'),('instructor','gate.request'),
 ('researcher','validate.manage'),('researcher','export.manage'),('researcher','scene.review'),('researcher','gate.request'),
 ('writer','scene.submit'),('writer','gate.request'),
 ('it_admin','install.manage'),('it_admin','gate.request'),
 ('operator','users.manage'),('operator','policy.manage'),('operator','stats.view'),('operator','gate.regroup'),('operator','audit.view'),('operator','install.view');
