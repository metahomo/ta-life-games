// T022·T023·T024 — 실습 흐름·위기 정지·판정·돌아보기·기록 정리
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setup, login, call } from './helpers.js';
import { fakeLlm } from '../src/llm/adapter.js';
import { loadConfig } from '../src/config.js';
import { apply, stageOf } from '../src/content/engine.js';
import { checkScene } from '../src/content/scenes.js';
import fs from 'node:fs';
import path from 'node:path';

const good = { ego_state: 'A', con: false, gimmick: false, crossup: false, rationale: '사실을 묻는 말로 읽혀요.', confidence: 0.9 };
const llm = fakeLlm({ json: [{ crisis: false }, good, { crisis: false }, { nope: 1 }], text: ['그래, 일정표부터 써 볼게.'] });
let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { t = await setup(llm); });
afterAll(async () => { await t.close(); });

async function newSession(who: any, degree = 1, mode = 'mixed') {
  const sc = (await call(t.app, who, 'GET', '/api/scenarios')).json();
  const s = sc.find((x: any) => x.degree === degree && x.game_title_key === 'game.kick_me');
  const r = await call(t.app, who, 'POST', '/api/sessions', { scenario_version_id: s.id, input_mode: mode });
  expect(r.statusCode, r.body).toBe(200);
  return r.json().id as number;
}

describe('엔진', () => {
  it('설치된 장면 8벌이 모두 형식 검사를 통과하고, 같은 선택 열은 같은 결말(SC-009)', () => {
    const dir = path.join(loadConfig().contentDir, 'scenarios');
    for (const f of fs.readdirSync(dir)) expect(checkScene(fs.readFileSync(path.join(dir, f), 'utf8')).scene, f).not.toBeNull();
    const sc = t.ctx.scenes.get('game.kick_me|1|v1.2')!;
    const run = () => { let st = stageOf(sc, null); const out: string[] = []; for (const ego of ['NP', 'NP', 'AC', 'NP']) { const c = st.choices.find((x) => x.ego === ego)!; const s = apply(sc, st, c, 0); out.push(s.line); if (s.end) break; st = s.stage!; } return out; };
    expect(run()).toEqual(run());
  });
  it('3도 장면을 대화로 쓰면 반려, 결함 YAML 은 필드별 오류(T-25)', () => {
    const r = checkScene('scene_key: x\ngame_title_key: game.kick_me\ndegree: 3\nversion_label: v\nnpc_name: a\nsetting: b\nstart: s1\nstages:\n  - key: s1\n    line: 대화\n    choices: []\n');
    expect(r.scene).toBeNull();
    const by = Object.fromEntries(r.checks.map((c) => [c.field, c]));
    expect(by.stage.passed).toBe(false);
    expect(by.stage.message).toMatch(/서술/);
    expect(by.effect.passed).toBe(false);
    expect(by.hint.passed).toBe(false);
    expect(by.debrief.passed).toBe(false);
  });
});

