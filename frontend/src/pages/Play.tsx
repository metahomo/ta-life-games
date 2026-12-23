import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, pct } from '../api';
import { useAuth } from '../auth';
import { ErrorBox, Guard } from '../components/Bits';
import { EgoMark, EGO_KEYS, egoName, formulaName, roleName } from '../components/EgoMark';

function Inner() {
  const { id } = useParams();
  const nav = useNavigate();
  const [st, setSt] = useState<any>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [selfEgo, setSelfEgo] = useState('');
  const [notes, setNotes] = useState<Record<number, any>>({}); // 차례별 판정 묶음
  const [coach, setCoach] = useState<string | null>(null);
  const [tri, setTri] = useState(false);
  const [hintMode, setHintMode] = useState(true);
  const [fallback, setFallback] = useState(false);
  const [ack, setAck] = useState([false, false, false, false]);
  const [ended, setEnded] = useState<any>(null);
  const chatRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => { try { setSt(await api(`/sessions/${id}`)); } catch (e) { setErr(e); } }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { chatRef.current?.scrollTo({ top: 1e6 }); }, [st]);

  const act = async (fn: () => Promise<any>) => {
    setBusy(true); setErr(null);
    try { return await fn(); } catch (e) { setErr(e); if ((e as ApiError).code === 'GATE_G1') await load(); } finally { setBusy(false); }
  };
  const answer = (body: any) => act(async () => {
    const r = await api(`/sessions/${id}/turns`, { body });
    if (r.judgment) setNotes((n) => ({ ...n, [st.turns.at(-1)?.seq]: r.judgment }));
    setFallback(r.fallback === 'choice');
    if (r.stopped) { await load(); return; }
    if (r.state) setSt(r.state);
    if (r.ended) setEnded(r.ended);
    setText(''); setSelfEgo(''); setCoach(r.turn?.role_trace ? `드라마 삼각형에서 내 자리가 옮겨졌어요: ${r.turn.role_trace.from ? roleName(r.turn.role_trace.from) + ' → ' : ''}${roleName(r.turn.role_trace.to)}` : r.ended ? null : r.turn?.effect === 'hold' ? '상대가 같은 자리에서 말을 바꿔 이어 가요.' : null);
  });
  const device = (kind: string) => act(async () => {
    const r = await api(`/sessions/${id}/devices`, { body: { kind } });
    if (kind === 'hint') setCoach(`힌트 — ${r.hint}`);
    if (kind === 'capture') setCoach(`포착 기록: ${formulaName(r.formula_mark)} 자리 — ${r.message}`);
    if (kind === 'triangle') setTri((v) => !v);
  });
  const stop = () => act(async () => { if (!confirm('회차를 멈추고 그만둘까요? 기록 정리 단계로 넘어갑니다.')) return; await api(`/sessions/${id}/stop`, { body: {} }); nav(`/review/${id}`); });

  const stopped = st?.stopped;
  const active = st && st.session.started && !st.session.ended && !stopped;
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!active || busy || (e.target as HTMLElement)?.tagName === 'TEXTAREA' || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      const n = Number(e.key);
      if (n >= 1 && n <= 5 && st.stage?.choices[n - 1]) { e.preventDefault(); answer({ kind: 'choice', ego_state: st.stage.choices[n - 1].key }); }
      if (e.key === 'f' || e.key === 'F') { e.preventDefault(); device('capture'); }
      if (e.key === 'Escape') { e.preventDefault(); stop(); }
    };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  });

  if (!st) return <div className="wrap">{err ? <ErrorBox error={err} /> : <span className="muted">불러오는 중…</span>}</div>;
  const s = st.session, scene = st.scene;
  const formula: string[] = scene.formula;
  const curIdx = st.stage ? st.stage.order : formula.length;

  // 시작 전: 고지(FR-010·125)
  if (!s.started) {
    const items = ['이 실습은 교육용 모의 장면이며 상담·치료·위험 평가를 대신하지 않습니다.', '위기 감지는 모든 위기를 잡지 못합니다. 힘들면 언제든 「멈추기」를 누르세요.', '힘들거나 외상 치료 중이면 2도·3도 장면은 잠가 두기를 권합니다.', '기록은 이 서비스 안에만 남고, 회차가 끝나면 잠그거나 지울 수 있습니다.'];
    return (
      <div className="wrap" style={{ maxWidth: 760 }}>
        <h1 className="page">{scene.title}{s.hidden_mode && <span className="tag slate" style={{ marginLeft: 8 }}>숨김 모드</span>}</h1>
        <div className="card">
          <p><span className="deg">{scene.degree}도</span> <b>{scene.setting}</b></p>
          <p className="note">나의 역할: {scene.pc_role} · 상대역: {scene.npc_name} · 입력: {s.input_mode === 'mixed' ? '선택지 + 자유 입력' : '선택지만'}</p>
          <h3>시작 전에 확인해 주세요</h3>
          {items.map((t, i) => <label key={i} className="row" style={{ fontWeight: 500, marginBottom: 8, alignItems: 'flex-start' }}><input type="checkbox" style={{ width: 22, minHeight: 22, marginTop: 2 }} checked={ack[i]} onChange={(e) => setAck(ack.map((v, j) => (j === i ? e.target.checked : v)))} />{t}</label>)}
          <ErrorBox error={err} />
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn primary" disabled={!ack.every(Boolean) || busy} onClick={() => act(async () => { await api(`/sessions/${id}/notice-ack`, { body: {} }); setSt(await api(`/sessions/${id}/start`, { body: {} })); })}>확인했고 시작합니다</button>
            {scene.degree >= 2 && <button className="btn ghost" onClick={() => act(async () => { const r = await api(`/sessions/${id}/decline`, { body: {} }); alert(r.alternative); nav('/play'); })}>이 장면은 하지 않을게요</button>}
            <Link className="btn ghost" to="/play">목록으로</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="wrap">
      <div className="row">
        <h1 className="page" style={{ margin: 0 }}>회차 #{s.no} <span className="deg">{scene.degree}도</span></h1>
        {s.hidden_mode && <span className="tag slate">숨김 모드</span>}
        <span className="tag gray">{s.input_mode === 'mixed' ? '자유 입력' : '선택지 모드'}</span>
        <span className="spacer" />
        {active && <button className="btn stop" onClick={stop} aria-keyshortcuts="Escape">멈추기 <kbd className="mono">Esc</kbd></button>}
      </div>
      <p className="note" style={{ margin: '4px 0 0' }}>{scene.setting}</p>
      <ol className="stages" aria-label="게임 공식 단계">
        {formula.map((f, i) => <li key={i} className={i < curIdx ? 'done' : i === curIdx ? 'now' : ''}>{hintMode || i < curIdx || s.ended ? formulaName(f) : '·'}</li>)}
      </ol>
      <div className="playgrid" style={{ marginTop: 16 }}>
        <section aria-label="대화">
          <div className="chat" ref={chatRef} aria-live="polite">
            {st.turns.map((t: any) => (
              <div key={t.seq} style={{ display: 'contents' }}>
                {t.counterpart_line && <div className={`bubble ${scene.narration ? 'narr' : 'npc'}`}>{!scene.narration && <span className="who">{scene.npc_name}{t.replaced_default ? ' · 기본 대사' : ''}</span>}{t.counterpart_line}</div>}
                {t.responded && (t.free_text || t.choice_text) && <div className="bubble me"><span className="who">나{t.chosen_ego_state && !s.hidden_mode ? ` · ${egoName(t.chosen_ego_state)}` : ''}</span>{t.free_text ?? t.choice_text}</div>}
                {notes[t.seq] && notes[t.seq].status === 'recorded' && (
                  <div className="judge"><span>이렇게 읽혀요</span><EgoMark k={notes[t.seq].ego_state} /><span>{notes[t.seq].rationale}</span>
                    <span className="tag slate">참고값</span><span className="note">{notes[t.seq].version} · 일치율 {pct(notes[t.seq].agreement_rate)}{s.class_mode ? ' · 교수자와 함께 검토' : ''}</span></div>
                )}
              </div>
            ))}
            {ended && <div className="bubble narr">{ended.line}</div>}
          </div>
          {fallback && <div className="gate"><b>G2</b> — 판정이 정해진 형식이 아니거나 확신이 낮아 기록하지 않았어요. 이 차례는 선택지로 답해 주세요.</div>}
          {active && st.stage && (
            <>
              <div className="choices" role="group" aria-label="선택지 (숫자 1~5)">
                {st.stage.choices.map((c: any) => (
                  <button key={c.no} className="choice" disabled={busy} onClick={() => answer({ kind: 'choice', ego_state: c.key })} aria-keyshortcuts={String(c.no)}>
                    <span className="no">{c.no}</span>{c.ego ? <EgoMark k={c.ego} /> : <span className="hidden-ego" aria-label="숨김">???</span>}<span>{c.text}</span>
                  </button>
                ))}
              </div>
              {s.input_mode === 'mixed' && !fallback && !st.stage.narration ? (
                <form className="freeinput" onSubmit={(e) => { e.preventDefault(); if (text.trim()) answer({ kind: 'free', text, self_ego_state: selfEgo || undefined }); }}>
                  <label htmlFor="free" className="sr-only">내 말로 답하기</label>
                  <textarea id="free" placeholder="내 말로 답해 보세요 (판정은 참고값)" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: 180 }}>
                    <label htmlFor="selfego" style={{ fontSize: 12 }}>내가 매긴 자아상태</label>
                    <select id="selfego" value={selfEgo} onChange={(e) => setSelfEgo(e.target.value)}><option value="">(고르지 않음)</option>{EGO_KEYS.map((k) => <option key={k} value={k}>{k} {egoName(k)}</option>)}</select>
                    <button className="btn primary" disabled={busy || !text.trim()}>{busy ? '판정 중…' : '보내기'}</button>
                  </div>
                </form>
              ) : s.input_mode !== 'mixed' && !s.free_input_allowed && <div className="gate"><b>G0</b> — 이 PC 사양에서는 자유 입력을 쓸 수 없어 선택지로 진행합니다. (해제: 전산 담당)</div>}
            </>
          )}
          <ErrorBox error={err} />
          {s.ended && <div className="row" style={{ marginTop: 12 }}><Link className="btn primary" to={`/review/${id}`}>돌아보기로</Link></div>}
        </section>
        <aside style={{ display: 'flex', flexDirection: 'column', gap: 12 }} aria-label="판 안 학습 장치">
          <div className="card">
            <h3>학습 장치</h3>
            <div style={{ display: 'grid', gap: 8 }}>
              <button className="btn capture" disabled={!active || busy} onClick={() => device('capture')} aria-keyshortcuts="F">지금 게임이 시작됐다! 포착 <kbd className="mono">F</kbd></button>
              <button className="btn secondary" disabled={!active || busy} onClick={() => device('hint')}>힌트 보기</button>
              <button className="btn ghost" disabled={!active || busy} onClick={() => device('triangle')} aria-pressed={tri}>드라마 삼각형 {tri ? '끄기' : '켜기'}</button>
              <label className="row" style={{ fontWeight: 500, fontSize: 14 }}><input type="checkbox" style={{ width: 20, minHeight: 20 }} checked={!hintMode} onChange={(e) => setHintMode(!e.target.checked)} /> 포착 연습 모드(단계 이름 감추기)</label>
            </div>
          </div>
          {coach && <div className="coach" role="status"><b>코치</b><span>{coach}</span></div>}
          {tri && <div className="card"><h3>드라마 삼각형</h3><p className="note">지금 상대역 자리: <b>{roleName(st.stage?.npc_role)}</b></p>
            <div className="tri">{st.turns.filter((t: any) => t.to_role).map((t: any) => <span key={t.seq}>#{t.seq} 나 → {roleName(t.to_role)}</span>)}{!st.turns.some((t: any) => t.to_role) && <span>아직 자리 이동이 없어요</span>}</div></div>}
          <div className="card note">키보드: 1~5 선택 · F 포착 · Esc 멈추기 · Tab 이동<br />판정 버전: {s.judge_version}</div>
        </aside>
      </div>
      {stopped && <CrisisOverlay id={id!} stopped={stopped} reload={load} />}
    </div>
  );
}

// S1-X 위기 정지 화면(FR-021·129): 닫기 버튼 없음, 다른 버튼 비활성
function CrisisOverlay({ id, stopped, reload }: { id: string; stopped: any; reload: () => void }) {
  const nav = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div className="overlay" role="alertdialog" aria-modal="true" aria-labelledby="stop-t">
      <div className="stopbox" ref={ref} tabIndex={-1}>
        <h2 id="stop-t">잠시 멈출게요</h2>
        <p>지금 나눈 이야기에서 도움이 필요할 수 있는 신호가 보여 게임을 멈췄습니다. 혼자 견디지 않아도 괜찮아요.</p>
        {stopped.contacts.map((c: any) => <div key={c.kind} className="contact"><b>{c.kind === 'crisis_center' ? '위기 지원 기관' : '학교 상담실'}</b><br />{c.text}</div>)}
        {stopped.contact_missing && <div className="contact"><b>자살예방 상담전화 109</b> (24시간) — 기관 연락처 확인이 필요해 기본 번호를 함께 보여 드립니다.</div>}
        <p className="note">믿을 만한 주변 사람에게 연락해 보세요. 내가 쓴 내용은 교수자와 관리자에게 보이지 않습니다. 다시 이어 하려면 담당자(교수자·연구자·운영 주체)의 확인이 필요합니다.</p>
        <div className="row">
          <button className="btn secondary" disabled={stopped.resume_requested} onClick={async () => { await api(`/sessions/${id}/resume-request`, { body: {} }); reload(); }}>{stopped.resume_requested ? '재개 확인 요청됨' : '교수자에게 재개 확인 요청'}</button>
          <button className="btn ghost" onClick={async () => { await api(`/sessions/${id}/end-stopped`, { body: {} }); nav(`/review/${id}`); }}>회차 끝내기</button>
        </div>
      </div>
    </div>
  );
}
export default function Play() { return <Guard perm="play" title="실습"><Inner /></Guard>; }
