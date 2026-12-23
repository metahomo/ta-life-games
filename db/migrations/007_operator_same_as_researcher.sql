-- 007 운영 주체 = 연구자 (2026-12-23 연구자 결정: 두 역할은 같은 사람이다 — spec FR-003·004 개정)
-- 운영 주체에 연구자의 권한을 모두 더한다. 운영 주체가 이미 가진 실습 권한(005)은 그대로 둔다.
INSERT IGNORE INTO role_permission (role, perm)
  SELECT 'operator', perm FROM (SELECT perm FROM role_permission WHERE role = 'researcher') r;

-- 관리자 게이트(G0·G1·G4·G6·G7·G8)는 연구자와 운영 주체가 똑같이 풀 수 있다. G2·G5·G9(학습자)와 G3(시스템)은 그대로.
-- 제약을 넓히기만 하므로 이미 있는 행과 앞 판의 코드가 그대로 통한다.
ALTER TABLE gate_event
  DROP CONSTRAINT IF EXISTS chk_gate_releaser,
  ADD CONSTRAINT chk_gate_releaser CHECK (released_by_role IS NULL OR
       (gate_code = 'G0' AND released_by_role IN ('it_admin','researcher','operator'))
    OR (gate_code = 'G1' AND released_by_role IN ('instructor','researcher','operator'))
    OR (gate_code IN ('G2','G5','G9') AND released_by_role = 'learner')
    OR (gate_code = 'G3' AND released_by_role = 'system')
    OR (gate_code = 'G6' AND released_by_role IN ('writer','researcher','operator'))
    OR (gate_code IN ('G4','G7','G8') AND released_by_role IN ('researcher','operator')));
