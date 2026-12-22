import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, ROOT, type Config } from './config.js';
import { createDb, type Db } from './storage/db.js';
import { AppError } from './errors.js';
import { registerAuth } from './auth/auth.js';
import { loadScenes, loadYaml, type Scene } from './content/scenes.js';
import { loadJudgeSchema, ollama, type Llm } from './llm/adapter.js';
import type { CrisisRules } from './modules/crisis.js';
import { registerPlay } from './modules/play.js';
import { registerReview } from './modules/review.js';
import { registerInstall } from './modules/install.js';
import { registerValidation } from './modules/validation.js';
import { registerExports } from './modules/exports.js';
import { registerScenes } from './modules/scenes.js';
import { registerStats } from './modules/stats.js';
import { registerDashboard } from './modules/dashboard.js';
import { registerUsers } from './modules/users.js';
import { registerReference, healthOf } from './modules/reference.js';
import { loadEgoClassifier, type EgoClassifier } from './ml/egoClassifier.js';

export interface Ctx {
  cfg: Config; db: Db; llm: Llm; scenes: Map<string, Scene>; crisis: CrisisRules;
  prompts: { judge: string; counterpart: string; crisis: string };
  judge: ReturnType<typeof loadJudgeSchema>;
  terms: Record<string, string>; glossaryCurrent: string; term: (k: string) => string;
  classifier: EgoClassifier | null;
  // 학습 데이터 스냅샷(파드의 /data, 읽기 전용) — 모델이 어떤 데이터에서 왔는지 운영에서 대조한다. 없으면 null
  dataSnapshot: { data_hash: string; counts: Record<string, number> } | null;
}

function readDataSnapshot(dir: string): Ctx['dataSnapshot'] {
  try {
    const d = JSON.parse(fs.readFileSync(path.join(dir, 'DATA.json'), 'utf8'));
    return { data_hash: d.data_hash, counts: Object.fromEntries(['train', 'val', 'test', 'recent'].filter((k) => d[k]).map((k) => [k, d[k].n])) };
  } catch { return null; }
}

// 분류기 파일이 없거나 대조에 실패하면 null — /health 가 알린다(운영에서는 503 → 파드가 손님을 받지 않는다)
function tryLoadClassifier(file: string): EgoClassifier | null {
  try { return loadEgoClassifier(file); } catch (e) { console.error(`[classifier] ${String((e as Error).message ?? e)}`); return null; }
}

export function buildCtx(cfg: Config = loadConfig(), over: Partial<Ctx> = {}): Ctx {
  const g = loadYaml<any>(cfg.contentDir, 'glossary.yaml');
  const p = (f: string) => fs.readFileSync(path.join(cfg.contentDir, 'prompts', f), 'utf8');
  const ctx: Ctx = {
    cfg, db: over.db ?? createDb(cfg.db), llm: over.llm ?? ollama(cfg.modelBaseUrl),
    scenes: loadScenes(cfg.contentDir), crisis: loadYaml(cfg.contentDir, 'crisis-keywords.yaml'),
    prompts: { judge: p('judge.txt'), counterpart: p('counterpart.txt'), crisis: p('crisis.txt') },
    judge: loadJudgeSchema(ROOT), terms: g.terms, glossaryCurrent: g.current,
    term: (k) => g.terms[k] ?? k,
    classifier: over.classifier !== undefined ? over.classifier : tryLoadClassifier(cfg.classifierFile),
    dataSnapshot: readDataSnapshot(cfg.dataDir),
  };
  return Object.assign(ctx, over);
}

export async function buildApp(ctx: Ctx): Promise<FastifyInstance> {
  if (!ctx.cfg.sessionSecret || ctx.cfg.sessionSecret.length < 32) throw new Error('SESSION_SECRET(32자 이상)이 .env 에 없다');
  const app = Fastify({ logger: ctx.cfg.test ? false : { level: 'info', redact: ['req.headers.cookie', 'req.headers.authorization'] }, trustProxy: true, bodyLimit: 1_000_000 });
  await app.register(cookie, { secret: ctx.cfg.sessionSecret });
  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof AppError) return reply.status(err.status).send({ detail: err.detail, code: err.code, ...err.extra });
    if (err.validation || err.statusCode === 400) return reply.status(400).send({ detail: '요청 형식이 올바르지 않습니다', code: 'BAD_REQUEST' });
    if (err.statusCode === 415) return reply.status(415).send({ detail: '지원하지 않는 형식', code: 'UNSUPPORTED' });
    app.log.error(err);
    if (process.env.LGPP_DEBUG) console.error(err);
    return reply.status(500).send({ detail: '서버 오류가 났습니다', code: 'INTERNAL' });
  });
  app.get('/health', async (_req, reply) => { const h = await healthOf(ctx); return reply.status(h.status === 'ok' ? 200 : 503).send(h); });
  await app.register(async (api) => {
    registerAuth(api, ctx.db, { secure: ctx.cfg.cookieSecure });
    registerReference(api, ctx);
    registerDashboard(api, ctx);
    registerPlay(api, ctx);
    registerReview(api, ctx);
    registerInstall(api, ctx);
    registerValidation(api, ctx);
    registerExports(api, ctx);
    registerScenes(api, ctx);
    registerStats(api, ctx);
    registerUsers(api, ctx);
    api.setNotFoundHandler((_req, reply) => reply.status(404).send({ detail: '없는 API 경로입니다', code: 'NOT_FOUND' }));
  }, { prefix: '/api' });
  return app;
}
