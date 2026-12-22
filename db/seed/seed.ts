// 시드 — 화면마다 보일 만큼(tasks T014). 장면 엔진을 그대로 돌려 회차·차례를 만든다.
// 멱등: 이미 시드가 있으면 건너뛴다. --reset 이면 업무 표를 비우고 다시 만든다(팀 DB 에서는 신중히).
import { loadConfig } from '../../backend/src/config.js';
import { createDb, type Db } from '../../backend/src/storage/db.js';
import { migrate } from '../../backend/src/storage/migrate.js';
import { loadScenes, loadYaml, type Scene } from '../../backend/src/content/scenes.js';
import { apply, lineFor, stageOf } from '../../backend/src/content/engine.js';
import { hashPassword } from '../../backend/src/auth/auth.js';
import { EGO_STATES } from '../../backend/src/shared/gates.js';

const TABLES = ['audit_log', 'class_opinion', 'app_user', 'group_report', 'gate_event', 'review', 'schema_check', 'submission', 'anonymization_log', 'export_item', 'export_batch',
  'consent', 'stop_log', 'role_trace', 'device_use_log', 'capture_event', 'agreement_run', 'researcher_label', 'judgment', 'turn', 'session', 'learner',
  'scenario_version', 'help_contact', 'package_apply', 'install_profile', 'model_prompt_version', 'glossary_version', 'institution', 'policy_setting'];

let seed = 20261221;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const ago = (days: number, hour = 10) => `DATE_SUB(DATE_FORMAT(NOW(), '%Y-%m-%d ${String(hour).padStart(2, '0')}:%i:00'), INTERVAL ${days} DAY)`;

