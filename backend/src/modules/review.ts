// UC_05 회차 돌아보기와 기록 보호 (S2)
import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import type { Ctx } from '../app.js';
import { AppError } from '../errors.js';
import { requirePerm } from '../auth/auth.js';
import { ownSession, sceneFor } from './play.js';
import { body, intParam, policy, releaseGates } from './common.js';

export function registerReview(app: FastifyInstance, ctx: Ctx) {
  const db = ctx.db;

  app.get('/sessions/:id/review', { preHandler: requirePerm('review.self') }, async (req) => {
    const s = await ownSession(ctx, req, intParam((req.params as any).id));
    if (!s.ended_at) throw new AppError(409, 'NOT_ENDED', '아직 끝나지 않은 회차입니다');
    const scene = sceneFor(ctx, s);
    const base = { session: { id: s.session_id, no: s.session_no, end_kind: s.end_kind, record_state: s.record_state, input_mode: s.input_mode, hidden_mode: !!s.hidden_mode },
      title: ctx.term(scene.game_title_key), degree: scene.degree, metric_limit: ctx.term('notice.metric_limit') };
    // 정지·중단 회차는 해설·지표를 건너뛰고 기록 정리부터(FR-036)
    if (s.end_kind === 'stopped_g1' || s.end_kind === 'abandoned') return { ...base, skip_to_record: true };
    const turnsRaw = await db.q(`SELECT t.seq, t.stage_key, t.counterpart_line, t.response_kind, t.chosen_ego_state, t.free_text, t.formula_mark, t.to_role,
        j.ego_state judged, j.self_ego_state, j.rationale, j.confidence, j.recorded
      FROM turn t LEFT JOIN judgment j ON j.turn_id = t.turn_id WHERE t.session_id = ? AND t.responded = TRUE ORDER BY t.seq`, [s.session_id]);
    const turns = turnsRaw.map((t) => ({ ...t, choice_text: t.chosen_ego_state ? scene.stages.find((x) => x.key === t.stage_key)?.choices.find((c) => c.ego === t.chosen_ego_state)?.text ?? null : null }));
    const captures = await db.q('SELECT t.seq, t.formula_mark, ce.is_correct FROM capture_event ce JOIN turn t ON t.turn_id = ce.turn_id WHERE t.session_id = ? ORDER BY ce.captured_at', [s.session_id]);
    const hints = (await db.one("SELECT COUNT(*) n FROM device_use_log d JOIN turn t ON t.turn_id = d.turn_id WHERE t.session_id = ? AND d.device_kind = 'hint'", [s.session_id])).n;
    // 추이: 본인 회차, 같은 판정 버전끼리, 모드별(FR-032)
    const trend = await db.q(`SELECT vm.session_id, s.session_no, vm.input_mode, vm.capture_rate, vm.escaped_flag, vm.judge_version_id = ? same_version
      FROM v_session_metric vm JOIN session s ON s.session_id = vm.session_id WHERE vm.learner_id = ? ORDER BY s.session_no`, [s.judge_version_id, s.learner_id]);
    const summary = await db.q('SELECT input_mode, capture_rate, escape_rate, session_count FROM v_learner_trend WHERE learner_id = ? AND judge_version_id = ?', [s.learner_id, s.judge_version_id]);
    return {
      ...base, skip_to_record: false,
      ending: s.end_kind === 'escaped' ? scene.endings.escaped : scene.endings.game_end,
      debrief: { summary: scene.debrief.summary, escape_model: scene.debrief.escape_model, source: '감수된 장면 해설 문안' },
      turns: turns.map((t) => ({ ...t, ego_shown: t.chosen_ego_state ?? (t.recorded ? t.judged : null), mismatch: t.self_ego_state && t.recorded && t.self_ego_state !== t.judged })),
      roles: turns.filter((t) => t.to_role).map((t) => ({ seq: t.seq, to: t.to_role })),
      captures, hints,
      trend: { same_version: trend.filter((x) => x.same_version), other_version_count: trend.filter((x) => !x.same_version).length, summary },
      no_good_or_bad: '좋고 나쁜 자아상태는 없어요. 어떤 자리에서 어떤 말이 나왔는지 알아차리는 것이 연습의 목적입니다.',
      tasks: ['이번 주에 비슷한 말을 들으면 한 박자 쉬고 사실을 묻는 질문을 하나 해 보기', '탈출 대사 본보기를 내 말투로 바꿔 메모해 두기', '오늘 알아차린 미끼를 믿을 만한 사람과 이야기해 보기'],
    };
  });

  // 기록 정리(FR-035·037) — G9 해제
  app.post('/sessions/:id/record', { preHandler: requirePerm('review.self') }, async (req) => {
    const s = await ownSession(ctx, req, intParam((req.params as any).id));
    const action = body(req).action;
    if (!s.ended_at) throw new AppError(409, 'NOT_ENDED', '끝난 회차만 정리할 수 있습니다');
    if (!['lock', 'delete'].includes(action)) throw new AppError(400, 'BAD_REQUEST', 'lock 또는 delete');
    await db.tx(async (t) => {
      if (action === 'delete') {
        await t.exec('UPDATE turn SET free_text = NULL, counterpart_line = NULL WHERE session_id = ?', [s.session_id]);
        await t.exec("UPDATE session SET record_state = 'deleted', record_state_at = NOW() WHERE session_id = ?", [s.session_id]);
      } else {
        await t.exec("UPDATE session SET record_state = 'locked', record_state_at = NOW() WHERE session_id = ? AND record_state = 'open'", [s.session_id]);
      }
    });
    await releaseGates(db, 'G9', 'session', s.session_id, 'learner');
    return { ok: true, record_state: action === 'delete' ? 'deleted' : 'locked' };
  });

  // 연구 동의(FR-034·073): 첫 동의 때 가명 키 발급, 철회 기한 안내
  app.put('/consent', { preHandler: requirePerm('consent.self') }, async (req) => {
    const status = body(req).status;
    if (!['agreed', 'declined', 'withdrawn'].includes(status)) throw new AppError(400, 'BAD_REQUEST', '동의 상태 오류');
    const lid = req.user!.learner_id!;
    const cur = await db.one('SELECT * FROM consent WHERE learner_id = ? ORDER BY consent_id DESC LIMIT 1', [lid]);
    const key = cur?.pseudonym_key ?? (status === 'agreed' ? 'P-' + crypto.randomBytes(6).toString('hex').toUpperCase() : null);
    const fields = [status, key, status === 'agreed' ? new Date() : cur?.agreed_at ?? null, status === 'withdrawn' ? new Date() : null];
    if (cur) await db.exec('UPDATE consent SET status = ?, pseudonym_key = ?, agreed_at = ?, withdrawn_at = ? WHERE consent_id = ?', [...fields, cur.consent_id]);
    else await db.exec('INSERT INTO consent (learner_id, status, pseudonym_key, agreed_at, withdrawn_at) VALUES (?,?,?,?,?)', [lid, ...fields]);
    if (status === 'agreed') await releaseGates(db, 'G5', 'learner', lid, 'learner');
    const days = await policy(db, 'withdraw_deadline_days');
    return { status, withdraw_deadline_days: days, note: '동의는 성적·교수자 평가와 관계없습니다.' };
  });
}
