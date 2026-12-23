// T011·T012·T013 — DDL 원문·멱등·트리거·제약
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, loadConfig } from '../src/config.js';
import { migrate } from '../src/storage/migrate.js';
import { setup } from './helpers.js';

let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { t = await setup(); });
afterAll(async () => { await t.close(); });

const count = async () => (await t.db.one(`SELECT
  (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type='BASE TABLE') tb,
  (SELECT COUNT(*) FROM information_schema.views WHERE table_schema = DATABASE()) vw,
  (SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema = DATABASE()) tg`));

describe('스키마', () => {
  it('001 은 design/ddbm_ddl.sql 원문과 같다(T-01)', () => {
    const a = fs.readFileSync(path.join(ROOT, 'design/ddbm_ddl.sql'));
    const b = fs.readFileSync(path.join(ROOT, 'db/migrations/001_ddbm_ddl.sql'));
    expect(Buffer.compare(a, b)).toBe(0);
  });
  it('마이그레이션 두 번 적용해도 객체 수가 같다(T-02)', async () => {
    const before = await count();
    await migrate(loadConfig());
    expect(await count()).toEqual(before);
    expect(Number(before.vw)).toBe(4);
    expect(Number(before.tg)).toBe(6);
  });
  it('파드 여럿이 동시에 시작해도 마이그레이션은 한 번만 적용된다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
    fs.writeFileSync(path.join(dir, '990_lock_probe.sql'), 'DO SLEEP(0.3); CREATE TABLE zz_lock_probe (id INT PRIMARY KEY);');
    const clean = async () => { await t.db.exec('DROP TABLE IF EXISTS zz_lock_probe'); await t.db.exec("DELETE FROM schema_migrations WHERE version = '990_lock_probe.sql'"); };
    await clean();
    try {
      const applied: string[] = [];
      const cfg = { ...loadConfig(), migrationsDir: dir };
      const r = await Promise.allSettled([1, 2, 3].map(() => migrate(cfg, (s) => applied.push(s))));
      expect(r.map((x) => x.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled']);
      expect(applied).toEqual(['applied 990_lock_probe.sql']);
    } finally { await clean(); fs.rmSync(dir, { recursive: true, force: true }); }
  });
  it('DDL 위반 3문은 거부된다(T-03)', async () => {
    const j = await t.db.one('SELECT turn_id FROM turn LIMIT 1');
    await expect(t.db.exec("INSERT INTO judgment (turn_id, model_prompt_version_id, ego_state, rationale, confidence, format_ok, recorded) VALUES (?,1,'A','근거',0.5,FALSE,TRUE)", [j.turn_id])).rejects.toMatchObject({ code: 'CONSTRAINT' });
    const s = await t.db.one('SELECT submission_id FROM submission LIMIT 1');
    await expect(t.db.exec("INSERT INTO review (submission_id, reviewer_alias, chk_no_deg3_depiction, chk_no_luring_line, chk_culture, chk_source, decision, reason, reviewed_at) VALUES (?,'r',TRUE,FALSE,TRUE,TRUE,'approved',NULL,NOW())", [s.submission_id])).rejects.toBeTruthy();
    await expect(t.db.exec("INSERT INTO gate_event (gate_code, target_table, target_id, occurred_at, released_at, released_by_role) VALUES ('G1','session',1,NOW(),NOW(),'learner')")).rejects.toMatchObject({ code: 'CONSTRAINT' });
  });
  it('트리거 6종이 위반을 거부한다(T-04)', async () => {
    // G1: 해결 안 된 정지가 있는 회차에 차례 추가
    const st = await t.db.one('SELECT session_id FROM stop_log WHERE resolution IS NULL LIMIT 1');
    await expect(t.db.exec("INSERT INTO turn (session_id, seq, response_kind, created_at) VALUES (?, 99, 'free', NOW())", [st.session_id])).rejects.toMatchObject({ code: 'GATE_G1' });
    // G4: 통과 측정 없는 후보 승인
    const c = await t.db.one("SELECT model_prompt_version_id id FROM model_prompt_version WHERE status='candidate' LIMIT 1");
    await expect(t.db.exec("UPDATE model_prompt_version SET status='approved', approved_at=NOW() WHERE model_prompt_version_id = ?", [c.id])).rejects.toMatchObject({ code: 'GATE_G4' });
    // G5: 동의 아닌 기록 반출
    const dc = await t.db.one("SELECT consent_id FROM consent WHERE status <> 'agreed' LIMIT 1");
    const b = await t.db.one('SELECT batch_id FROM export_batch LIMIT 1');
    const j = await t.db.one('SELECT judgment_id FROM judgment WHERE recorded LIMIT 1');
    await expect(t.db.exec('INSERT INTO export_item (batch_id, consent_id, judgment_id) VALUES (?,?,?)', [b.batch_id, dc.consent_id, j.judgment_id])).rejects.toMatchObject({ code: 'GATE_G5' });
    // G6: 형식 실패 제출 감수
    const f = await t.db.one('SELECT submission_id FROM schema_check WHERE passed = FALSE LIMIT 1');
    await expect(t.db.exec("INSERT INTO review (submission_id, reviewer_alias, chk_no_deg3_depiction, chk_no_luring_line, chk_culture, chk_source, decision, reason, reviewed_at) VALUES (?,'r',TRUE,TRUE,TRUE,TRUE,'approved',NULL,NOW())", [f.submission_id])).rejects.toMatchObject({ code: 'GATE_G6' });
    // G9: 정리 안 된 회차가 있는 학습자의 새 회차
    const o = await t.db.one("SELECT * FROM session WHERE ended_at IS NOT NULL AND record_state='open' LIMIT 1");
    await expect(t.db.exec("INSERT INTO session (learner_id, scenario_version_id, package_apply_id, judge_version_id, session_no, input_mode) VALUES (?,?,?,?,999,'choice_only')", [o.learner_id, o.scenario_version_id, o.package_apply_id, o.judge_version_id])).rejects.toMatchObject({ code: 'GATE_G9' });
    // G0: 자유 입력 불가 PC 의 mixed 회차
    const l = await t.db.one('SELECT l.learner_id FROM learner l JOIN install_profile ip USING (install_profile_id) WHERE ip.free_input_allowed = FALSE LIMIT 1');
    await expect(t.db.exec("INSERT INTO session (learner_id, scenario_version_id, package_apply_id, judge_version_id, session_no, input_mode) VALUES (?,?,?,?,998,'mixed')", [l.learner_id, o.scenario_version_id, o.package_apply_id, o.judge_version_id])).rejects.toMatchObject({ code: 'GATE_G0' });
  });
  it('시드를 두 번 실행해도 행 수가 같다(멱등) · 화면별 최소 행 수', async () => {
    const n = async () => t.db.one('SELECT (SELECT COUNT(*) FROM session) s, (SELECT COUNT(*) FROM turn) t, (SELECT COUNT(*) FROM app_user) u');
    const a = await n();
    const { runSeed } = await import('../../db/seed/seed.js');
    expect(await runSeed(t.db, { password: 'x' })).toBe(false);
    expect(await n()).toEqual(a);
    expect(Number(a.s)).toBeGreaterThanOrEqual(30);
    const roles = await t.db.q('SELECT DISTINCT role FROM app_user');
    expect(roles.length).toBe(6);
  });
});
