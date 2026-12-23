import { useState } from 'react';
import { useApi } from '../hooks';
import { api, day } from '../api';
import { ErrorBox, Flash, GateBlock, Guard } from '../components/Bits';
import { MasterDetail } from '../components/MasterDetail';

const TEMPLATE = `scene_key: yes_but_d3
game_title_key: game.yes_but
degree: 3
version_label: v0.2
glossary: g-2026.2
npc_name: 도윤
pc_role: 관찰자
setting: "3도 장면은 서술로만 다룹니다."
narration: true
start: s1
stages:
  - key: s1
    formula_mark: con
    npc_role: victim
    mode: narration
    line: "[서술] ..."
    hint: "..."
    capture_correct: true
    choices:
      - { ego: A, text: "...", effect: exit, to_role: null }
      - { ego: NP, text: "...", effect: advance, to_role: rescuer, next: end }
endings:
  game_end: "[서술] ..."
  escaped: "[서술] ..."
debrief:
  summary: "..."
  escape_model: "..."
  discussion: ["..."]
`;
const CHECKS = ['3도 장면을 대화로 묘사하지 않았다', '끌어들이는 대사(게임 거는 법)를 본보기로 싣지 않았다', '문화 맥락(가족·직장·세대)을 점검했다', '출처·원작 개념을 밝혔다'];
const FIELD: Record<string, string> = { stage: '단계(stage)', effect: '효과(effect)', hint: '힌트(hint)', debrief: '해설(debrief)' };
const ST: Record<string, [string, string]> = { draft: ['초안', 'gray'], in_review: ['감수 대기', 'warn'], approved: ['승인', 'ok'], rejected: ['반려', 'no'] };

function Inner() {
  const d = useApi<any[]>('/submissions');
  const [yaml, setYaml] = useState(TEMPLATE);
  const [res, setRes] = useState<any>(null);
  const [chk, setChk] = useState([false, false, false, false]);
  const [src, setSrc] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const submit = async () => { setErr(null); try { const r = await api('/submissions', { body: { yaml } }); setRes(r); setMsg(r.passed ? '형식 검사를 통과했습니다' : '형식 검사에서 고칠 곳이 있습니다'); d.reload(); } catch (e) { setErr(e); } };
  return (
    <div className="wrap">
      <h1 className="page">장면 제출 <span className="tag gray">S5-W · UC8</span></h1>
      <p className="lead">YAML 원고를 붙여 넣으면 stage·effect·hint·debrief 네 항목을 검사합니다. 형식 검사를 통과해야 감수를 요청할 수 있습니다(G6).</p>
      <Flash msg={msg} /><ErrorBox error={err} />
      <div className="grid g2">
        <div className="card"><label htmlFor="y">YAML 원고</label><textarea id="y" className="mono" style={{ minHeight: 360 }} value={yaml} onChange={(e) => setYaml(e.target.value)} spellCheck={false} />
          <button className="btn primary" style={{ marginTop: 8 }} onClick={submit}>제출하고 형식 검사</button></div>
        <div className="card"><h3>검사 결과</h3>{res ? res.checks.map((c: any) => <div key={c.field} className="row" style={{ alignItems: 'flex-start', marginBottom: 6 }}><span className={`tag ${c.passed ? 'ok' : 'no'}`}>{FIELD[c.field]} {c.passed ? '통과' : '고칠 곳'}</span><span className="note">{c.message}</span></div>) : <p className="note">제출하면 필드별 결과가 여기 보입니다.</p>}</div>
      </div>
      <h2>내 제출</h2>
      <MasterDetail items={d.data ?? []} keyOf={(s: any) => s.submission_id} empty="제출한 장면이 없습니다"
        renderItem={(s: any) => { const [t, k] = ST[s.status] ?? [s.status, 'gray']; return <><div className="t">{s.title} {s.degree}도 · {s.version_label} <span className={`tag ${k}`}>{t}</span>{s.failed > 0 && <span className="tag no">G6</span>}</div><div className="s">{s.file_name} · {day(s.submitted_at)}</div></>; }}
        renderDetail={(s: any) => <>
          <h2 style={{ marginTop: 0 }}>{s.title} {s.degree}도 · {s.version_label}</h2>
          {s.failed > 0 && <GateBlock code="G6" reason="형식 검사 실패 항목이 있어 감수를 요청할 수 없습니다. 고쳐서 다시 제출하세요." releaser="작가·연구자·운영 주체" />}
          {s.checks.map((c: any) => <div key={c.field} className="row" style={{ alignItems: 'flex-start', marginBottom: 6 }}><span className={`tag ${c.passed ? 'ok' : 'no'}`}>{FIELD[c.field]}</span><span className="note">{c.message ?? '문제 없음'}</span></div>)}
          {s.decision && <div className={s.decision === 'approved' ? 'okmsg' : 'err'}>감수 결과: {s.decision === 'approved' ? '승인' : `반려 — ${s.reason}`}</div>}
          {s.review_requested_at ? <p className="note">감수 요청 {day(s.review_requested_at)} · 출처: {s.source_note}</p> : s.failed === 0 && <div className="card"><h3>감수 요청 — 자기 점검</h3>
            {CHECKS.map((t, i) => <label key={i} className="row" style={{ fontWeight: 500 }}><input type="checkbox" style={{ width: 20, minHeight: 20 }} checked={chk[i]} onChange={(e) => setChk(chk.map((v, j) => (i === j ? e.target.checked : v)))} />{t}</label>)}
            <div className="field"><label htmlFor="src">출처</label><input id="src" value={src} onChange={(e) => setSrc(e.target.value)} placeholder="예: 원작 개념 E. Berne · 장면은 자작" /></div>
            <button className="btn primary" disabled={!chk.every(Boolean) || !src.trim()} onClick={async () => { try { await api(`/submissions/${s.submission_id}/review-request`, { body: { checklist: CHECKS, source: src } }); setMsg('감수를 요청했습니다'); d.reload(); } catch (e) { setErr(e); } }}>감수 요청</button></div>}
        </>} />
    </div>
  );
}
export default function SceneWrite() { return <Guard perm="scene.submit" title="장면 제출"><Inner /></Guard>; }
