// T025~T029·T02A — 관리자 업무
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setup, login, call } from './helpers.js';
import { loadConfig } from '../src/config.js';

let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { t = await setup(); });
afterAll(async () => { await t.close(); });

describe('관리자', () => {
  it('대시보드 지표 8종, 개인 정보 없음(T-28)', async () => {
    const d = (await call(t.app, null, 'GET', '/api/dashboard')).json();
    expect(Object.keys(d.kpi).sort()).toEqual(['contact', 'gates', 'mode', 'model', 'policy', 'review', 'sessions', 'version']);
    const s = JSON.stringify(d);
    for (const alias of ['푸른솔', '바람', '달빛', 'learner1']) expect(s).not.toContain(alias);
    expect(d.kpi.policy.unset).toContain('retention_days');
  });
  it('S0: 사양 미달이면 G0, 연락처 없으면 설치 완료 409, 손상 꾸러미는 판본 불변', async () => {
    const it = await login(t.app, 'itadmin');
    const p = (await call(t.app, it, 'GET', '/api/install/profiles')).json().profiles.find((x: any) => x.pc_label.includes('진단 전'));
    const d = await call(t.app, it, 'POST', '/api/install/diagnose', { install_profile_id: p.install_profile_id, memory_mb: 4096, speed: 5 });
    expect(d.json().free_input_allowed).toBe(false);
    const before = await t.db.one('SELECT COUNT(*) n FROM package_apply');
    const bad = await call(t.app, it, 'POST', '/api/install/packages', { install_profile_id: p.install_profile_id, package_version: 'pkg-x', manifest: 'abc', sha256: '00' });
    expect(bad.json().code).toBe('PACKAGE_CORRUPT');
    expect((await t.db.one('SELECT COUNT(*) n FROM package_apply')).n).toBe(before.n);
    const m = 'manifest-2026.3';
    const ok = await call(t.app, it, 'POST', '/api/install/packages', { install_profile_id: p.install_profile_id, package_version: 'pkg-2026.3', manifest: m, sha256: crypto.createHash('sha256').update(m).digest('hex') });
    expect(ok.statusCode).toBe(200);
    expect((await call(t.app, it, 'POST', '/api/install/complete', { install_profile_id: p.install_profile_id })).statusCode).toBe(200); // 기관 2 는 연락처 있음
    const inst = (await t.db.exec("INSERT INTO institution (display_name_masked) VALUES ('시험 기관')")).insertId;
    const ip = (await t.db.exec("INSERT INTO install_profile (institution_id, pc_label, diagnosed_at) VALUES (?, 'T', NOW())", [inst])).insertId;
    expect((await call(t.app, it, 'POST', '/api/install/complete', { install_profile_id: ip })).json().code).toBe('CONTACT_REQUIRED');
  });
  it('S3: 통과 측정 없는 후보 승인 423 G4(T-22), 정답 0건 재측정 409(T-23)', async () => {
    const r = await login(t.app, 'researcher');
    const c = (await call(t.app, r, 'GET', '/api/validation/candidates')).json().candidates.find((x: any) => x.status === 'candidate');
    const a = await call(t.app, r, 'POST', `/api/validation/candidates/${c.model_prompt_version_id}/approve`);
    expect(a.statusCode).toBe(423);
    expect(a.json().code).toBe('GATE_G4');
    const n = (await call(t.app, r, 'POST', '/api/validation/candidates', { model_name: 'gemma3:12b', prompt_label: 'judge-v3' })).json().id;
    expect((await call(t.app, r, 'POST', '/api/validation/runs', { candidate_ids: [n] })).json().code).toBe('NO_SAMPLES');
  });
  it('S4: 동의 유효 건만, 가명 키만, 익명화 내역 기록(T-24)', async () => {
    const r = await login(t.app, 'researcher');
    const e = (await call(t.app, r, 'GET', '/api/exports/eligible')).json();
    expect(e.count).toBeGreaterThan(0);
    for (const k of e.keys) expect(k).toMatch(/^P-..••••$/);
    const pv = (await call(t.app, r, 'POST', '/api/exports', {})).json();
    expect(pv.preview).toBe(true);
    const done = (await call(t.app, r, 'POST', '/api/exports', { confirm: true })).json();
    const f = await call(t.app, r, 'GET', `/api/exports/${done.batch_id}/file`);
    expect(f.headers['content-type']).toMatch(/text\/csv/);
    for (const alias of ['푸른솔', '바람', '달빛', '새벽', '들꽃', '여울', '미리내']) expect(f.body).not.toContain(alias);
    expect(f.body).not.toMatch(/learner_id|session_id/);
    expect(Number((await t.db.one('SELECT COUNT(*) n FROM anonymization_log WHERE batch_id = ?', [done.batch_id])).n)).toBeGreaterThan(0);
  });
  it('S5: 결함 제출은 감수 요청 거부(T-26), 점검 미충족 승인 거부, 정상 제출 승인', async () => {
    const w = await login(t.app, 'writer');
    const bad = (await call(t.app, w, 'POST', '/api/submissions', { yaml: 'degree: 3\nstages: []' })).json();
    expect(bad.passed).toBe(false);
    expect((await call(t.app, w, 'POST', `/api/submissions/${bad.submission_id}/review-request`, { checklist: ['a', 'b', 'c', 'd'], source: 's' })).json().code).toBe('GATE_G6');
    const raw = fs.readFileSync(path.join(loadConfig().contentDir, 'scenarios/kick_me_d1.yaml'), 'utf8').replace('version_label: v1.2', 'version_label: v9.0');
    const ok = (await call(t.app, w, 'POST', '/api/submissions', { yaml: raw })).json();
    expect(ok.passed).toBe(true);
    expect((await call(t.app, w, 'POST', `/api/submissions/${ok.submission_id}/review-request`, { checklist: ['a', 'b', 'c', 'd'], source: '자작' })).statusCode).toBe(200);
    const r = await login(t.app, 'researcher');
    const no = await call(t.app, r, 'POST', `/api/reviews/${ok.submission_id}`, { no_deg3_depiction: true, no_luring_line: true, culture: false, source: true, decision: 'approved' });
    expect(no.json().code).toBe('GATE_G7');
    expect((await call(t.app, r, 'POST', `/api/reviews/${ok.submission_id}`, { no_deg3_depiction: true, no_luring_line: true, culture: true, source: true, decision: 'approved' })).statusCode).toBe(200);
  });
  it('S6: 작은 집단은 가림, 기준 NULL 이면 모두 가림(R12)', async () => {
    const i = await login(t.app, 'instructor');
    const g = (await call(t.app, i, 'GET', '/api/stats/groups')).json();
    expect(g.rows.some((x: any) => x.blocked)).toBe(true);
    for (const x of g.rows.filter((x: any) => x.blocked)) expect(x.capture_rate).toBeNull();
    const op = await login(t.app, 'operator');
    await call(t.app, op, 'PUT', '/api/policies/group_min_size', { value: '' });
    const g2 = (await call(t.app, i, 'GET', '/api/stats/groups')).json();
    expect(g2.rows.every((x: any) => x.blocked)).toBe(true);
    await call(t.app, op, 'PUT', '/api/policies/group_min_size', { value: '3' });
  });
  it('연구자·운영 주체는 관리자 게이트를 모두 풀고, 학습자·시스템 게이트는 풀지 못한다(FR-004 개정)', async () => {
    const r = await login(t.app, 'researcher');
    const mk = async (c: string) => (await t.db.exec("INSERT INTO gate_event (gate_code, target_table, target_id, occurred_at) VALUES (?,'probe',1,NOW())", [c])).insertId;
    for (const role of ['researcher', 'operator']) {
      const who = await login(t.app, role);
      for (const c of ['G0', 'G1', 'G4', 'G6', 'G7', 'G8']) {
        const id = await mk(c);
        expect((await call(t.app, who, 'POST', `/api/gates/${id}/clear`)).statusCode, c).toBe(200);
        expect((await t.db.one('SELECT released_by_role x FROM gate_event WHERE gate_event_id = ?', [id])).x).toBe(role);
      }
      for (const c of ['G2', 'G3', 'G5', 'G9']) {
        const id = await mk(c);
        expect((await call(t.app, who, 'POST', `/api/gates/${id}/clear`)).statusCode, c).toBe(403);
        await expect(t.db.exec("UPDATE gate_event SET released_at = NOW(), released_by_role = ? WHERE gate_event_id = ?", [role, id])).rejects.toMatchObject({ code: 'CONSTRAINT' });
        await t.db.exec('DELETE FROM gate_event WHERE gate_event_id = ?', [id]);
      }
    }
    // 위기 재개: 누가 풀었는지 그대로 남는다
    const st = await t.db.one('SELECT stop_log_id, session_id FROM stop_log WHERE resolution IS NULL LIMIT 1');
    expect((await call(t.app, r, 'POST', `/api/crisis/stops/${st.stop_log_id}/resume`)).statusCode).toBe(200);
    expect((await t.db.one("SELECT released_by_role x FROM gate_event WHERE gate_code='G1' AND target_table='session' AND target_id=? ORDER BY gate_event_id DESC LIMIT 1", [st.session_id])).x).toBe('researcher');
  });
  it('게이트 해제는 해제 주체만(FR-004)', async () => {
    const g0 = await t.db.one("SELECT gate_event_id FROM v_gate_open WHERE gate_code = 'G0' LIMIT 1");
    expect((await call(t.app, await login(t.app, 'instructor'), 'POST', `/api/gates/${g0.gate_event_id}/clear`)).statusCode).toBe(403);
    expect((await call(t.app, await login(t.app, 'itadmin'), 'POST', `/api/gates/${g0.gate_event_id}/clear`)).statusCode).toBe(200);
  });
});