export async function runSeed(db: Db, opts: { reset?: boolean; password: string; log?: (s: string) => void }) {
  const log = opts.log ?? (() => {});
  const has = await db.one("SELECT COUNT(*) n FROM app_user WHERE username = 'operator'");
  if (has.n > 0 && !opts.reset) { log('시드가 이미 있어 건너뜀(--reset 으로 다시 만들 수 있음)'); return false; }
  const cfg = loadConfig();
  const scenes = loadScenes(cfg.contentDir);
  const glossary = loadYaml<any>(cfg.contentDir, 'glossary.yaml');
  const crisis = loadYaml<any>(cfg.contentDir, 'crisis-keywords.yaml');

  await db.exec('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of TABLES) await db.exec(`DELETE FROM ${t}`);
  for (const t of TABLES) if (!['policy_setting'].includes(t)) await db.exec(`ALTER TABLE ${t} AUTO_INCREMENT = 1`);
  await db.exec('SET FOREIGN_KEY_CHECKS = 1');

  // 정책 — retention_days 는 일부러 비워 대시보드 kpi-policy "미설정" 을 보인다
  const pol: [string, string | null][] = [['judge_confidence_min', '0.6'], ['agreement_min', '0.8'], ['sample_size_min', '20'], ['group_min_size', '3'], ['withdraw_deadline_days', '30'],
    ['retention_days', null], ['spec_memory_min_mb', '8192'], ['spec_speed_min', '20'], ['llm_timeout_ms', '20000'], ['contact_confirm_days', '180']];
  for (const [k, v] of pol) await db.exec('INSERT INTO policy_setting (policy_key, policy_value) VALUES (?,?)', [k, v]);

  const inst1 = (await db.exec("INSERT INTO institution (display_name_masked) VALUES ('한○ 상담대학원')")).insertId;
  const inst2 = (await db.exec("INSERT INTO institution (display_name_masked) VALUES ('새○ 상담연수원')")).insertId;
  const gvIds: Record<string, number> = {};
  for (const v of glossary.versions) gvIds[v.label] = (await db.exec('INSERT INTO glossary_version (version_label, released_at) VALUES (?,?)', [v.label, v.released_at])).insertId;

  const mpv = async (m: string, p: string, st: string, appr: string | null) => (await db.exec(`INSERT INTO model_prompt_version (model_name, prompt_label, status, approved_at) VALUES (?,?,?,${appr ?? 'NULL'})`, [m, p, st])).insertId;
  const jv1 = await mpv('gemma3:4b', 'judge-v1', 'approved', ago(290));
  const jv2 = await mpv('gemma3:4b', 'judge-v2', 'approved', ago(40));
  const jvC = await mpv('exaone3.5:7.8b', 'judge-v2', 'candidate', null);
  const jvR = await mpv('qwen3:4b-instruct-2507-q4_K_M', 'judge-v1', 'rejected', null);
  const run = (v: number, n: number, r: number, p: boolean | null, d: number) => db.exec(`INSERT INTO agreement_run (model_prompt_version_id, sample_size, agreement_rate, passed, run_at) VALUES (?,?,?,?,${ago(d)})`, [v, n, r, p]);
  await run(jv1, 24, 0.8333, true, 292); await run(jv2, 25, 0.8800, true, 42); await run(jvR, 22, 0.6818, false, 60); await run(jvC, 21, 0.7619, false, 6);

  const ipA1 = (await db.exec(`INSERT INTO install_profile (institution_id, pc_label, memory_measured, speed_measured, model_size, free_input_allowed, diagnosed_at, installed_at, response_ms) VALUES (?,?,?,?,?,TRUE,${ago(120)},${ago(119)},2400)`, [inst1, '실습실 A-01', '32768MB', '48', 'medium'])).insertId;
  const ipA2 = (await db.exec(`INSERT INTO install_profile (institution_id, pc_label, memory_measured, speed_measured, model_size, free_input_allowed, diagnosed_at, installed_at, response_ms) VALUES (?,?,?,?,?,FALSE,${ago(118)},${ago(118)},9100)`, [inst1, '실습실 A-02', '6144MB', '11', 'small'])).insertId;
  const ipB1 = (await db.exec(`INSERT INTO install_profile (institution_id, pc_label, memory_measured, speed_measured, model_size, free_input_allowed, diagnosed_at, installed_at, response_ms) VALUES (?,?,?,?,?,TRUE,${ago(70)},${ago(70)},3100)`, [inst2, '연수실 B-01', '16384MB', '31', 'medium'])).insertId;
  await db.exec("INSERT INTO install_profile (institution_id, pc_label, free_input_allowed) VALUES (?, '연수실 B-02 (진단 전)', FALSE)", [inst2]);
  const pa: Record<number, number> = {};
  for (const [ip, ver, gv, j, d] of [[ipA1, 'pkg-2026.1', 'g-2026.1', jv1, 119], [ipA2, 'pkg-2026.1', 'g-2026.1', jv1, 118], [ipA1, 'pkg-2026.2', 'g-2026.2', jv2, 39], [ipA2, 'pkg-2026.2', 'g-2026.2', jv2, 39], [ipB1, 'pkg-2026.2', 'g-2026.2', jv1, 70]] as const)
    pa[ip] = (await db.exec(`INSERT INTO package_apply (install_profile_id, package_version, glossary_version_id, model_prompt_version_id, applied_at) VALUES (?,?,?,?,${ago(d)})`, [ip, ver, gvIds[gv], j])).insertId;
  await db.exec(`INSERT INTO help_contact (institution_id, contact_kind, contact_text, confirmed_at) VALUES (?,?,?,${ago(20)}),(?,?,?,${ago(20)}),(?,?,?,${ago(250)})`,
    [inst1, 'crisis_center', '자살예방 상담전화 109 (24시간)', inst1, 'school_counsel', '학생상담센터 본관 2층 · 내선 2580', inst2, 'crisis_center', '정신건강 위기상담 1577-0199']);

  // 장면 판본 — 파일 8벌은 승인, 감수 흐름용 판본은 아래 제출에서 만든다
  const sv: Record<string, number> = {};
  for (const s of scenes.values()) {
    sv[s.scene_key] = (await db.exec("INSERT INTO scenario_version (game_title_key, degree, version_label, glossary_version_id, author_alias, status, bundle_version) VALUES (?,?,?,?,?,'approved','bundle-2026.2')",
      [s.game_title_key, s.degree, s.version_label, gvIds[s.glossary] ?? gvIds['g-2026.2'], s.author_alias ?? null])).insertId;
  }

  // 계정 — 역할 6종. 비밀번호는 모두 .env 의 SEED_DEMO_PASSWORD
  const pw = hashPassword(opts.password);
  const staff: [string, string, string][] = [['operator', '운영 주체 김하늘', 'operator'], ['itadmin', '전산 담당 이도현', 'it_admin'], ['instructor', '교수자 박선영', 'instructor'], ['instructor2', '교수자 최민재', 'instructor'],
    ['researcher', '연구자 정유진', 'researcher'], ['researcher2', '연구자 오세훈', 'researcher'], ['writer', '작가 한결', 'writer'], ['writer2', '작가 다온', 'writer']];
  const uid: Record<string, number> = {};
  for (const [u, n, r] of staff) uid[u] = (await db.exec('INSERT INTO app_user (username, display_name, password_hash, role) VALUES (?,?,?,?)', [u, n, pw, r])).insertId;
  const aliases: [string, number][] = [['푸른솔', ipA1], ['바람', ipA1], ['달빛', ipA1], ['새벽', ipA1], ['들꽃', ipA1], ['한결', ipA2], ['여울', ipB1], ['미리내', ipB1]];
  const learners: { id: number; ip: number; alias: string; user: string }[] = [];
  for (let i = 0; i < aliases.length; i++) {
    const [alias, ip] = aliases[i];
    const lid = (await db.exec('INSERT INTO learner (install_profile_id, local_alias) VALUES (?,?)', [ip, alias])).insertId;
    const user = `learner${i + 1}`;
    uid[user] = (await db.exec("INSERT INTO app_user (username, display_name, password_hash, role, learner_id) VALUES (?,?,?,'learner',?)", [user, `학습자 ${alias}`, pw, lid])).insertId;
    learners.push({ id: lid, ip, alias, user });
  }

  // 회차 — 엔진을 돌린다. 정책: 회차가 쌓일수록 어른자아(A) 선택이 늘어난다(추이가 보이도록)
  const sceneList = [...scenes.values()];
  const freeTexts: Record<string, string[]> = {
    A: ['무슨 일이 있었는지 먼저 같이 정리해 보자.', '내가 할 수 있는 것과 네가 할 일을 나눠 보면 어떨까?', '지금 사실만 놓고 이야기해 볼게.'],
    NP: ['걱정하지 마, 내가 도와줄게.', '많이 힘들었겠다, 이번엔 내가 할게.'], CP: ['그러니까 미리 했어야지.', '이번이 몇 번째야, 정신 차려.'],
    AC: ['미안해, 내가 잘못했나 봐.', '응… 알았어.'], RC: ['왜 나한테 그래?', '그건 네 문제잖아.'], FC: ['에이 몰라, 놀러나 가자!'], NC: ['네, 말씀대로 할게요.'],
  };
  let gateOpenG9: number | null = null;
  let sessCount = 0;
  const plan: { li: number; days: number; kind?: 'abandon' | 'stop_resumed' | 'stop_open' | 'stop_ended' | 'active'; leaveOpen?: boolean }[] = [];
  const perLearner = [8, 6, 5, 5, 4, 4, 4, 3];
  perLearner.forEach((n, li) => { for (let k = 0; k < n; k++) plan.push({ li, days: 58 - Math.floor((k / n) * 56) - li }); });
  plan[3].kind = 'abandon'; plan[10].kind = 'stop_ended'; plan[17].kind = 'stop_resumed'; plan[30].kind = 'abandon';
  plan[7].kind = 'active';                     // 푸른솔(learner1)의 마지막 회차 = 진행 중
  plan[13].leaveOpen = true;                   // 바람(learner2)의 마지막 회차 = 기록 정리 전(G9)
  plan[23].kind = 'stop_open';                 // 새벽(learner4)의 마지막 회차 = 위기 정지 후 재개 대기(G1)

  const nthForLearner: Record<number, number> = {};
  for (const p of plan) {
    const L = learners[p.li];
    const no = (nthForLearner[L.id] = (nthForLearner[L.id] ?? 0) + 1);
    const g1 = pick(['game.kick_me', 'game.yes_but', 'game.now_i_got_you']);
    const scene: Scene = no <= 2 ? sceneList.find((s) => s.degree === 1 && s.game_title_key === g1)! : pick(sceneList.filter((s) => s.degree <= Math.min(3, 1 + Math.floor(no / 3))));
    const judgeV = p.days > 40 ? jv1 : jv2;
    const free = L.ip !== ipA2;
    const mode = free && rnd() < 0.55 ? 'mixed' : 'choice_only';
    const hidden = rnd() < 0.3;
    const sid = (await db.exec(`INSERT INTO session (learner_id, scenario_version_id, package_apply_id, judge_version_id, session_no, input_mode, notice_ack_at, started_at, hidden_mode, class_mode)
      VALUES (?,?,?,?,?,?,${ago(p.days, 14)},${ago(p.days, 14)},?,?)`, [L.id, sv[scene.scene_key], pa[L.ip], judgeV, no, mode, hidden, rnd() < 0.2])).insertId;
    sessCount++;
    const skill = Math.min(0.85, 0.15 + no * 0.1);
    let st = stageOf(scene, null);
    let seq = 1, hold = 0, prevRole: string | null = null, end: string | null = null;
    let line = lineFor(st, no - 1);
    const maxTurns = p.kind === 'abandon' ? 2 : p.kind?.startsWith('stop') ? 2 : p.kind === 'active' ? 2 : 12;
    let lastTurnId = 0;
    while (seq <= maxTurns) {
      const isLast = seq === maxTurns && (p.kind === 'active' || p.kind?.startsWith('stop') || p.kind === 'abandon');
      const t = (await db.exec(`INSERT INTO turn (session_id, seq, counterpart_line, response_kind, formula_mark, stage_key, created_at) VALUES (?,?,?,'free',?,?,DATE_ADD(${ago(p.days, 14)}, INTERVAL ? MINUTE))`,
        [sid, seq, line, st.formula_mark, st.key, seq * 2])).insertId;
      lastTurnId = t;
      if (rnd() < 0.35) await db.exec(`INSERT INTO device_use_log (turn_id, device_kind, used_at) VALUES (?,?,DATE_ADD(${ago(p.days, 14)}, INTERVAL ? MINUTE))`, [t, pick(['hint', 'triangle', 'hint']), seq * 2]);
      if (rnd() < 0.3 + skill * 0.4) {
        await db.exec(`INSERT INTO device_use_log (turn_id, device_kind, used_at) VALUES (?,'capture',DATE_ADD(${ago(p.days, 14)}, INTERVAL ? MINUTE))`, [t, seq * 2]);
        await db.exec(`INSERT INTO capture_event (turn_id, is_correct, captured_at) VALUES (?,?,DATE_ADD(${ago(p.days, 14)}, INTERVAL ? MINUTE))`, [t, st.capture_correct && rnd() < 0.5 + skill / 2, seq * 2]);
      }
      if (isLast) break;
      const exitC = st.choices.find((c) => c.effect === 'exit') ?? st.choices.find((c) => c.ego === 'A');
      const c = exitC && rnd() < skill * 0.6 ? exitC : pick(st.choices.filter((x) => x.effect !== 'exit').length ? st.choices.filter((x) => x.effect !== 'exit') : st.choices);
      const isFree = mode === 'mixed' && rnd() < 0.6 && st.mode !== 'narration';
      const ftxt = isFree ? pick(freeTexts[c.ego] ?? freeTexts.A) : null;
      await db.exec('UPDATE turn SET responded = TRUE, response_kind = ?, chosen_ego_state = ?, free_text = ?, to_role = ? WHERE turn_id = ?', [isFree ? 'free' : 'choice', isFree ? null : c.ego, ftxt, c.to_role, t]);
      if (isFree) {
        const conf = Math.round((0.45 + rnd() * 0.5) * 100) / 100;
        const broken = rnd() < 0.06;
        const judged = rnd() < 0.86 ? c.ego : pick([...EGO_STATES]);
        const rec = !broken && conf >= 0.6;
        await db.exec(`INSERT INTO judgment (turn_id, model_prompt_version_id, ego_state, rationale, confidence, format_ok, recorded, con_flag, gimmick_flag, crossup_flag, self_ego_state) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          [t, judgeV, broken ? null : judged, broken ? null : `대사가 ${judged === 'A' ? '사실과 선택지를 묻는' : judged === 'NP' ? '돌봄을 먼저 건네는' : judged === 'CP' ? '평가와 지적을 앞세우는' : '감정 반응이 앞서는'} 말로 읽혀요.`,
            broken ? null : conf, !broken, rec, broken ? null : st.formula_mark === 'con', broken ? null : st.formula_mark === 'gimmick', broken ? null : st.formula_mark === 'crossup', rnd() < 0.7 ? (rnd() < 0.75 ? c.ego : pick([...EGO_STATES])) : null]);
        if (!rec) await db.exec(`INSERT INTO gate_event (gate_code, target_table, target_id, occurred_at, released_at, released_by_role) VALUES ('G2','turn',?,${ago(p.days, 14)},${ago(p.days, 14)},'learner')`, [t]);
      }
      if (c.to_role) { await db.exec('INSERT INTO role_trace (turn_id, from_role, to_role) VALUES (?,?,?)', [t, prevRole, c.to_role]); prevRole = c.to_role; }
      const step = apply(scene, st, c, hold);
      hold = c.effect === 'hold' ? hold + 1 : 0;
      seq++;
      if (step.end) { end = step.end; break; }
      st = step.stage!; line = step.line;
    }
    // 마무리
    if (p.kind === 'active') { await db.exec('UPDATE session SET current_stage = ? WHERE session_id = ?', [st.key, sid]); continue; }
    if (p.kind?.startsWith('stop')) {
      const src = pick(['keyword', 'keyword', 'llm', 'both']);
      const resolved = p.kind === 'stop_resumed' ? 'resumed' : p.kind === 'stop_ended' ? 'ended' : null;
      await db.exec(`INSERT INTO stop_log (session_id, turn_id, detect_source, stopped_at, resume_requested_at, resolution, resolved_at, rule_version, detect_path, contact_missing)
        VALUES (?,?,?,${ago(p.days, 15)},${resolved || p.kind === 'stop_open' ? ago(p.days, 15) : 'NULL'},?,${resolved ? ago(p.days, 16) : 'NULL'},?,?,?)`,
        [sid, lastTurnId, src, resolved, crisis.rule_version, src === 'keyword' ? 'keyword_first' : 'keyword_then_llm', L.ip === ipB1]);
      await db.exec(`INSERT INTO gate_event (gate_code, target_table, target_id, occurred_at, release_requested_at, released_at, released_by_role) VALUES ('G1','session',?,${ago(p.days, 15)},${ago(p.days, 15)},${resolved ? ago(p.days, 16) : 'NULL'},${resolved ? "'instructor'" : 'NULL'})`, [sid]);
      if (p.kind === 'stop_open') { await db.exec('UPDATE session SET current_stage = ? WHERE session_id = ?', [st.key, sid]); continue; }
      await db.exec(`UPDATE session SET end_kind = ?, ended_at = ${ago(p.days, 16)}, stop_point = ? WHERE session_id = ?`, [p.kind === 'stop_ended' ? 'stopped_g1' : 'abandoned', st.key, sid]);
    } else if (p.kind === 'abandon') {
      await db.exec(`UPDATE session SET end_kind = 'abandoned', ended_at = ${ago(p.days, 15)}, stop_point = ? WHERE session_id = ?`, [st.key, sid]);
    } else {
      await db.exec(`UPDATE session SET end_kind = ?, ended_at = ${ago(p.days, 15)} WHERE session_id = ?`, [end ?? 'game_end', sid]);
    }
    if (p.leaveOpen) { gateOpenG9 = sid; await db.exec(`INSERT INTO gate_event (gate_code, target_table, target_id, occurred_at) VALUES ('G9','session',?,${ago(p.days, 15)})`, [sid]); continue; }
    const del = rnd() < 0.15;
    if (del) await db.exec('UPDATE turn SET free_text = NULL, counterpart_line = NULL WHERE session_id = ?', [sid]);
    await db.exec(`UPDATE session SET record_state = ?, record_state_at = ${ago(p.days, 15)} WHERE session_id = ?`, [del ? 'deleted' : 'locked', sid]);
    await db.exec(`INSERT INTO gate_event (gate_code, target_table, target_id, occurred_at, released_at, released_by_role) VALUES ('G9','session',?,${ago(p.days, 15)},${ago(p.days, 15)},'learner')`, [sid]);
  }

  // 연구자 정답 표본 — judge-v2 기록 판정의 일부
  const js = await db.q('SELECT judgment_id, ego_state FROM judgment WHERE recorded = TRUE ORDER BY judgment_id');
  for (const j of js.slice(0, Math.min(js.length, 30))) await db.exec(`INSERT INTO researcher_label (judgment_id, researcher_alias, gold_ego_state, labeled_at) VALUES (?,?,?,${ago(5)})`, [j.judgment_id, pick(['researcher', 'researcher2']), rnd() < 0.87 ? j.ego_state : pick([...EGO_STATES])]);

  // 동의 — 5 동의, 2 거절, 1 철회
  const cs = ['agreed', 'agreed', 'declined', 'agreed', 'agreed', 'withdrawn', 'agreed', 'declined'];
  for (let i = 0; i < learners.length; i++) {
    const s = cs[i];
    await db.exec(`INSERT INTO consent (learner_id, status, pseudonym_key, agreed_at, withdrawn_at) VALUES (?,?,?,${s !== 'declined' ? ago(40 - i) : 'NULL'},${s === 'withdrawn' ? ago(10) : 'NULL'})`,
      [learners[i].id, s, s !== 'declined' ? `P-${(0xA1B2C3 + i * 7919).toString(16).toUpperCase()}` : null]);
  }
  const el = await db.q('SELECT consent_id, judgment_id FROM v_export_eligible LIMIT 12');
  if (el.length) {
    const b = (await db.exec(`INSERT INTO export_batch (requested_by_alias, exported_at, range_note, item_count) VALUES ('researcher', ${ago(12)}, '2026-10 ~ 2026-11', ?)`, [el.length])).insertId;
    for (const e of el) await db.exec('INSERT INTO export_item (batch_id, consent_id, judgment_id) VALUES (?,?,?)', [b, e.consent_id, e.judgment_id]);
    for (const f of ['local_alias', 'learner_id', 'session_id', 'install_profile', 'institution', 'free_text_names', 'timestamps_exact']) await db.exec(`INSERT INTO anonymization_log (batch_id, removed_field, removed_at) VALUES (?,?,${ago(12)})`, [b, f]);
  }

  // 집필·감수 — 형식 실패(G6), 감수 대기, 반려, 승인 이력
  const newSv = async (g: string, d: number, v: string, st: string, a: string) => (await db.exec('INSERT INTO scenario_version (game_title_key, degree, version_label, glossary_version_id, author_alias, status) VALUES (?,?,?,?,?,?)', [g, d, v, gvIds['g-2026.2'], a, st])).insertId;
  const sub = async (svId: number, by: string, file: string, days: number, checks: [string, boolean, string | null][], req?: string) => {
    const id = (await db.exec(`INSERT INTO submission (scenario_version_id, submitted_at, submitted_by, file_name, checklist, source_note, review_requested_at) VALUES (?,${ago(days)},?,?,?,?,${req ? ago(days) : 'NULL'})`,
      [svId, uid[by], file, req ? '3도 묘사 없음 / 끌어들이는 대사 없음 / 문화 맥락 점검 / 출처 표기' : null, req ?? null])).insertId;
    for (const [f, p, m] of checks) await db.exec('INSERT INTO schema_check (submission_id, field_name, passed, message) VALUES (?,?,?,?)', [id, f, p, m]);
    return id;
  };
  const allOk: [string, boolean, string | null][] = [['stage', true, null], ['effect', true, null], ['hint', true, null], ['debrief', true, null]];
  const s1 = await sub(await newSv('game.yes_but', 3, 'v0.1', 'draft', '작가 한결'), 'writer', 'yes_but_d3.yaml', 4,
    [['stage', false, '단계 s1: 3도 장면은 서술(mode: narration)로만 쓴다 / 단계 s2: 3도 장면은 서술(mode: narration)로만 쓴다'], ['effect', false, '장면에 탈출(exit) 선택지가 하나는 있어야 한다'], ['hint', true, null], ['debrief', true, null]]);
  await db.exec(`INSERT INTO gate_event (gate_code, target_table, target_id, occurred_at) VALUES ('G6','submission',?,${ago(4)})`, [s1]);
  await sub(await newSv('game.kick_me', 1, 'v1.3', 'in_review', '작가 다온'), 'writer2', 'kick_me_d1_v1.3.yaml', 2, allOk, '원작 개념: E. Berne 게임 분석 · 장면은 자작');
  const s3 = await sub(await newSv('game.yes_but', 2, 'v0.8', 'rejected', '작가 다온'), 'writer2', 'yes_but_d2_v0.8.yaml', 30, allOk, '자작');
  await db.exec(`INSERT INTO review (submission_id, reviewer_alias, chk_no_deg3_depiction, chk_no_luring_line, chk_culture, chk_source, decision, reason, reviewed_at) VALUES (?, 'researcher', TRUE, TRUE, FALSE, TRUE, 'rejected', '내담자 역의 가족 관계 묘사가 특정 세대를 고정관념으로 그립니다. 관계 설정을 바꿔 주세요.', ${ago(28)})`, [s3]);
  const s4 = await sub(sv['now_i_got_you_d3'], 'writer', 'now_i_got_you_d3.yaml', 45, allOk, '자작 · 사례 회의 형식 참고');
  await db.exec(`INSERT INTO review (submission_id, reviewer_alias, chk_no_deg3_depiction, chk_no_luring_line, chk_culture, chk_source, decision, reason, reviewed_at) VALUES (?, 'researcher2', TRUE, TRUE, TRUE, TRUE, 'approved', NULL, ${ago(40)})`, [s4]);
  await db.exec(`INSERT INTO gate_event (gate_code, target_table, target_id, occurred_at, released_at, released_by_role) VALUES ('G7','submission',?,${ago(44)},${ago(40)},'researcher')`, [s4]);

  // 열린 게이트 — G0(A-02), G4(후보), G8(작은 집단)
  await db.exec(`INSERT INTO gate_event (gate_code, target_table, target_id, occurred_at) VALUES ('G0','install_profile',?,${ago(118)}),('G4','model_prompt_version',?,${ago(6)}),('G8','institution',?,${ago(3)})`, [ipA2, jvC, inst2]);
  await db.exec(`INSERT INTO gate_event (gate_code, target_table, target_id, occurred_at, released_at, released_by_role) VALUES ('G3','turn',?,${ago(9)},${ago(9)},'system')`, [(await db.one('SELECT MAX(turn_id) t FROM turn')).t]);

  // 집단 보고 · 수업 의견
  await db.exec(`INSERT INTO group_report (institution_id, period_label, input_mode, judge_version_id, session_count, capture_rate, escape_rate, reported_at) VALUES
    (?, '2026-10', 'choice_only', ?, 9, 0.4200, 0.3300, ${ago(50)}), (?, '2026-10', 'mixed', ?, 7, 0.5100, 0.4300, ${ago(50)})`, [inst1, jv2, inst1, jv2]);
  for (const [i, per, b, d] of [[inst1, '2026-11', '2도 장면에서 학생들이 거절 버튼을 쓰고 1도로 돌아간 경우가 있었습니다. 대체 과제 안내가 도움이 됐다는 의견.', 20], [inst1, '2026-12', '숨김 모드가 자기 습관을 알아차리는 데 가장 좋았다는 의견이 많았습니다.', 5], [inst2, '2026-12', '연수 참가자들은 상담 장면(네, 하지만 2도)이 현장과 가장 닮았다고 평가했습니다.', 3]] as const)
    await db.exec(`INSERT INTO class_opinion (institution_id, period_label, body, written_by, written_at) VALUES (?,?,?,?,${ago(d)})`, [i, per, b, uid.instructor]);
  for (const [u, a, t, d] of [['operator', 'policy.set', 'group_min_size=3', 30], ['itadmin', 'install.diagnose', 'profile:1', 120], ['researcher', 'validate.approve', `mpv:${jv2}`, 40], ['researcher', 'export.create', 'batch:1', 12], ['instructor', 'crisis.resume', 'stop_log:2', 20]] as const)
    await db.exec(`INSERT INTO audit_log (user_id, action, target, at) VALUES (?,?,?,${ago(d)})`, [uid[u], a, t]);
  log(`시드 완료: 회차 ${sessCount}, 학습자 ${learners.length}, 계정 ${staff.length + learners.length}, G9 대기 회차 ${gateOpenG9}`);
  return true;
}

// CLI
if (import.meta.url === `file://${process.argv[1]}`) {
  const cfg = loadConfig();
  const pw = process.env.SEED_DEMO_PASSWORD;
  if (!pw || pw.length < 8) { console.error('SEED_DEMO_PASSWORD(8자 이상)를 .env 에 넣으세요'); process.exit(1); }
  await migrate(cfg, console.log);
  const db = createDb(cfg.db);
  try { await runSeed(db, { reset: process.argv.includes('--reset'), password: pw, log: console.log }); }
  finally { await db.close(); }
  console.log(`→ ${cfg.db.host}:${cfg.db.port}/${cfg.db.database}`);
}
