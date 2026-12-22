-- 003_triggers.sql : SD_03 §13 · ddbm_ddl.sql 끝 «트리거 명세» 6종을 MariaDB 로 확정 (research R13)
-- 위반하면 SQLSTATE 45000, MESSAGE_TEXT = 'GATE_G#' — 저장소 층이 GateError 로 바꾼다.

-- TRG-G0: install_profile.free_input_allowed = FALSE 인 설치본의 회차는 choice_only 만
CREATE OR REPLACE TRIGGER trg_g0_session_mode BEFORE INSERT ON session FOR EACH ROW
BEGIN
  IF NEW.input_mode <> 'choice_only' AND EXISTS (
       SELECT 1 FROM learner l JOIN install_profile ip ON ip.install_profile_id = l.install_profile_id
       WHERE l.learner_id = NEW.learner_id AND ip.free_input_allowed = FALSE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'GATE_G0';
  END IF;
END;

-- TRG-G9: 같은 학습자의 끝난 회차 중 정리(open)되지 않은 것이 있으면 새 회차 금지
CREATE OR REPLACE TRIGGER trg_g9_session_new BEFORE INSERT ON session FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM session s WHERE s.learner_id = NEW.learner_id
             AND s.ended_at IS NOT NULL AND s.record_state = 'open') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'GATE_G9';
  END IF;
END;

-- TRG-G1: 해결되지 않은 정지 로그가 있는 회차에 차례 추가 금지
CREATE OR REPLACE TRIGGER trg_g1_turn BEFORE INSERT ON turn FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM stop_log sl WHERE sl.session_id = NEW.session_id AND sl.resolution IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'GATE_G1';
  END IF;
END;

-- TRG-G4: approved 로 바꿀 때 passed = TRUE 인 측정이 있어야 한다
CREATE OR REPLACE TRIGGER trg_g4_mpv_approve BEFORE UPDATE ON model_prompt_version FOR EACH ROW
BEGIN
  IF NEW.status = 'approved' AND OLD.status <> 'approved' AND NOT EXISTS (
       SELECT 1 FROM agreement_run ar WHERE ar.model_prompt_version_id = NEW.model_prompt_version_id AND ar.passed = TRUE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'GATE_G4';
  END IF;
END;

-- TRG-G5: 동의가 유효하지 않은 기록은 반출 항목이 될 수 없다
CREATE OR REPLACE TRIGGER trg_g5_export_item BEFORE INSERT ON export_item FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM consent c WHERE c.consent_id = NEW.consent_id AND c.status = 'agreed') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'GATE_G5';
  END IF;
END;

-- TRG-G6: 형식 검사 실패가 있는 제출은 감수할 수 없다
CREATE OR REPLACE TRIGGER trg_g6_review BEFORE INSERT ON review FOR EACH ROW
BEGIN
  IF EXISTS (SELECT 1 FROM schema_check sc WHERE sc.submission_id = NEW.submission_id AND sc.passed = FALSE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'GATE_G6';
  END IF;
END;
