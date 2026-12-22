// 메인 대시보드(FR-001·002) — 누구나, 개인 단위 수치 없음. 지표 8종(IMPL §4 KPI)
import type { FastifyInstance } from 'fastify';
import type { Ctx } from '../app.js';
import { GATES } from '../shared/gates.js';

const POLICY_KEYS = ['judge_confidence_min', 'agreement_min', 'sample_size_min', 'group_min_size', 'withdraw_deadline_days', 'retention_days', 'spec_memory_min_mb', 'spec_speed_min', 'llm_timeout_ms', 'contact_confirm_days'];

export function registerDashboard(app: FastifyInstance, ctx: Ctx) {
  const db = ctx.db;
  app.get('/dashboard', async () => {
    const one = (sql: string, a: unknown[] = []) => db.one(sql, a);
    const pkg = await one("SELECT package_version, applied_at FROM package_apply ORDER BY applied_at DESC LIMIT 1");
    const judge = await one("SELECT model_name, prompt_label, approved_at, (SELECT agreement_rate FROM agreement_run ar WHERE ar.model_prompt_version_id = m.model_prompt_version_id AND ar.passed ORDER BY run_at DESC LIMIT 1) rate FROM model_prompt_version m WHERE status='approved' ORDER BY approved_at DESC LIMIT 1");
    const modes = await db.q('SELECT free_input_allowed, COUNT(*) n FROM install_profile GROUP BY free_input_allowed');
    const gates = await db.q('SELECT gate_code, COUNT(*) n FROM v_gate_open GROUP BY gate_code ORDER BY gate_code');
    const sess = await one(`SELECT COUNT(*) total, SUM(ended_at IS NULL AND started_at IS NOT NULL) active, SUM(end_kind='escaped') \`escaped\`, SUM(end_kind='game_end') game_end,
        SUM(end_kind='stopped_g1') stopped, SUM(end_kind='abandoned') abandoned, SUM(started_at >= NOW() - INTERVAL 7 DAY) week FROM session`);
    const review = await one(`SELECT SUM(sv.status='in_review') in_review, SUM(sv.status='approved') approved, SUM(sv.status='draft') draft, SUM(sv.status='rejected') rejected FROM scenario_version sv`);
    const contact = await one(`SELECT COUNT(DISTINCT i.institution_id) inst, COUNT(DISTINCT hc.institution_id) with_contact,
        SUM(hc.confirmed_at < NOW() - INTERVAL 180 DAY) stale FROM institution i LEFT JOIN help_contact hc ON hc.institution_id = i.institution_id`);
    const pol = await db.q(`SELECT policy_key, policy_value FROM policy_setting WHERE policy_key IN (${POLICY_KEYS.map(() => '?').join(',')})`, POLICY_KEYS);
    const unset = POLICY_KEYS.filter((k) => { const r = pol.find((p) => p.policy_key === k); return !r || r.policy_value == null; });
    const weekly = await db.q(`SELECT DATE_FORMAT(started_at, '%m-%d') d, COUNT(*) n FROM session WHERE started_at >= CURDATE() - INTERVAL 13 DAY GROUP BY DATE(started_at), d ORDER BY DATE(started_at)`);
    const games = await db.q(`SELECT sv.game_title_key, COUNT(s.session_id) n, SUM(s.end_kind='escaped') \`escaped\` FROM scenario_version sv LEFT JOIN session s ON s.scenario_version_id = sv.scenario_version_id AND s.end_kind IN ('escaped','game_end')
      WHERE sv.status='approved' GROUP BY sv.game_title_key ORDER BY sv.game_title_key`);
    return {
      service: { name: 'Life Games People Play', subtitle: '생활게임(심리게임) 알아차림 실습 시뮬레이터', notice: ctx.term('notice.not_therapy'), metric_limit: ctx.term('notice.metric_limit') },
      kpi: {
        version: { package: pkg?.package_version ?? null, applied_at: pkg?.applied_at ?? null, glossary: ctx.glossaryCurrent, crisis_rules: ctx.crisis.rule_version },
        mode: { mixed: Number(modes.find((m) => m.free_input_allowed)?.n ?? 0), choice_only: Number(modes.find((m) => !m.free_input_allowed)?.n ?? 0) },
        model: judge ? { name: judge.model_name, prompt: judge.prompt_label, agreement_rate: judge.rate } : null,
        gates: gates.map((g) => ({ code: g.gate_code, n: Number(g.n), name: (GATES as any)[g.gate_code].name })),
        sessions: Object.fromEntries(Object.entries(sess).map(([k, v]) => [k, Number(v ?? 0)])),
        review: Object.fromEntries(Object.entries(review).map(([k, v]) => [k, Number(v ?? 0)])),
        contact: { institutions: Number(contact.inst), with_contact: Number(contact.with_contact), stale: Number(contact.stale ?? 0) },
        policy: { total: POLICY_KEYS.length, unset },
      },
      weekly, games: games.map((g) => ({ title: ctx.term(g.game_title_key), n: Number(g.n), escaped: Number(g.escaped ?? 0) })),
    };
  });
}
