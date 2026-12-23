-- 006 연구자를 최상위 역할로 (2026-12-23 연구자 결정 — spec FR-003·004 개정)
-- 관리 권한을 모두 더한다. 학습자 본인의 결정(play · review.self · consent.self)은 주지 않는다 — 동의와 기록 정리는 대신할 수 없다.
-- 다른 역할의 권한은 그대로 둔다. 다시 실행해도 같은 상태로 수렴한다.
INSERT IGNORE INTO role_permission (role, perm) VALUES
 ('researcher','users.manage'),('researcher','policy.manage'),('researcher','audit.view'),
 ('researcher','stats.view'),('researcher','stats.opinion'),('researcher','report.create'),('researcher','gate.regroup'),
 ('researcher','crisis.resume'),('researcher','install.manage'),('researcher','install.view'),('researcher','scene.submit');

-- 게이트 해제 주체: G0·G1·G6·G8 은 원래 주체 또는 연구자. G2·G5·G9(학습자)와 G3(시스템)은 그대로.
-- 제약을 넓히기만 하므로 이미 있는 행과 바로 앞 판(v18)의 코드가 그대로 통한다.
ALTER TABLE gate_event
  DROP CONSTRAINT IF EXISTS chk_gate_releaser,
  ADD CONSTRAINT chk_gate_releaser CHECK (released_by_role IS NULL OR
       (gate_code = 'G0' AND released_by_role IN ('it_admin','researcher'))
    OR (gate_code = 'G1' AND released_by_role IN ('instructor','researcher'))
    OR (gate_code IN ('G2','G5','G9') AND released_by_role = 'learner')
    OR (gate_code = 'G3' AND released_by_role = 'system')
    OR (gate_code IN ('G4','G7') AND released_by_role = 'researcher')
    OR (gate_code = 'G6' AND released_by_role IN ('writer','researcher'))
    OR (gate_code = 'G8' AND released_by_role IN ('operator','researcher')));
