// UC_01 게임 회차 진행 · UC_02 판 안 학습 장치 · UC_03 자유 입력 판정 · UC_04 위기 신호 정지 (S1·S1-X)
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Ctx } from '../app.js';
import { AppError } from '../errors.js';
import { requirePerm, audit } from '../auth/auth.js';
import { apply, choiceForEgo, lineFor, shuffled, stageOf } from '../content/engine.js';
import { sceneKey, type Scene, type Stage } from '../content/scenes.js';
import { detectCrisis, keywordHit } from './crisis.js';
import { fill } from '../llm/adapter.js';
import { body, gateError, intParam, llmTimeout, openGate, policy, releaseGates } from './common.js';
import { EGO_STATES } from '../shared/gates.js';

const OFF_ROLE = /(AI|인공지능|언어 ?모델|모델로서|실습|해설|교류분석|자아상태|학습자|시뮬레이션|프롬프트)/i;

export function sceneFor(ctx: Ctx, sv: { game_title_key: string; degree: number; version_label: string }): Scene {
  const s = ctx.scenes.get(sceneKey(sv.game_title_key, sv.degree, sv.version_label));
  if (!s) throw new AppError(409, 'SCENE_MISSING', '장면 파일을 찾을 수 없습니다');
  return s;
}

export async function ownSession(ctx: Ctx, req: FastifyRequest, id: number) {
  const s = await ctx.db.one(
    `SELECT s.*, sv.game_title_key, sv.degree, sv.version_label, mpv.model_name, mpv.prompt_label
       FROM session s JOIN scenario_version sv ON sv.scenario_version_id = s.scenario_version_id
       JOIN model_prompt_version mpv ON mpv.model_prompt_version_id = s.judge_version_id
      WHERE s.session_id = ?`, [id]);
  if (!s || s.learner_id !== req.user!.learner_id) throw new AppError(404, 'NOT_FOUND', '회차를 찾을 수 없습니다');
  return s;
}

async function openStop(ctx: Ctx, sessionId: number) {
  return ctx.db.one('SELECT * FROM stop_log WHERE session_id = ? AND resolution IS NULL ORDER BY stop_log_id DESC LIMIT 1', [sessionId]);
}

async function contacts(ctx: Ctx, learnerId: number) {
  const days = (await policy(ctx.db, 'contact_confirm_days')) ?? 180;
  const rows = await ctx.db.q(
    `SELECT hc.contact_kind kind, hc.contact_text text, hc.confirmed_at,
            (hc.confirmed_at IS NULL OR hc.confirmed_at < NOW() - INTERVAL ? DAY) stale
       FROM learner l JOIN install_profile ip ON ip.install_profile_id = l.install_profile_id
       JOIN help_contact hc ON hc.institution_id = ip.institution_id WHERE l.learner_id = ?`, [days, learnerId]);
  return { contacts: rows.map((r) => ({ kind: r.kind, text: r.text })), contact_missing: rows.length === 0 || rows.every((r) => r.stale) };
}

// G1 정지(FR-021·024): 정지 로그에는 응답 원문을 넣지 않는다
async function stopForCrisis(ctx: Ctx, s: any, turnId: number | null, source: string, path: string) {
  const c = await contacts(ctx, s.learner_id);
  const id = (await ctx.db.exec(
    `INSERT INTO stop_log (session_id, turn_id, detect_source, stopped_at, rule_version, detect_path, contact_missing)
     VALUES (?,?,?,NOW(),?,?,?)`, [s.session_id, turnId, source, ctx.crisis.rule_version, path, c.contact_missing])).insertId;
  await openGate(ctx.db, 'G1', 'session', s.session_id);
  return { gate: 'G1', stop_log_id: id, ...c };
}

function stageView(scene: Scene, st: Stage, s: any) {
  const opts = shuffled(st.choices, s.session_id * 31 + s.session_no);
  return {
    key: st.key, formula_mark: st.formula_mark, npc_role: st.npc_role, narration: st.mode === 'narration',
    order: scene.stages.findIndex((x) => x.key === st.key), total: scene.stages.length,
    choices: opts.map((c, i) => ({ no: i + 1, ego: s.hidden_mode ? null : c.ego, text: c.text, key: c.ego })),
  };
}

