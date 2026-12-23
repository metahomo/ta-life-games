// 공통: 상태 확인·용어표·정책·게이트 원장(M02·M12)
import type { FastifyInstance } from 'fastify';
import type { Ctx } from '../app.js';
import { AppError } from '../errors.js';
import { requirePerm, audit } from '../auth/auth.js';
import { GATES, canRelease, ROLE_LABEL, type GateCode } from '../shared/gates.js';
import { latestMigration } from '../storage/migrate.js';
import { body, intParam } from './common.js';

// 상태 확인 — /health(컨테이너 readiness·계약 apps[].health) 와 /api/health 가 같은 값을 돌려준다.
// DB 가 죽으면 503(그 파드로 손님을 보내지 않는다). 판정 모델(LLM)은 부가 기능이라 상태만 알리고 503 의 근거로 쓰지 않는다.
export async function healthOf(ctx: Ctx) {
  let dbOk = false, mig: string | null = null;
  try { await ctx.db.one('SELECT 1'); dbOk = true; mig = await latestMigration(ctx.db); } catch { /* 아래에서 보고 */ }
  const m = await ctx.llm.ping();
  // 분류기(재학습 모델)는 핵심 — 운영에서 없으면 degraded. 판정 LLM 은 부가 기능이라 상태만 알린다
  const clfOk = !!ctx.classifier || ctx.cfg.test;
  return {
    status: dbOk && clfOk ? 'ok' : 'degraded', version: ctx.cfg.appVersion,
    model_version: ctx.classifier?.version ?? null, classifier: ctx.classifier ? 'ok' : 'missing',
    // /data 에 붙은 학습 데이터 스냅샷과, 지금 모델이 학습한 데이터(다르면 «새 데이터가 들어왔지만 모델은 아직 승인 전» 이라는 뜻)
    data_hash: ctx.dataSnapshot?.data_hash ?? null, model_data_hash: ctx.classifier?.info.data_hash ?? null,
    db: dbOk ? 'ok' : 'down', migration: mig,
    judge_model: ctx.cfg.modelName, model: m.ok ? (m.models.includes(ctx.cfg.modelName) ? 'ok' : 'model_missing') : 'down', time: new Date().toISOString(),
  };
}

export function registerReference(app: FastifyInstance, ctx: Ctx) {
  const db = ctx.db;
  app.get('/health', async (_req, reply) => { const h = await healthOf(ctx); return reply.status(h.status === 'ok' ? 200 : 503).send(h); });
  // 자아상태 분류(최소 ML 심장) — 로그인 없이 쓸 수 있는 순수 예측. 입력은 저장하지 않는다
  app.post('/predict', async (req, reply) => {
    const text = (req.body as any)?.text;
    if (typeof text !== 'string') return reply.status(400).send({ detail: 'text(문자열)가 필요합니다', code: 'BAD_REQUEST' });
    const t = text.trim();
    if (!t || t.length > 500) return reply.status(422).send({ detail: '문장은 1~500자', code: 'UNPROCESSABLE' });
    if (!ctx.classifier) return reply.status(503).send({ detail: '분류기가 적재되지 않았습니다', code: 'MODEL_UNAVAILABLE' });
    const p = ctx.classifier.predict(t);
    return { ...p, label: ctx.term(`ego.${p.ego_state}`) };
  });
  // R2(코드 변화): 여러 문장을 한 번에 — 최대 50개, 각 1~500자. 하나라도 틀리면 몇 번째인지 알려 준다
  app.post('/predict/batch', async (req, reply) => {
    const texts = (req.body as any)?.texts;
    if (!Array.isArray(texts) || texts.some((x) => typeof x !== 'string')) return reply.status(400).send({ detail: 'texts(문자열 배열)가 필요합니다', code: 'BAD_REQUEST' });
    if (texts.length < 1 || texts.length > 50) return reply.status(422).send({ detail: '문장은 1~50개', code: 'UNPROCESSABLE' });
    const bad = texts.findIndex((x: string) => !x.trim() || x.trim().length > 500);
    if (bad >= 0) return reply.status(422).send({ detail: `${bad + 1}번째 문장은 1~500자여야 합니다`, code: 'UNPROCESSABLE', index: bad });
    if (!ctx.classifier) return reply.status(503).send({ detail: '분류기가 적재되지 않았습니다', code: 'MODEL_UNAVAILABLE' });
    const c = ctx.classifier;
    return { model_version: c.version, results: texts.map((x: string) => { const p = c.predict(x.trim()); return { ego_state: p.ego_state, label: ctx.term(`ego.${p.ego_state}`), confidence: p.confidence }; }) };
  });
  app.get('/glossary', async () => ({ version: ctx.glossaryCurrent, terms: ctx.terms }));
  app.get('/gates/constants', async () => GATES);
  app.get('/gates/open', async (req) => {
    if (!req.user) throw new AppError(401, 'AUTH_REQUIRED', '로그인이 필요합니다');
    const t = (req.query as any).target as string | undefined;
    const rows = await db.q(`SELECT * FROM v_gate_open ${t ? 'WHERE target_table = ?' : ''} ORDER BY occurred_at DESC LIMIT 200`, t ? [t] : []);
    return rows.map((r) => ({ ...r, ...GATES[r.gate_code as GateCode] }));
  });
  app.post('/gates/:id/request-release', { preHandler: requirePerm('gate.request') }, async (req) => {
    await db.exec('UPDATE gate_event SET release_requested_at = COALESCE(release_requested_at, NOW()) WHERE gate_event_id = ? AND released_at IS NULL', [intParam((req.params as any).id)]);
    return { ok: true };
  });
  // 해제는 해제 주체 역할만 — chk_gate_releaser 와 이중 검사(FR-004)
  app.post('/gates/:id/clear', async (req) => {
    if (!req.user) throw new AppError(401, 'AUTH_REQUIRED', '로그인이 필요합니다');
    const g = await db.one('SELECT * FROM gate_event WHERE gate_event_id = ?', [intParam((req.params as any).id)]);
    if (!g || g.released_at) throw new AppError(404, 'NOT_FOUND', '열린 게이트가 없습니다');
    const releaser = GATES[g.gate_code as GateCode].releaser;
    if (!canRelease(req.user.role, g.gate_code)) throw new AppError(403, 'FORBIDDEN', `이 게이트를 풀 권한이 없습니다(해제: ${releaser === 'system' ? '시스템' : ROLE_LABEL[releaser]})`);
    await db.exec('UPDATE gate_event SET released_at = NOW(), released_by_role = ? WHERE gate_event_id = ?', [req.user.role, g.gate_event_id]);
    await audit(db, req, 'gate.clear', `${g.gate_code}:${g.gate_event_id}`);
    return { ok: true };
  });
  app.get('/policies', async () => db.q('SELECT policy_key, policy_value FROM policy_setting ORDER BY policy_key'));
  app.put('/policies/:key', { preHandler: requirePerm('policy.manage') }, async (req) => {
    const key = String((req.params as any).key);
    const v = body(req).value;
    const val = v === null || v === '' ? null : String(v).slice(0, 64);
    if (val != null && !Number.isFinite(Number(val))) throw new AppError(400, 'BAD_REQUEST', '정책값은 숫자 또는 빈 값');
    await db.exec('INSERT INTO policy_setting (policy_key, policy_value) VALUES (?,?) ON DUPLICATE KEY UPDATE policy_value = VALUES(policy_value)', [key.slice(0, 64), val]);
    await audit(db, req, 'policy.set', `${key}=${val}`);
    return { ok: true };
  });
}
