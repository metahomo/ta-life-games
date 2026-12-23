// T030·T031 — 로그인·잠금·RBAC 전수(SC-008)
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setup, login, call, PW } from './helpers.js';

let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { t = await setup(); });
afterAll(async () => { await t.close(); });

// 보호 라우트 × 필요한 권한(대표 호출)
const ROUTES: [string, string, string][] = [
  ['GET', '/api/scenarios', 'play'], ['GET', '/api/me/learner', 'play'], ['POST', '/api/sessions', 'play'],
  ['PUT', '/api/consent', 'consent.self'],
  ['GET', '/api/install/profiles', 'install.manage|install.view'], ['POST', '/api/install/diagnose', 'install.manage'], ['PUT', '/api/install/contacts', 'install.manage'],
  ['GET', '/api/validation/candidates', 'validate.manage'], ['POST', '/api/validation/runs', 'validate.manage'],
  ['GET', '/api/exports/eligible', 'export.manage'], ['POST', '/api/exports', 'export.manage'],
  ['GET', '/api/submissions', 'scene.submit'], ['POST', '/api/submissions', 'scene.submit'],
  ['GET', '/api/reviews/queue', 'scene.review'],
  ['GET', '/api/stats/groups', 'stats.view'], ['POST', '/api/group-reports', 'report.create'], ['POST', '/api/stats/opinions', 'stats.opinion'],
  ['GET', '/api/crisis/stops', 'crisis.resume'],
  ['GET', '/api/users', 'users.manage'], ['POST', '/api/users', 'users.manage'], ['PUT', '/api/policies/group_min_size', 'policy.manage'],
];
const USERS = ['learner1', 'itadmin', 'instructor', 'researcher', 'writer', 'operator'];

