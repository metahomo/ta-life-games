// UC_08 장면 제출·형식 검사·감수 (S5-W·S5-R)
import type { FastifyInstance } from 'fastify';
import type { Ctx } from '../app.js';
import { AppError } from '../errors.js';
import { requirePerm, audit } from '../auth/auth.js';
import { checkScene } from '../content/scenes.js';
import { body, gateError, intParam, openGate, releaseGates } from './common.js';

export function registerScenes(app: FastifyInstance, ctx: Ctx) {
  const db = ctx.db;
  const w = { preHandler: requirePerm('scene.submit') };
  const r = { preHandler: requirePerm('scene.review') };

  const list = (where: string, args: unknown[]) => db.q(`SELECT sub.submission_id, sub.submitted_at, sub.file_name, sub.checklist, sub.source_note, sub.review_requested_at, sub.submitted_by,
      sv.scenario_version_id, sv.game_title_key, sv.degree, sv.version_label, sv.status, sv.author_alias,
      (SELECT COUNT(*) FROM schema_check sc WHERE sc.submission_id = sub.submission_id AND sc.passed = FALSE) failed,
      (SELECT decision FROM review rv WHERE rv.submission_id = sub.submission_id ORDER BY reviewed_at DESC LIMIT 1) decision,
      (SELECT reason FROM review rv WHERE rv.submission_id = sub.submission_id ORDER BY reviewed_at DESC LIMIT 1) reason
    FROM submission sub JOIN scenario_version sv ON sv.scenario_version_id = sub.scenario_version_id ${where} ORDER BY sub.submitted_at DESC`, args);
  const withChecks = async (rows: any[]) => {
    const ids = rows.map((x) => x.submission_id);
    const checks = ids.length ? await db.q(`SELECT * FROM schema_check WHERE submission_id IN (${ids.map(() => '?').join(',')})`, ids) : [];
    return rows.map((x) => ({ ...x, title: ctx.term(x.game_title_key), checks: checks.filter((c) => c.submission_id === x.submission_id) }));
  };

  app.get('/submissions', w, async (req) => withChecks(await list('WHERE sub.submitted_by = ?', [req.user!.id])));

  app.post('/submissions', w, async (req) => {
    const b = body<{ yaml: string; file_name?: string }>(req);
    if (!b.yaml || b.yaml.length > 200_000) throw new AppError(400, 'BAD_REQUEST', 'YAML 원고를 붙여 넣으세요(200KB 이하)');
    const { scene, checks } = checkScene(b.yaml);
    let parsed: any = {};
    try { parsed = (await import('yaml')).parse(b.yaml) ?? {}; } catch { /* 형식 검사에서 이미 실패 */ }
    const gk = String(parsed.game_title_key ?? 'game.unknown').slice(0, 64);
    const deg = [1, 2, 3].includes(parsed.degree) ? parsed.degree : 1;
    const vl = String(parsed.version_label ?? `draft-${Date.now()}`).slice(0, 32);
    const gv = await db.one('SELECT glossary_version_id FROM glossary_version WHERE version_label = ?', [ctx.glossaryCurrent]);
    const id = await db.tx(async (t) => {
      const ex = await t.one('SELECT scenario_version_id, status FROM scenario_version WHERE game_title_key = ? AND degree = ? AND version_label = ?', [gk, deg, vl]);
      if (ex && ex.status === 'approved') throw new AppError(409, 'DUPLICATE', '이미 승인된 판본입니다. version_label 을 올려 주세요');
      const svId = ex ? ex.scenario_version_id : (await t.exec("INSERT INTO scenario_version (game_title_key, degree, version_label, glossary_version_id, author_alias, status) VALUES (?,?,?,?,?,'draft')",
        [gk, deg, vl, gv.glossary_version_id, req.user!.display_name])).insertId;
      const sub = (await t.exec('INSERT INTO submission (scenario_version_id, submitted_at, submitted_by, file_name) VALUES (?, NOW(), ?, ?)', [svId, req.user!.id, (b.file_name ?? `${gk}_${deg}.yaml`).slice(0, 200)])).insertId;
      for (const c of checks) await t.exec('INSERT INTO schema_check (submission_id, field_name, passed, message) VALUES (?,?,?,?)', [sub, c.field, c.passed, c.message]);
      return sub;
    });
    if (!scene) await openGate(db, 'G6', 'submission', id);
    await audit(db, req, 'scene.submit', `submission:${id}`);
    return { submission_id: id, passed: !!scene, checks };
  });

  app.post('/submissions/:id/review-request', w, async (req) => {
    const id = intParam((req.params as any).id);
    const b = body<{ checklist: string[]; source: string }>(req);
    const sub = await db.one('SELECT * FROM submission WHERE submission_id = ?', [id]);
    if (!sub || sub.submitted_by !== req.user!.id) throw new AppError(404, 'NOT_FOUND', '본인 제출만 감수를 요청할 수 있습니다');
    const bad = await db.one('SELECT COUNT(*) n FROM schema_check WHERE submission_id = ? AND passed = FALSE', [id]);
    if (bad.n) throw gateError('G6');
    if (!Array.isArray(b.checklist) || b.checklist.length < 4 || !b.source?.trim()) throw new AppError(400, 'BAD_REQUEST', '자기 점검 4항과 출처를 채워 주세요');
    await db.exec('UPDATE submission SET checklist = ?, source_note = ?, review_requested_at = NOW() WHERE submission_id = ?', [b.checklist.join(' / ').slice(0, 1000), b.source.trim().slice(0, 500), id]);
    await db.exec("UPDATE scenario_version sv JOIN submission s ON s.scenario_version_id = sv.scenario_version_id SET sv.status = 'in_review' WHERE s.submission_id = ? AND sv.status = 'draft'", [id]);
    return { ok: true };
  });

  app.get('/reviews/queue', r, async () => withChecks(await list('', [])));

  app.post('/reviews/:submission_id', r, async (req) => {
    const id = intParam((req.params as any).submission_id, 'submission_id');
    const b = body<{ no_deg3_depiction: boolean; no_luring_line: boolean; culture: boolean; source: boolean; decision: 'approved' | 'rejected'; reason?: string }>(req);
    const sub = await db.one('SELECT * FROM submission WHERE submission_id = ?', [id]);
    if (!sub) throw new AppError(404, 'NOT_FOUND', '제출이 없습니다');
    if (b.decision === 'approved' && !sub.review_requested_at) throw new AppError(409, 'NOT_REQUESTED', '감수 요청 전인 제출입니다');
    const all = !!(b.no_deg3_depiction && b.no_luring_line && b.culture && b.source);
    if (b.decision === 'approved' && !all) throw gateError('G7');
    if (b.decision === 'rejected' && !b.reason?.trim()) throw new AppError(400, 'REASON_REQUIRED', '반려 사유를 적어 주세요');
    await db.tx(async (t) => {
      await t.exec(`INSERT INTO review (submission_id, reviewer_alias, chk_no_deg3_depiction, chk_no_luring_line, chk_culture, chk_source, decision, reason, reviewed_at)
        VALUES (?,?,?,?,?,?,?,?,NOW())`, [id, req.user!.username, !!b.no_deg3_depiction, !!b.no_luring_line, !!b.culture, !!b.source, b.decision, b.reason?.trim() || null]);
      await t.exec(`UPDATE scenario_version SET status = ?, bundle_version = ? WHERE scenario_version_id = ?`,
        [b.decision, b.decision === 'approved' ? `bundle-${new Date().getFullYear()}.next` : null, sub.scenario_version_id]);
    });
    if (b.decision === 'approved') await releaseGates(db, 'G7', 'submission', id, req.user!.role);
    await audit(db, req, `scene.${b.decision}`, `submission:${id}${sub.submitted_by === req.user!.id ? ' (본인 제출)' : ''}`);
    return { ok: true };
  });
}
