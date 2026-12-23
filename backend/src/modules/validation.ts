// UC_06 판정 일치율 재검증 (S3) — 연구자
import type { FastifyInstance } from 'fastify';
import type { Ctx } from '../app.js';
import { AppError } from '../errors.js';
import { requirePerm, audit } from '../auth/auth.js';
import { body, gateError, intParam, openGate, policy, releaseGates } from './common.js';
import { EGO_STATES } from '../shared/gates.js';

export function registerValidation(app: FastifyInstance, ctx: Ctx) {
  const db = ctx.db;
  const r = { preHandler: requirePerm('validate.manage') };

  app.get('/validation/candidates', r, async () => {
    const rows = await db.q(`SELECT m.*, (SELECT COUNT(*) FROM judgment j WHERE j.model_prompt_version_id = m.model_prompt_version_id AND j.recorded) judgments,
        (SELECT COUNT(*) FROM researcher_label rl JOIN judgment j ON j.judgment_id = rl.judgment_id WHERE j.model_prompt_version_id = m.model_prompt_version_id) labels
      FROM model_prompt_version m ORDER BY FIELD(m.status,'approved','candidate','rejected'), m.model_prompt_version_id DESC`);
    const runs = await db.q('SELECT * FROM agreement_run ORDER BY run_at DESC');
    return { candidates: rows.map((m) => ({ ...m, runs: runs.filter((x) => x.model_prompt_version_id === m.model_prompt_version_id) })),
      policy: { agreement_min: await policy(db, 'agreement_min'), sample_size_min: await policy(db, 'sample_size_min'), judge_confidence_min: await policy(db, 'judge_confidence_min') } };
  });

  app.post('/validation/candidates', r, async (req) => {
    const b = body<{ model_name: string; prompt_label: string }>(req);
    if (!b.model_name?.trim() || !b.prompt_label?.trim()) throw new AppError(400, 'BAD_REQUEST', '모델과 프롬프트 판본을 입력하세요');
    const x = await db.exec("INSERT INTO model_prompt_version (model_name, prompt_label, status) VALUES (?,?,'candidate')", [b.model_name.trim(), b.prompt_label.trim()]);
    await openGate(db, 'G4', 'model_prompt_version', x.insertId);
    return { id: x.insertId };
  });

  // 연구자 정답 표본(FR-061) — 정답 대상: 기록된 판정
  app.get('/validation/samples', r, async (req) => {
    const v = intParam((req.query as any).version, 'version');
    return db.q(`SELECT j.judgment_id, j.ego_state, j.confidence, j.rationale, t.free_text, rl.gold_ego_state, rl.researcher_alias
      FROM judgment j JOIN turn t ON t.turn_id = j.turn_id LEFT JOIN researcher_label rl ON rl.judgment_id = j.judgment_id
      WHERE j.model_prompt_version_id = ? AND j.recorded = TRUE AND t.free_text IS NOT NULL ORDER BY j.judgment_id DESC LIMIT 200`, [v]);
  });
  app.put('/validation/labels/:judgment_id', r, async (req) => {
    const id = intParam((req.params as any).judgment_id, 'judgment_id');
    const gold = body(req).gold_ego_state;
    if (!EGO_STATES.includes(gold)) throw new AppError(400, 'BAD_REQUEST', '자아상태 키 오류');
    await db.exec(`INSERT INTO researcher_label (judgment_id, researcher_alias, gold_ego_state, labeled_at) VALUES (?,?,?,NOW())
      ON DUPLICATE KEY UPDATE gold_ego_state = VALUES(gold_ego_state), labeled_at = NOW()`, [id, req.user!.username, gold]);
    return { ok: true };
  });

  // 재측정(FR-062): 정답 표본 기준 일치율. 표본 0건·부족이면 409
  app.post('/validation/runs', r, async (req) => {
    const ids: number[] = (body(req).candidate_ids ?? []).map((x: unknown) => intParam(x, 'candidate_id'));
    if (!ids.length) throw new AppError(400, 'BAD_REQUEST', '측정할 후보를 고르세요');
    const min = await policy(db, 'sample_size_min');
    const agree = await policy(db, 'agreement_min');
    const out = [];
    for (const id of ids) {
      const s = await db.one(`SELECT COUNT(*) n, SUM(j.ego_state = rl.gold_ego_state) ok FROM researcher_label rl JOIN judgment j ON j.judgment_id = rl.judgment_id
        WHERE j.model_prompt_version_id = ? AND j.recorded = TRUE`, [id]);
      if (!s.n) throw new AppError(409, 'NO_SAMPLES', '연구자 정답 표본이 0건이라 측정할 수 없습니다');
      if (min != null && s.n < min) throw new AppError(409, 'SAMPLE_TOO_SMALL', `표본이 ${s.n}건으로 최소 ${min}건에 못 미칩니다`);
      const rate = Number(s.ok) / Number(s.n);
      const passed = agree == null ? null : rate >= agree; // 기준값 NULL 이면 판정하지 않음(승인 불가, R12)
      await db.exec('INSERT INTO agreement_run (model_prompt_version_id, sample_size, agreement_rate, passed, run_at) VALUES (?,?,?,?,NOW())', [id, s.n, rate.toFixed(4), passed]);
      out.push({ id, sample_size: Number(s.n), agreement_rate: rate, passed });
    }
    return { runs: out };
  });

  app.post('/validation/candidates/:id/approve', r, async (req) => {
    const id = intParam((req.params as any).id);
    const ok = await db.one('SELECT 1 x FROM agreement_run WHERE model_prompt_version_id = ? AND passed = TRUE LIMIT 1', [id]);
    if (!ok) throw gateError('G4');
    await db.exec("UPDATE model_prompt_version SET status = 'approved', approved_at = NOW() WHERE model_prompt_version_id = ?", [id]);
    await releaseGates(db, 'G4', 'model_prompt_version', id, req.user!.role);
    await audit(db, req, 'validate.approve', `mpv:${id}`);
    return { ok: true };
  });
  app.post('/validation/candidates/:id/reject', r, async (req) => {
    const id = intParam((req.params as any).id);
    await db.exec("UPDATE model_prompt_version SET status = 'rejected', approved_at = NULL WHERE model_prompt_version_id = ? AND status = 'candidate'", [id]);
    await audit(db, req, 'validate.reject', `mpv:${id}`);
    return { ok: true };
  });
}
