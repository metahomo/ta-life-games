// 공용 시험 도구(T010): 시험 DB(로컬) 마이그레이션 + 시드 재생성, 가짜 모델, 로그인 쿠키
import { loadConfig } from '../src/config.js';
import { buildApp, buildCtx, type Ctx } from '../src/app.js';
import { createDb } from '../src/storage/db.js';
import { migrate } from '../src/storage/migrate.js';
import { fakeLlm, type Llm } from '../src/llm/adapter.js';
import { runSeed } from '../../db/seed/seed.js';

export const PW = 'test-demo-pass-1234';

// 시험 중 바깥 연결 금지(Constitution ②): 루프백 밖으로 나가는 fetch 를 막는다
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init?: any) => {
  const h = new URL(String(url)).hostname;
  if (!['127.0.0.1', 'localhost'].includes(h)) throw new Error(`시험 중 외부 연결 차단: ${h}`);
  return realFetch(url, init);
}) as typeof fetch;

export async function setup(llm: Llm = fakeLlm()) {
  const cfg = loadConfig();
  if (!cfg.test || !cfg.db.database.endsWith('_test')) throw new Error('시험은 _test DB 에서만');
  await migrate(cfg);
  const db = createDb(cfg.db);
  await runSeed(db, { reset: true, password: PW });
  const ctx: Ctx = buildCtx(cfg, { db, llm });
  const app = await buildApp(ctx);
  return { app, ctx, db, close: async () => { await app.close(); await db.close(); } };
}

export async function login(app: any, username: string, password = PW) {
  const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password } });
  if (r.statusCode !== 200) throw new Error(`login ${username} ${r.statusCode} ${r.body}`);
  const c = r.cookies.find((x: any) => x.name === 'lgpp_sid');
  return { cookie: `lgpp_sid=${c.value}` };
}
export const call = (app: any, who: { cookie: string } | null, method: string, url: string, payload?: unknown) =>
  app.inject({ method, url, payload, headers: who ? { cookie: who.cookie } : {} });
