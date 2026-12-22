// UC_10 기관 집단 통계 (S6) — 개인 단위 없음, 작은 집단 가림(G8)
import type { FastifyInstance } from 'fastify';
import type { Ctx } from '../app.js';
import { AppError } from '../errors.js';
import { requirePerm, audit } from '../auth/auth.js';
import { body, intParam, openGate, policy } from './common.js';

export function registerStats(app: FastifyInstance, ctx: Ctx) {
  const db = ctx.db;
  const v = { preHandler: requirePerm('stats.view') };

  async function groups(period?: string) {
    const min = await policy(db, 'group_min_size');
    const rows = await db.q(`SELECT ip.institution_id, i.display_name_masked institution, vm.input_mode, vm.judge_version_id, CONCAT(m.model_name,' · ',m.prompt_label) judge_version,
        COUNT(*) session_count, COUNT(DISTINCT vm.learner_id) learner_count, AVG(vm.capture_rate) capture_rate, AVG(vm.escaped_flag) escape_rate
      FROM v_session_metric vm JOIN session s ON s.session_id = vm.session_id JOIN learner l ON l.learner_id = vm.learner_id
      JOIN install_profile ip ON ip.install_profile_id = l.install_profile_id JOIN institution i ON i.institution_id = ip.institution_id
      JOIN model_prompt_version m ON m.model_prompt_version_id = vm.judge_version_id
      WHERE (? IS NULL OR DATE_FORMAT(s.started_at, '%Y-%m') = ?)
      GROUP BY ip.institution_id, i.display_name_masked, vm.input_mode, vm.judge_version_id, m.model_name, m.prompt_label ORDER BY ip.institution_id, vm.input_mode`, [period ?? null, period ?? null]);
    // 기준 NULL 이면 모두 가림(R12). 학습자 수가 기준보다 작으면 수치 가림
    return { group_min_size: min, rows: rows.map((r) => {
      const blocked = min == null || Number(r.learner_count) < min;
      return { ...r, learner_count: blocked ? null : r.learner_count, capture_rate: blocked ? null : r.capture_rate, escape_rate: blocked ? null : r.escape_rate, blocked };
    }) };
  }

  app.get('/stats/groups', v, async (req) => {
    const g = await groups((req.query as any).period || undefined);
    const by = await db.q(`SELECT sv.game_title_key, sv.degree, COUNT(*) n, SUM(s.end_kind='escaped') \`escaped\`, SUM(s.end_kind='game_end') game_end,
        SUM(s.end_kind='abandoned') abandoned FROM session s JOIN scenario_version sv ON sv.scenario_version_id = s.scenario_version_id
      WHERE s.end_kind IN ('escaped','game_end','abandoned') GROUP BY sv.game_title_key, sv.degree ORDER BY sv.game_title_key, sv.degree`);
    const min = g.group_min_size;
    return { ...g, by_scene: by.map((x) => ({ ...x, title: ctx.term(x.game_title_key), blocked: min == null || Number(x.n) < min })),
      metric_limit: ctx.term('notice.metric_limit'),
      reports: await db.q(`SELECT gr.*, i.display_name_masked institution FROM group_report gr JOIN institution i ON i.institution_id = gr.institution_id ORDER BY reported_at DESC`),
      opinions: await db.q(`SELECT o.opinion_id, o.period_label, o.body, o.written_at, i.display_name_masked institution FROM class_opinion o JOIN institution i ON i.institution_id = o.institution_id ORDER BY written_at DESC LIMIT 30`) };
  });

  // 개인별 통계는 제공하지 않는다(FR-100, T-27)
  app.get('/stats/learners/:id', v, async () => { throw new AppError(404, 'NOT_PROVIDED', '개인 단위 통계는 제공하지 않습니다'); });

  app.post('/stats/opinions', { preHandler: requirePerm('stats.opinion') }, async (req) => {
    const b = body<{ institution_id: number; period_label: string; body: string }>(req);
    if (!b.body?.trim() || !b.period_label?.trim()) throw new AppError(400, 'BAD_REQUEST', '기간과 의견을 입력하세요');
    await db.exec('INSERT INTO class_opinion (institution_id, period_label, body, written_by) VALUES (?,?,?,?)', [intParam(b.institution_id, 'institution_id'), b.period_label.trim().slice(0, 32), b.body.trim().slice(0, 1000), req.user!.id]);
    return { ok: true };
  });

  app.post('/group-reports', { preHandler: requirePerm('report.create') }, async (req) => {
    const b = body<{ period_label: string }>(req);
    const period = String(b.period_label ?? '').trim();
    if (!/^\d{4}-\d{2}$/.test(period)) throw new AppError(400, 'BAD_REQUEST', '기간은 YYYY-MM 형식');
    const g = await groups(period);
    const ok = g.rows.filter((r) => !r.blocked);
    if (!ok.length) {
      for (const r of g.rows) await openGate(db, 'G8', 'institution', r.institution_id);
      throw new AppError(423, 'GATE_G8', '집단이 작아 보고할 수 있는 묶음이 없습니다', { gate: 'G8' });
    }
    for (const r of ok) await db.exec(`INSERT INTO group_report (institution_id, period_label, input_mode, judge_version_id, session_count, capture_rate, escape_rate, reported_at)
      VALUES (?,?,?,?,?,?,?,NOW()) ON DUPLICATE KEY UPDATE session_count = VALUES(session_count), capture_rate = VALUES(capture_rate), escape_rate = VALUES(escape_rate), reported_at = NOW()`,
      [r.institution_id, period, r.input_mode, r.judge_version_id, r.session_count, r.capture_rate == null ? null : Number(r.capture_rate).toFixed(4), Number(r.escape_rate).toFixed(4)]);
    await audit(db, req, 'report.create', period);
    return { saved: ok.length, blocked: g.rows.length - ok.length };
  });

  // 토론 묶음(FR-133) — 장면 단위, 개인 기록 없음
  app.get('/teaching/discussions', v, async () => [...ctx.scenes.values()].map((s) => ({
    title: ctx.term(s.game_title_key), degree: s.degree, version: s.version_label, setting: s.setting, summary: s.debrief.summary, escape_model: s.debrief.escape_model, discussion: s.debrief.discussion ?? [],
  })));

  app.post('/stats/regroup-request', { preHandler: requirePerm('report.create') }, async (req) => {
    await audit(db, req, 'stats.regroup_request', String(body(req).note ?? '').slice(0, 90));
    return { ok: true, to: 'operator' };
  });
}
