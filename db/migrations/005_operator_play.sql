-- 005 운영 주체도 실습한다 (2026-12-22 사용자 결정 — spec FR-003 개정)
-- 실습 기록은 학습자 별칭(learner)에 묶이므로, 별칭이 없는 운영 주체 계정에 실습용 별칭을 하나씩 만들어 잇는다.
-- 다시 실행해도 같은 상태로 수렴한다(INSERT IGNORE · learner_id IS NULL 인 계정만).
INSERT IGNORE INTO role_permission (role, perm) VALUES ('operator','play'),('operator','review.self'),('operator','consent.self');

INSERT INTO learner (install_profile_id, local_alias)
SELECT (SELECT MIN(install_profile_id) FROM install_profile), CONCAT('운영실습-', u.user_id)
  FROM app_user u
 WHERE u.role = 'operator' AND u.learner_id IS NULL AND EXISTS (SELECT 1 FROM install_profile);

UPDATE app_user u JOIN learner l ON l.local_alias = CONCAT('운영실습-', u.user_id)
   SET u.learner_id = l.learner_id
 WHERE u.role = 'operator' AND u.learner_id IS NULL;
