import { useState } from 'react';
import { useApi } from '../hooks';
import { api, day } from '../api';
import { ErrorBox, Flash, Guard } from '../components/Bits';
import { MasterDetail } from '../components/MasterDetail';
import { EgoMark } from '../components/EgoMark';

function Inner() {
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const q = `/exports/eligible?from=${from}&to=${to}`;
  const el = useApi<any>(q, [q]);
  const list = useApi<any[]>('/exports');
  const [prev, setPrev] = useState<any>(null);
  const [err, setErr] = useState<unknown>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const go = async (confirm: boolean) => { setErr(null); try { const r = await api('/exports', { body: { from: from || undefined, to: to || undefined, confirm } }); if (confirm) { setMsg(`반출 묶음 #${r.batch_id} 를 만들었습니다 (${r.count}건)`); setPrev(null); list.reload(); } else setPrev(r); } catch (e) { setErr(e); } };
  return (
    <div className="wrap">
      <h1 className="page">익명 표본 반출 <span className="tag gray">S4 · UC7</span></h1>
      <p className="lead">동의가 유효한 기록만, 가명 키로만 내보냅니다. 키 대응표는 만들지 않으며 지운 항목을 익명화 내역으로 남깁니다. 동의를 요청하는 기능은 없습니다.</p>
      <Flash msg={msg} /><ErrorBox error={err} />
      <div className="card">
        <div className="row"><div><label htmlFor="f">시작일</label><input id="f" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div><div><label htmlFor="t">끝일</label><input id="t" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          <div className="spacer" />{el.data && <div><b style={{ fontSize: 22 }}>{el.data.count}</b>건 대상 · 제외 <b>{el.data.excluded}</b>건 · 가명 키 {el.data.keys.length}개</div>}</div>
        {el.data && <div className="row" style={{ marginTop: 8 }}>{el.data.keys.map((k: string) => <code key={k}>{k}</code>)}</div>}
        <div className="row" style={{ marginTop: 12 }}><button className="btn secondary" onClick={() => go(false)}>익명화 검토 요약</button>{prev && <button className="btn primary" onClick={() => go(true)}>확정하고 묶음 만들기</button>}</div>
        {prev && <div className="okmsg">{prev.count}건 반출 예정 · 제외 {prev.excluded}건 · 지울 항목: {prev.removed_fields.join(', ')}</div>}
      </div>
      <h2>반출 묶음</h2>
      <MasterDetail items={list.data ?? []} keyOf={(b: any) => b.batch_id} empty="아직 반출한 묶음이 없습니다"
        renderItem={(b: any) => <><div className="t">묶음 #{b.batch_id} <span className="tag">{b.items}건</span></div><div className="s">{day(b.exported_at)} · {b.requested_by_alias}</div></>}
        renderDetail={(b: any) => <>
          <h2 style={{ marginTop: 0 }}>묶음 #{b.batch_id}</h2>
          <p>범위 {b.range_note ?? '—'} · 항목 {b.items}건 · 반출 {day(b.exported_at)}</p>
          <h3>익명화 내역</h3><div className="row">{(b.removed ?? '').split(',').filter(Boolean).map((f: string) => <span key={f} className="tag gray">{f}</span>)}</div>
          <p><a className="btn primary" href={`/api/exports/${b.batch_id}/file`}>CSV 내려받기</a></p>
          <h3>표본 미리보기</h3>{el.data && <div className="tablewrap" tabIndex={0} role="region" aria-label="표 (가로·세로로 스크롤할 수 있음)"><table><thead><tr><th>가명 키</th><th>판정</th></tr></thead><tbody>{el.data.sample.slice(0, 8).map((s: any) => <tr key={s.judgment_id}><td><code>{s.key}</code></td><td><EgoMark k={s.ego_state} /></td></tr>)}</tbody></table></div>}
        </>} />
    </div>
  );
}
export default function Export() { return <Guard perm="export.manage" title="익명 반출"><Inner /></Guard>; }