describe('인증', () => {
  it('맞는 비밀번호 200·쿠키, 틀리면 401, 5번 틀리면 잠금 429', async () => {
    const ok = await call(t.app, null, 'POST', '/api/auth/login', { username: 'writer2', password: PW });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().user.role).toBe('writer');
    expect(ok.headers['set-cookie']).toMatch(/HttpOnly/i);
    for (let i = 0; i < 5; i++) expect((await call(t.app, null, 'POST', '/api/auth/login', { username: 'researcher2', password: 'wrong-pass' })).statusCode).toBe(401);
    const locked = await call(t.app, null, 'POST', '/api/auth/login', { username: 'researcher2', password: PW });
    expect(locked.statusCode).toBe(429);
    expect(locked.json().code).toBe('AUTH_LOCKED');
  });
  it('위조 쿠키는 로그인으로 보지 않는다', async () => {
    const r = await call(t.app, { cookie: 'lgpp_sid=1.9999999999.fake' }, 'GET', '/api/auth/me');
    expect(r.json().user).toBeNull();
  });
  it('로그인 없이 대시보드·상태는 열리고 보호 라우트는 401', async () => {
    expect((await call(t.app, null, 'GET', '/api/dashboard')).statusCode).toBe(200);
    expect((await call(t.app, null, 'GET', '/api/health')).statusCode).toBe(200);
    // 계약 apps[].health = /health (컨테이너 readiness) — 판 정보를 함께 돌려준다
    const h = await call(t.app, null, 'GET', '/health');
    expect(h.statusCode).toBe(200);
    expect(h.json()).toMatchObject({ status: 'ok', db: 'ok' });
    expect(typeof h.json().version).toBe('string');
    for (const [m, u] of ROUTES) expect((await call(t.app, null, m, u, {})).statusCode, `${m} ${u}`).toBe(401);
  });
  it('역할 × 라우트 전수: 권한 없으면 403, 있으면 403 이 아니다(SC-008)', async () => {
    for (const name of USERS) {
      const who = await login(t.app, name);
      const perms: string[] = (await call(t.app, who, 'GET', '/api/auth/me')).json().user.perms;
      for (const [m, u, need] of ROUTES) {
        const allowed = need.split('|').some((p) => perms.includes(p));
        const r = await call(t.app, who, m, u, {});
        if (allowed) expect(r.statusCode, `${name} ${m} ${u}`).not.toBe(403);
        else expect(r.statusCode, `${name} ${m} ${u}`).toBe(403);
      }
    }
  });
  it('운영 주체도 실습한다: play 권한과 실습용 학습자 별칭이 생긴다(마이그레이션 005·FR-003 개정)', async () => {
    const op = await login(t.app, 'operator');
    const me = (await call(t.app, op, 'GET', '/api/auth/me')).json().user;
    expect(me.perms).toEqual(expect.arrayContaining(['play', 'review.self']));
    expect(me.learner_id).not.toBeNull();
    expect((await call(t.app, op, 'GET', '/api/scenarios')).statusCode).toBe(200);
    expect((await call(t.app, op, 'GET', '/api/me/learner')).statusCode).toBe(200);
  });
  it('연구자는 관리 권한을 모두 갖지만 학습자 본인의 권한은 없다(FR-003 개정·마이그레이션 006)', async () => {
    const all = (await t.db.q("SELECT DISTINCT perm FROM role_permission")).map((r: any) => r.perm);
    const r = await login(t.app, 'researcher');
    const me = (await call(t.app, r, 'GET', '/api/auth/me')).json().user;
    const own = ['play', 'review.self', 'consent.self'];
    expect([...me.perms].sort()).toEqual(all.filter((p: string) => !own.includes(p)).sort());
    expect((await call(t.app, r, 'PUT', '/api/consent', { status: 'agreed' })).statusCode).toBe(403);
    const target = (await t.db.one("SELECT user_id FROM app_user WHERE username='writer2'")).user_id;
    expect((await call(t.app, r, 'PUT', `/api/users/${target}`, { role: 'instructor' })).statusCode).toBe(200);
    expect((await call(t.app, r, 'PUT', `/api/users/${target}`, { role: 'writer' })).statusCode).toBe(200);
    // 실수로 자기 권한을 잃지 않는다
    expect((await call(t.app, r, 'PUT', `/api/users/${me.id}`, { role: 'writer' })).json().code).toBe('SELF_LOCKOUT');
    expect((await call(t.app, r, 'PUT', `/api/users/${me.id}`, { active: false })).json().code).toBe('SELF_LOCKOUT');
  });
  it('운영 주체는 연구자의 권한을 모두 갖고 실습도 한다(마이그레이션 007)', async () => {
    const of = async (u: string) => (await call(t.app, await login(t.app, u), 'GET', '/api/auth/me')).json().user.perms as string[];
    const [op, r] = [await of('operator'), await of('researcher')];
    expect([...op].sort()).toEqual([...r, 'play', 'review.self', 'consent.self'].sort());
  });
  it('operator 도 역할을 바꾼다. 바꾼 역할은 다음 요청부터 반영', async () => {
    const op = await login(t.app, 'operator');
    const ins = await login(t.app, 'instructor2');
    const target = (await t.db.one("SELECT user_id FROM app_user WHERE username='instructor2'")).user_id;
    expect((await call(t.app, ins, 'PUT', `/api/users/${target}`, { role: 'operator' })).statusCode).toBe(403);
    expect((await call(t.app, op, 'PUT', `/api/users/${target}`, { role: 'writer' })).statusCode).toBe(200);
    expect((await call(t.app, ins, 'GET', '/api/auth/me')).json().user.role).toBe('writer');
    expect((await call(t.app, ins, 'GET', '/api/stats/groups')).statusCode).toBe(403);
  });
  it('개인 단위 통계는 제공하지 않는다(T-27)', async () => {
    const r = await call(t.app, await login(t.app, 'instructor'), 'GET', '/api/stats/learners/1');
    expect(r.statusCode).toBe(404);
    expect(r.json().code).toBe('NOT_PROVIDED');
  });
});
