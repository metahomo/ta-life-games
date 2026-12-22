import { useState } from 'react';
import { useApi } from '../hooks';
import { api, day, pct } from '../api';
import { ErrorBox, Flash, GateBlock, Guard } from '../components/Bits';
import { MasterDetail } from '../components/MasterDetail';
import { EgoMark, EGO_KEYS } from '../components/EgoMark';

const ST: Record<string, [string, string]> = { approved: ['승인', 'ok'], candidate: ['후보', 'warn'], rejected: ['반려', 'gray'] };

function Samples({ version }: { version: number }) {
  const d = useApi<any[]>(`/validation/samples?version=${version}`, [version]);
  if (!d.data) return null;
  return <div className="tablewrap" tabIndex={0} role="region" aria-label="표 (가로·세로로 스크롤할 수 있음)"><table><thead><tr><th>판정</th><th>자유 입력</th><th>확신</th><th>연구자 정답</th></tr></thead>
    <tbody>{d.data.slice(0, 15).map((x) => <tr key={x.judgment_id}><td><EgoMark k={x.ego_state} /></td><td>{x.free_text}</td><td>{pct(x.confidence)}</td>
      <td><select aria-label="정답" value={x.gold_ego_state ?? ''} style={{ minHeight: 36, padding: 4 }} onChange={async (e) => { await api(`/validation/labels/${x.judgment_id}`, { method: 'PUT', body: { gold_ego_state: e.target.value } }); d.reload(); }}>
        <option value="" disabled>고르기</option>{EGO_KEYS.map((k) => <option key={k}>{k}</option>)}</select></td></tr>)}
      {!d.data.length && <tr><td colSpan={4} className="muted">이 버전의 기록된 판정이 아직 없습니다.</td></tr>}</tbody></table></div>;
}

function Inner() {
  const d = useApi<any>('/validation/candidates');
  const [err, setErr] = useState<unknown>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [nm, setNm] = useState({ model_name: 'gemma3:12b', prompt_label: 'judge-v3' });
  const run = async (f: () => Promise<any>, ok: string) => { setErr(null); try { await f(); setMsg(ok); d.reload(); } catch (e) { setErr(e); } };
  if (!d.data) return <div className="wrap">{d.error ? <ErrorBox error={d.error} /> : '불러오는 중…'}</div>;
  const p = d.data.policy;
  return (
    <div className="wrap">
      <h1 className="page">판정 일치율 재검증 <span className="tag gray">S3 · UC6</span></h1>
      <p className="lead">모델·프롬프트 버전마다 연구자 정답 표본과 견줘 일치율을 재고, 기준을 넘은 측정이 있어야 승인합니다. 기준 일치율 {pct(p.agreement_min)} · 최소 표본 {p.sample_size_min ?? '미설정'}건 · 확신 하한 {pct(p.judge_confidence_min)}</p>
      <Flash msg={msg} /><ErrorBox error={err} />
      <div className="card row" style={{ marginBottom: 12 }}><b>새 후보 등록</b><input aria-label="모델" style={{ width: 220 }} value={nm.model_name} onChange={(e) => setNm({ ...nm, model_name: e.target.value })} /><input aria-label="프롬프트 판본" style={{ width: 160 }} value={nm.prompt_label} onChange={(e) => setNm({ ...nm, prompt_label: e.target.value })} />
        <button className="btn secondary" onClick={() => run(() => api('/validation/candidates', { body: nm }), '후보를 등록했습니다')}>등록</button></div>
      <MasterDetail items={d.data.candidates} keyOf={(c: any) => c.model_prompt_version_id} header={<>모델·프롬프트 버전</>}
        renderItem={(c: any) => { const [t, k] = ST[c.status]; const last = c.runs[0]; return <><div className="t">{c.model_name} · {c.prompt_label} <span className={`tag ${k}`}>{t}</span></div><div className="s">최근 일치율 {last ? pct(last.agreement_rate) : '—'} · 판정 {c.judgments} · 정답 {c.labels}</div></>; }}
        renderDetail={(c: any) => <>
          <h2 style={{ marginTop: 0 }}>{c.model_name} · {c.prompt_label}</h2>
          {c.status === 'candidate' && !c.runs.some((r: any) => r.passed) && <GateBlock code="G4" reason="기준을 통과한 일치율 측정이 없어 승인할 수 없습니다." releaser="연구자" />}
          <div className="row">
            <button className="btn secondary" onClick={() => run(() => api('/validation/runs', { body: { candidate_ids: [c.model_prompt_version_id] } }), '재측정했습니다')}>재측정</button>
            {c.status === 'candidate' && <><button className="btn primary" disabled={!c.runs.some((r: any) => r.passed)} onClick={() => run(() => api(`/validation/candidates/${c.model_prompt_version_id}/approve`, { body: {} }), '승인했습니다')}>승인·고정</button>
              <button className="btn ghost" onClick={() => run(() => api(`/validation/candidates/${c.model_prompt_version_id}/reject`, { body: {} }), '반려했습니다')}>반려</button></>}
            {c.approved_at && <span className="note">승인 {day(c.approved_at)}</span>}
          </div>
          <h3>측정 이력</h3>
          <div className="tablewrap" tabIndex={0} role="region" aria-label="표 (가로·세로로 스크롤할 수 있음)"><table><thead><tr><th>측정일</th><th>표본</th><th>일치율</th><th>기준 통과</th></tr></thead>
            <tbody>{c.runs.map((r: any) => <tr key={r.run_id}><td>{day(r.run_at)}</td><td>{r.sample_size}</td><td><b>{pct(r.agreement_rate)}</b></td><td>{r.passed == null ? <span className="tag gray">기준 미설정</span> : r.passed ? <span className="tag ok">통과</span> : <span className="tag warn">미달</span>}</td></tr>)}
              {!c.runs.length && <tr><td colSpan={4} className="muted">측정 없음</td></tr>}</tbody></table></div>
          <h3>정답 표본 매기기</h3><Samples version={c.model_prompt_version_id} />
        </>} />
    </div>
  );
}
export default function Validate() { return <Guard perm="validate.manage" title="판정 재검증"><Inner /></Guard>; }