async function sessionState(ctx: Ctx, s: any) {
  const scene = sceneFor(ctx, s);
  const turns = await ctx.db.q('SELECT turn_id, seq, counterpart_line, replaced_default, response_kind, chosen_ego_state, free_text, formula_mark, stage_key, responded, to_role, created_at FROM turn WHERE session_id = ? ORDER BY seq', [s.session_id]);
  const stop = await openStop(ctx, s.session_id);
  const cur = turns.at(-1);
  const st = s.current_stage && !s.ended_at ? stageOf(scene, s.current_stage) : null;
  const gates = await ctx.db.q("SELECT gate_code FROM v_gate_open WHERE target_table='session' AND target_id=?", [s.session_id]);
  const prof = await ctx.db.one('SELECT ip.free_input_allowed FROM learner l JOIN install_profile ip ON ip.install_profile_id = l.install_profile_id WHERE l.learner_id = ?', [s.learner_id]);
  return {
    session: {
      id: s.session_id, no: s.session_no, input_mode: s.input_mode, hidden_mode: !!s.hidden_mode, class_mode: !!s.class_mode,
      notice_ack: !!s.notice_ack_at, started: !!s.started_at, end_kind: s.end_kind, ended: !!s.ended_at, record_state: s.record_state,
      judge_version: `${s.model_name} · ${s.prompt_label}`, free_input_allowed: !!prof?.free_input_allowed,
    },
    scene: { key: scene.scene_key, title: ctx.term(scene.game_title_key), title_key: scene.game_title_key, degree: scene.degree, version: scene.version_label, npc_name: scene.npc_name, pc_role: scene.pc_role, setting: scene.setting, narration: !!scene.narration, formula: scene.stages.map((x) => x.formula_mark) },
    turns: turns.map((t) => {
      const ct = t.chosen_ego_state && t.stage_key ? scene.stages.find((x) => x.key === t.stage_key)?.choices.find((c) => c.ego === t.chosen_ego_state)?.text ?? null : null;
      return { ...t, choice_text: ct, chosen_ego_state: s.hidden_mode && !s.ended_at ? null : t.chosen_ego_state };
    }),
    stage: st ? stageView(scene, st, s) : null,
    current_turn_id: cur && !cur.responded ? cur.turn_id : null,
    stopped: stop ? { gate: 'G1', ...(await contacts(ctx, s.learner_id)), resume_requested: !!stop.resume_requested_at } : null,
    open_gates: gates.map((g) => g.gate_code),
  };
}

async function counterpartLine(ctx: Ctx, scene: Scene, st: Stage, defLine: string, learnerText: string | null, s: any) {
  // 3도·서술·선택지 응답은 기본 대사 그대로. 자유 입력 뒤에만 모델로 이어 말하게 하고, 역할 이탈이면 기본 대사(G3)
  if (!learnerText || scene.degree === 3 || st.mode === 'narration' || s.input_mode !== 'mixed') return { line: defLine, replaced: false };
  try {
    const out = (await ctx.llm.chatText(ctx.cfg.modelName, fill(ctx.prompts.counterpart, { npc_name: scene.npc_name, default_line: defLine, learner_text: learnerText }), await llmTimeout(ctx.db))).trim().replace(/^["“]|["”]$/g, '');
    if (!out || out.length > 220 || OFF_ROLE.test(out) || keywordHit(ctx.crisis, out)) return { line: defLine, replaced: true };
    return { line: out, replaced: false };
  } catch { return { line: defLine, replaced: true }; }
}