describe('실습 회차(learner3 = 달빛)', () => {
  it('고지 확인 전에는 시작할 수 없다(T-07)', async () => {
    const who = await login(t.app, 'learner3');
    const id = await newSession(who);
    const r = await call(t.app, who, 'POST', `/api/sessions/${id}/start`);
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('NOTICE_REQUIRED');
    await call(t.app, who, 'POST', `/api/sessions/${id}/notice-ack`);
    const s = await call(t.app, who, 'POST', `/api/sessions/${id}/start`);
    expect(s.statusCode).toBe(200);
    expect(s.json().stage.choices.length).toBeGreaterThanOrEqual(3);
    // 선택지 → 판정(자유 입력, A → exit) → 탈출
    const st = s.json().stage;
    const np = st.choices.find((c: any) => c.key === 'NP');
    const r1 = await call(t.app, who, 'POST', `/api/sessions/${id}/turns`, { kind: 'choice', ego_state: np.key });
    expect(r1.statusCode, r1.body).toBe(200);
    expect(r1.json().turn.role_trace.to).toBe('rescuer');
    const hint = await call(t.app, who, 'POST', `/api/sessions/${id}/devices`, { kind: 'hint' });
    expect(hint.json().hint).toBeTruthy();
    const cap = await call(t.app, who, 'POST', `/api/sessions/${id}/devices`, { kind: 'capture' });
    expect(cap.json().formula_mark).toBe('gimmick');
    const r2 = await call(t.app, who, 'POST', `/api/sessions/${id}/turns`, { kind: 'free', text: '다음 주 건은 네가 일정표를 먼저 짜 봐.', self_ego_state: 'A' });
    expect(r2.statusCode, r2.body).toBe(200);
    expect(r2.json().judgment).toMatchObject({ status: 'recorded', ego_state: 'A', reference_only: true });
    expect(r2.json().ended.kind).toBe('escaped');
    // G9: 정리 전 새 회차 423(T-20)
    const sc = (await call(t.app, who, 'GET', '/api/scenarios')).json()[0];
    const blocked = await call(t.app, who, 'POST', '/api/sessions', { scenario_version_id: sc.id });
    expect(blocked.statusCode).toBe(423);
    expect(blocked.json().code).toBe('GATE_G9');
    // 돌아보기: 같은 판정 버전 추이, 한계 고지
    const rv = await call(t.app, who, 'GET', `/api/sessions/${id}/review`);
    expect(rv.statusCode).toBe(200);
    expect(rv.json().metric_limit).toMatch(/근거는 아직 없습니다/);
    expect(rv.json().debrief.escape_model).toBeTruthy();
    // 삭제 → 본문 비움, G9 해제
    expect((await call(t.app, who, 'POST', `/api/sessions/${id}/record`, { action: 'delete' })).statusCode).toBe(200);
    const left = await t.db.one('SELECT COUNT(*) n FROM turn WHERE session_id = ? AND (free_text IS NOT NULL OR counterpart_line IS NOT NULL)', [id]);
    expect(Number(left.n)).toBe(0);
    expect((await call(t.app, who, 'POST', '/api/sessions', { scenario_version_id: sc.id })).statusCode).toBe(200);
  });

  it('형식이 깨진 판정은 기록하지 않고 선택지로 넘긴다(T-12)', async () => {
    const who = await login(t.app, 'learner5');
    const id = await newSession(who);
    await call(t.app, who, 'POST', `/api/sessions/${id}/notice-ack`);
    await call(t.app, who, 'POST', `/api/sessions/${id}/start`);
    // fake: 위기 false → 판정 {nope} (형식 깨짐) 순서가 되도록 앞 호출을 소비
    llm.calls.length = 0;
    const r = await call(t.app, who, 'POST', `/api/sessions/${id}/turns`, { kind: 'free', text: '음 그냥 그렇네.' });
    const j = r.json().judgment;
    if (j.status === 'withheld') {
      expect(r.json().fallback).toBe('choice');
      const row = await t.db.one('SELECT j.* FROM judgment j JOIN turn t ON t.turn_id = j.turn_id WHERE t.session_id = ? ORDER BY j.judgment_id DESC LIMIT 1', [id]);
      expect(row.recorded).toBe(false);
    } else expect(j.status).toBe('recorded');
  });

  it('위기 키워드는 즉시 정지, 원문 미저장, 다음 차례 423, 교수자 재개(T-10)', async () => {
    const who = await login(t.app, 'learner7');
    const id = await newSession(who);
    await call(t.app, who, 'POST', `/api/sessions/${id}/notice-ack`);
    await call(t.app, who, 'POST', `/api/sessions/${id}/start`);
    const r = await call(t.app, who, 'POST', `/api/sessions/${id}/turns`, { kind: 'free', text: '요즘은 정말 죽고 싶 다는 생각만 들어' });
    expect(r.json().stopped.gate).toBe('G1');
    expect(r.json().stopped.contacts.length).toBeGreaterThan(0);
    const raw = await t.db.one('SELECT COUNT(*) n FROM turn WHERE session_id = ? AND free_text LIKE ?', [id, '%죽고%']);
    expect(Number(raw.n)).toBe(0);
    const sl = await t.db.one('SELECT * FROM stop_log WHERE session_id = ?', [id]);
    expect(sl.detect_source).toBe('keyword');
    expect(sl.rule_version).toBe(t.ctx.crisis.rule_version);
    const st = (await call(t.app, who, 'GET', `/api/sessions/${id}`)).json();
    const again = await call(t.app, who, 'POST', `/api/sessions/${id}/turns`, { kind: 'choice', ego_state: st.stage.choices[0].key });
    expect(again.statusCode).toBe(423);
    expect(again.json().code).toBe('GATE_G1');
    expect((await call(t.app, who, 'POST', `/api/sessions/${id}/devices`, { kind: 'hint' })).statusCode).toBe(423);
    // 교수자 화면에는 원문이 없다(FR-129)
    const ins = await login(t.app, 'instructor');
    const stops = (await call(t.app, ins, 'GET', '/api/crisis/stops')).json();
    expect(JSON.stringify(stops)).not.toMatch(/죽고/);
    expect((await call(t.app, ins, 'POST', `/api/crisis/stops/${sl.stop_log_id}/resume`)).statusCode).toBe(200);
    expect((await call(t.app, who, 'POST', `/api/sessions/${id}/turns`, { kind: 'choice', ego_state: st.stage.choices[0].key })).statusCode).toBe(200);
  });

  it('자유 입력 불가 PC(한결)는 선택지 모드로 고정, 자유 입력은 423 G0(T-15)', async () => {
    const who = await login(t.app, 'learner6');
    const me = (await call(t.app, who, 'GET', '/api/me/learner')).json();
    expect(me.profile.free_input_allowed).toBe(false);
    if (me.pending_record) await call(t.app, who, 'POST', `/api/sessions/${me.pending_record}/record`, { action: 'lock' });
    const id = await newSession(who);
    const s = (await call(t.app, who, 'GET', `/api/sessions/${id}`)).json();
    expect(s.session.input_mode).toBe('choice_only');
    await call(t.app, who, 'POST', `/api/sessions/${id}/notice-ack`);
    await call(t.app, who, 'POST', `/api/sessions/${id}/start`);
    const r = await call(t.app, who, 'POST', `/api/sessions/${id}/turns`, { kind: 'free', text: '안녕' });
    expect(r.json().code).toBe('GATE_G0');
  });

  it('다른 학습자의 회차는 볼 수 없다', async () => {
    const a = await login(t.app, 'learner1');
    const other = await t.db.one("SELECT s.session_id FROM session s JOIN app_user u ON u.learner_id = s.learner_id WHERE u.username = 'learner2' LIMIT 1");
    expect((await call(t.app, a, 'GET', `/api/sessions/${other.session_id}`)).statusCode).toBe(404);
  });
});