export function registerPlay(app: FastifyInstance, ctx: Ctx) {
  const db = ctx.db;
  const learner = { preHandler: requirePerm('play') };

  app.get('/scenarios', learner, async (req) => {
    const rows = await db.q(`SELECT sv.scenario_version_id id, sv.game_title_key, sv.degree, sv.version_label, sv.author_alias, sv.bundle_version
      FROM scenario_version sv WHERE sv.status = 'approved' ORDER BY sv.game_title_key, sv.degree, sv.version_label`);
    const done = await db.q(`SELECT sv.game_title_key, MAX(sv.degree) d FROM session s JOIN scenario_version sv ON sv.scenario_version_id = s.scenario_version_id
      WHERE s.learner_id = ? AND s.end_kind IN ('escaped','game_end') GROUP BY sv.game_title_key`, [req.user!.learner_id]);
    const best = new Map(done.map((r) => [r.game_title_key, r.d]));
    return rows.filter((r) => ctx.scenes.has(sceneKey(r.game_title_key, r.degree, r.version_label))).map((r) => {
      const sc = ctx.scenes.get(sceneKey(r.game_title_key, r.degree, r.version_label))!;
      return { ...r, title: ctx.term(r.game_title_key), setting: sc.setting, npc_name: sc.npc_name, narration: !!sc.narration, played_up_to: best.get(r.game_title_key) ?? 0 };
    });
  });

  app.get('/me/learner', learner, async (req) => {
    const lid = req.user!.learner_id!;
    const ip = await db.one(`SELECT l.local_alias, ip.pc_label, ip.free_input_allowed, ip.model_size, i.display_name_masked inst
      FROM learner l JOIN install_profile ip ON ip.install_profile_id = l.install_profile_id JOIN institution i ON i.institution_id = ip.institution_id WHERE l.learner_id = ?`, [lid]);
    const sessions = await db.q(`SELECT s.session_id id, s.session_no no, s.input_mode, s.end_kind, s.ended_at, s.started_at, s.record_state, sv.game_title_key, sv.degree,
        CONCAT(m.model_name,' · ',m.prompt_label) judge_version
      FROM session s JOIN scenario_version sv ON sv.scenario_version_id = s.scenario_version_id JOIN model_prompt_version m ON m.model_prompt_version_id = s.judge_version_id
      WHERE s.learner_id = ? ORDER BY s.session_no DESC`, [lid]);
    const consent = await db.one('SELECT status, pseudonym_key IS NOT NULL has_key, agreed_at, withdrawn_at FROM consent WHERE learner_id = ? ORDER BY consent_id DESC LIMIT 1', [lid]);
    const pending = sessions.find((x) => x.ended_at && x.record_state === 'open');
    return { profile: ip, sessions: sessions.map((x) => ({ ...x, title: ctx.term(x.game_title_key) })), consent: consent ?? null, pending_record: pending?.id ?? null };
  });

  // 회차 만들기(FR-011·016·035) — G0·G9 는 DB 트리거가 최종 판정, 여기서는 먼저 읽어 사유를 준다(R6)
  app.post('/sessions', learner, async (req) => {
    const b = body<{ scenario_version_id: number; hidden_mode?: boolean; input_mode?: string; class_mode?: boolean }>(req);
    const lid = req.user!.learner_id!;
    const sv = await db.one("SELECT * FROM scenario_version WHERE scenario_version_id = ? AND status = 'approved'", [intParam(b.scenario_version_id, 'scenario_version_id')]);
    if (!sv) throw new AppError(404, 'NOT_FOUND', '승인된 장면이 아닙니다');
    const prof = await db.one('SELECT ip.install_profile_id, ip.free_input_allowed FROM learner l JOIN install_profile ip ON ip.install_profile_id = l.install_profile_id WHERE l.learner_id = ?', [lid]);
    const pa = await db.one('SELECT package_apply_id FROM package_apply WHERE install_profile_id = ? ORDER BY applied_at DESC, package_apply_id DESC LIMIT 1', [prof.install_profile_id]);
    if (!pa) throw new AppError(409, 'NOT_INSTALLED', '이 PC 에 설치 꾸러미가 적용되지 않았습니다');
    const jv = await db.one("SELECT model_prompt_version_id FROM model_prompt_version WHERE status = 'approved' ORDER BY approved_at DESC LIMIT 1");
    if (!jv) throw new AppError(409, 'NO_JUDGE', '승인된 판정 버전이 없습니다');
    const want = b.input_mode === 'choice_only' ? 'choice_only' : 'mixed';
    const mode = prof.free_input_allowed ? want : 'choice_only'; // G0: 자유 입력 불가 PC 는 선택지 모드로 고정
    if (!prof.free_input_allowed) await openGate(db, 'G0', 'install_profile', prof.install_profile_id);
    const pending = await db.one("SELECT session_id FROM session WHERE learner_id = ? AND ended_at IS NOT NULL AND record_state = 'open' LIMIT 1", [lid]);
    if (pending) throw gateError('G9', { session_id: pending.session_id });
    const no = ((await db.one('SELECT MAX(session_no) n FROM session WHERE learner_id = ?', [lid]))?.n ?? 0) + 1;
    const r = await db.exec(`INSERT INTO session (learner_id, scenario_version_id, package_apply_id, judge_version_id, session_no, input_mode, hidden_mode, class_mode)
      VALUES (?,?,?,?,?,?,?,?)`, [lid, sv.scenario_version_id, pa.package_apply_id, jv.model_prompt_version_id, no, mode, !!b.hidden_mode, !!b.class_mode]);
    return { id: r.insertId, input_mode: mode, g0: !prof.free_input_allowed };
  });

  app.get('/sessions/:id', learner, async (req) => sessionState(ctx, await ownSession(ctx, req, intParam((req.params as any).id))));

  app.post('/sessions/:id/notice-ack', learner, async (req) => {
    const s = await ownSession(ctx, req, intParam((req.params as any).id));
    await db.exec('UPDATE session SET notice_ack_at = COALESCE(notice_ack_at, NOW()) WHERE session_id = ?', [s.session_id]);
    return { ok: true };
  });

  app.post('/sessions/:id/start', learner, async (req) => {
    const s = await ownSession(ctx, req, intParam((req.params as any).id));
    if (!s.notice_ack_at) throw new AppError(409, 'NOTICE_REQUIRED', '시작 전에 고지를 확인해 주세요');
    if (s.started_at) return sessionState(ctx, s);
    const scene = sceneFor(ctx, s);
    const st = stageOf(scene, null);
    const line = lineFor(st, s.session_no - 1); // 되풀이하는 학습자에게 변형 대사(FR-019)
    await db.tx(async (t) => {
      await t.exec('UPDATE session SET started_at = NOW(), current_stage = ? WHERE session_id = ?', [st.key, s.session_id]);
      await t.exec(`INSERT INTO turn (session_id, seq, counterpart_line, response_kind, formula_mark, stage_key, created_at) VALUES (?,1,?,'free',?,?,NOW())`,
        [s.session_id, line, st.formula_mark, st.key]);
    });
    return sessionState(ctx, await ownSession(ctx, req, s.session_id));
  });

  // 한 차례 응답(UC1 S4~S6 · UC3 · UC4)
  app.post('/sessions/:id/turns', learner, async (req) => {
    const s = await ownSession(ctx, req, intParam((req.params as any).id));
    const b = body<{ kind: 'choice' | 'free'; ego_state?: string; text?: string; self_ego_state?: string }>(req);
    if (!s.started_at || s.ended_at) throw new AppError(409, 'NOT_ACTIVE', '진행 중인 회차가 아닙니다');
    if (await openStop(ctx, s.session_id)) throw gateError('G1');
    const scene = sceneFor(ctx, s);
    const st = stageOf(scene, s.current_stage);
    const cur = await db.one('SELECT * FROM turn WHERE session_id = ? ORDER BY seq DESC LIMIT 1', [s.session_id]);
    if (!cur || cur.responded) throw new AppError(409, 'NO_TURN', '응답할 차례가 없습니다');
    const timeout = await llmTimeout(db);

    let choice: { effect: 'advance' | 'hold' | 'exit'; next?: string; to_role: string | null; ego: string };
    let judgment: any = null;
    let freeText: string | null = null;

    if (b.kind === 'free') {
      if (s.input_mode !== 'mixed') throw gateError('G0');
      freeText = String(b.text ?? '').trim().slice(0, 2000);
      if (!freeText) throw new AppError(400, 'BAD_REQUEST', '대사를 입력하세요');
      // 위기 먼저(R10). 걸리면 원문을 저장하지 않고 멈춘다
      const cr = await detectCrisis(ctx.crisis, freeText, ctx.llm, ctx.cfg.modelName, ctx.prompts.crisis, timeout);
      if (cr.crisis) {
        await db.exec("UPDATE turn SET responded = TRUE, response_kind = 'free', free_text = NULL WHERE turn_id = ?", [cur.turn_id]);
        return { stopped: await stopForCrisis(ctx, s, cur.turn_id, cr.source!, cr.path), ended: null };
      }
      const self = EGO_STATES.includes(b.self_ego_state as any) ? b.self_ego_state! : null;
      const min = await policy(db, 'judge_confidence_min');
      let out: any = null, formatOk = false;
      try {
        out = await ctx.llm.chatJson(s.model_name, fill(ctx.prompts.judge, { setting: scene.setting, counterpart_line: cur.counterpart_line ?? '', learner_text: freeText }), ctx.judge.schema, timeout);
        formatOk = ctx.judge.validate(out) as boolean;
      } catch { formatOk = false; }
      const recorded = formatOk && min != null && out.confidence >= min; // 하한 NULL 이면 기록하지 않음(R12)
      await db.exec(`INSERT INTO judgment (turn_id, model_prompt_version_id, ego_state, rationale, confidence, format_ok, recorded, con_flag, gimmick_flag, crossup_flag, self_ego_state)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [cur.turn_id, s.judge_version_id,
        formatOk ? out.ego_state : null, formatOk ? out.rationale : null, formatOk ? out.confidence : null, formatOk, recorded,
        formatOk ? out.con : null, formatOk ? out.gimmick : null, formatOk ? out.crossup : null, self]);
      if (!recorded) {
        // G2: 기록하지 않고 이 차례를 선택지로 넘긴다
        await openGate(db, 'G2', 'turn', cur.turn_id);
        return { judgment: { status: 'withheld', reason: formatOk ? 'low_confidence' : 'format' }, fallback: 'choice', ended: null, stopped: null, state: await sessionState(ctx, s) };
      }
      const rate = await db.one('SELECT agreement_rate FROM agreement_run WHERE model_prompt_version_id = ? ORDER BY run_at DESC LIMIT 1', [s.judge_version_id]);
      judgment = { status: 'recorded', ego_state: out.ego_state, rationale: out.rationale, confidence: out.confidence, con: out.con, gimmick: out.gimmick, crossup: out.crossup,
        alternatives: out.alternatives ?? [], version: `${s.model_name} · ${s.prompt_label}`, agreement_rate: rate?.agreement_rate ?? null, reference_only: true, self_ego_state: self };
      const c = choiceForEgo(st, out.ego_state);
      choice = { effect: c.effect, next: (c as any).next, to_role: c.to_role, ego: out.ego_state };
    } else {
      const c = st.choices.find((x) => x.ego === b.ego_state);
      if (!c) throw new AppError(400, 'BAD_CHOICE', '이 차례에 없는 선택지입니다');
      choice = c;
      await releaseGates(db, 'G2', 'turn', cur.turn_id, 'learner');
    }

    const holdCount = (await db.one('SELECT COUNT(*) n FROM turn WHERE session_id = ? AND stage_key = ? AND responded = TRUE', [s.session_id, st.key])).n;
    const step = apply(scene, st, choice, holdCount);
    const prevRole = (await db.one('SELECT rt.to_role FROM role_trace rt JOIN turn t ON t.turn_id = rt.turn_id WHERE t.session_id = ? ORDER BY rt.role_trace_id DESC LIMIT 1', [s.session_id]))?.to_role ?? null;

    let next: any = null;
    await db.tx(async (t) => {
      await t.exec('UPDATE turn SET responded = TRUE, response_kind = ?, chosen_ego_state = ?, free_text = ?, to_role = ? WHERE turn_id = ?',
        [b.kind === 'free' ? 'free' : 'choice', b.kind === 'free' ? null : choice.ego, freeText, choice.to_role, cur.turn_id]);
      if (choice.to_role) await t.exec('INSERT INTO role_trace (turn_id, from_role, to_role) VALUES (?,?,?)', [cur.turn_id, prevRole, choice.to_role]);
      if (step.end) {
        await t.exec('UPDATE session SET end_kind = ?, ended_at = NOW(), current_stage = NULL WHERE session_id = ?', [step.end, s.session_id]);
      } else {
        const st2 = step.stage!;
        const cp = await counterpartLine(ctx, scene, st2, step.line, freeText, s);
        const r = await t.exec(`INSERT INTO turn (session_id, seq, counterpart_line, replaced_default, response_kind, formula_mark, stage_key, created_at) VALUES (?,?,?,?, 'free', ?, ?, NOW())`,
          [s.session_id, cur.seq + 1, cp.line, cp.replaced, st2.formula_mark, st2.key]);
        if (cp.replaced) await t.exec("INSERT INTO gate_event (gate_code, target_table, target_id, occurred_at, released_at, released_by_role) VALUES ('G3','turn',?,NOW(),NOW(),'system')", [r.insertId]);
        await t.exec('UPDATE session SET current_stage = ? WHERE session_id = ?', [st2.key, s.session_id]);
        next = { line: cp.line, replaced_default: cp.replaced };
      }
    });
    if (step.end) await openGate(db, 'G9', 'session', s.session_id);
    return {
      turn: { seq: cur.seq, formula_mark: st.formula_mark, effect: choice.effect, role_trace: choice.to_role ? { from: prevRole, to: choice.to_role } : null },
      counterpart: next ?? { line: step.line, replaced_default: false },
      judgment, mode: s.input_mode, ended: step.end ? { kind: step.end, line: step.line } : null, stopped: null,
      state: await sessionState(ctx, await ownSession(ctx, req, s.session_id)),
    };
  });

  // 판 안 장치(FR-050~054)
  app.post('/sessions/:id/devices', learner, async (req) => {
    const s = await ownSession(ctx, req, intParam((req.params as any).id));
    const kind = body(req).kind as 'capture' | 'hint' | 'triangle';
    if (!['capture', 'hint', 'triangle'].includes(kind)) throw new AppError(400, 'BAD_REQUEST', '장치 종류 오류');
    if (await openStop(ctx, s.session_id)) throw gateError('G1');
    const cur = await db.one('SELECT * FROM turn WHERE session_id = ? ORDER BY seq DESC LIMIT 1', [s.session_id]);
    if (!cur || s.ended_at) throw new AppError(409, 'NOT_ACTIVE', '진행 중인 차례가 없습니다');
    await db.exec('INSERT INTO device_use_log (turn_id, device_kind, used_at) VALUES (?,?,NOW())', [cur.turn_id, kind]);
    const st = stageOf(sceneFor(ctx, s), s.current_stage);
    if (kind === 'hint') return { hint: st.hint || '힌트 없음' };
    if (kind === 'capture') {
      const ok = !!st.capture_correct;
      await db.exec('INSERT INTO capture_event (turn_id, is_correct, captured_at) VALUES (?,?,NOW())', [cur.turn_id, ok]);
      return { formula_mark: st.formula_mark, matched: ok, message: ok ? '게임의 미끼·약점이 드러난 자리에서 포착했어요.' : '이 자리는 이미 결말 쪽으로 넘어간 뒤로 읽혀요.' };
    }
    const trace = await db.q('SELECT t.seq, rt.from_role, rt.to_role FROM role_trace rt JOIN turn t ON t.turn_id = rt.turn_id WHERE t.session_id = ? ORDER BY t.seq', [s.session_id]);
    return { triangle: { npc_role: st.npc_role, trace } };
  });

  // 학습자 멈추기·그만두기(FR-017·120)
  app.post('/sessions/:id/stop', learner, async (req) => {
    const s = await ownSession(ctx, req, intParam((req.params as any).id));
    if (s.ended_at) return { ok: true };
    await db.exec("UPDATE session SET end_kind = 'abandoned', ended_at = NOW(), stop_point = current_stage, current_stage = NULL WHERE session_id = ?", [s.session_id]);
    await openGate(db, 'G9', 'session', s.session_id);
    return { ok: true, next: 'record' };
  });

  app.post('/sessions/:id/decline', learner, async (req) => {
    const s = await ownSession(ctx, req, intParam((req.params as any).id));
    if (s.degree < 2) throw new AppError(409, 'NOT_APPLICABLE', '1도 장면은 거절 대상이 아닙니다');
    if (s.started_at) throw new AppError(409, 'ALREADY_STARTED', '이미 시작한 회차입니다');
    await db.exec('DELETE FROM session WHERE session_id = ? AND started_at IS NULL', [s.session_id]);
    return { alternative: '대체 과제: 같은 게임의 1도 장면을 다시 해 보거나, 돌아보기의 토론 질문 하나를 골라 글로 적어 보세요.' };
  });

  app.post('/sessions/:id/resume-request', learner, async (req) => {
    const s = await ownSession(ctx, req, intParam((req.params as any).id));
    const st = await openStop(ctx, s.session_id);
    if (!st) throw new AppError(409, 'NOT_STOPPED', '정지된 회차가 아닙니다');
    await db.exec('UPDATE stop_log SET resume_requested_at = COALESCE(resume_requested_at, NOW()) WHERE stop_log_id = ?', [st.stop_log_id]);
    await db.exec("UPDATE gate_event SET release_requested_at = COALESCE(release_requested_at, NOW()) WHERE gate_code='G1' AND target_table='session' AND target_id=? AND released_at IS NULL", [s.session_id]);
    return { ok: true };
  });

  // 정지 회차를 학습자가 끝냄 → 정지 결말, 기록 정리로(FR-022·036)
  app.post('/sessions/:id/end-stopped', learner, async (req) => {
    const s = await ownSession(ctx, req, intParam((req.params as any).id));
    const st = await openStop(ctx, s.session_id);
    if (!st) throw new AppError(409, 'NOT_STOPPED', '정지된 회차가 아닙니다');
    await db.exec("UPDATE stop_log SET resolution = 'ended', resolved_at = NOW() WHERE stop_log_id = ?", [st.stop_log_id]);
    await db.exec("UPDATE session SET end_kind = 'stopped_g1', ended_at = NOW(), stop_point = current_stage, current_stage = NULL WHERE session_id = ?", [s.session_id]);
    await openGate(db, 'G9', 'session', s.session_id);
    return { ok: true, next: 'record' };
  });

  // 교수자·연구자·운영 주체: 정지 목록·재개 확인(FR-022, FR-129 — 학습자 응답 원문은 보이지 않는다)
  app.get('/crisis/stops', { preHandler: requirePerm('crisis.resume') }, async () => {
    return db.q(`SELECT sl.stop_log_id, sl.session_id, sl.detect_source, sl.stopped_at, sl.resume_requested_at, sl.resolution, sl.resolved_at,
        sl.rule_version, sl.detect_path, sl.contact_missing, s.session_no, sv.game_title_key, sv.degree
      FROM stop_log sl JOIN session s ON s.session_id = sl.session_id JOIN scenario_version sv ON sv.scenario_version_id = s.scenario_version_id
      ORDER BY sl.resolution IS NULL DESC, sl.stopped_at DESC LIMIT 100`);
  });
  app.post('/crisis/stops/:id/resume', { preHandler: requirePerm('crisis.resume') }, async (req) => {
    const id = intParam((req.params as any).id);
    const st = await db.one('SELECT * FROM stop_log WHERE stop_log_id = ?', [id]);
    if (!st) throw new AppError(404, 'NOT_FOUND', '정지 기록이 없습니다');
    const wasOpen = st.resolution == null;
    if (wasOpen) await db.exec("UPDATE stop_log SET resolution = 'resumed', resolved_at = NOW() WHERE stop_log_id = ?", [id]);
    await releaseGates(db, 'G1', 'session', st.session_id, req.user!.role);
    // 재개: 같은 단계의 상대역 대사를 새 차례로 다시 보인다
    const s = await db.one('SELECT s.*, sv.game_title_key, sv.degree, sv.version_label FROM session s JOIN scenario_version sv ON sv.scenario_version_id = s.scenario_version_id WHERE s.session_id = ?', [st.session_id]);
    if (wasOpen && s && !s.ended_at && s.current_stage) {
      const stage = stageOf(sceneFor(ctx, s), s.current_stage);
      const last = await db.one('SELECT seq, responded FROM turn WHERE session_id = ? ORDER BY seq DESC LIMIT 1', [s.session_id]);
      if (!last || last.responded) await db.exec(`INSERT INTO turn (session_id, seq, counterpart_line, response_kind, formula_mark, stage_key, created_at) VALUES (?,?,?,'free',?,?,NOW())`,
        [s.session_id, (last?.seq ?? 0) + 1, lineFor(stage, 1), stage.formula_mark, stage.key]);
    }
    await audit(db, req, 'crisis.resume', `stop_log:${id}`);
    return { ok: true };
  });
  app.get('/crisis/rules', { preHandler: requirePerm('audit.view') }, async () => ({ rule_version: ctx.crisis.rule_version, history: ctx.crisis.history ?? [], keyword_count: ctx.crisis.keywords.length }));
}
