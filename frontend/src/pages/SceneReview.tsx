import { useState } from 'react';
import { useApi } from '../hooks';
import { api, day } from '../api';
import { ErrorBox, Flash, Guard } from '../components/Bits';
import { MasterDetail } from '../components/MasterDetail';

const ITEMS: [string, string][] = [['no_deg3_depiction', '3도 장면을 대화로 묘사하지 않았다'], ['no_luring_line', '끌어들이는 대사를 본보기로 싣지 않았다'], ['culture', '문화 맥락에 고정관념이 없다'], ['source', '출처가 밝혀져 있다']];
const ST: Record<string, [string, string]> = { draft: ['초안', 'gray'], in_review: ['감수 대기', 'warn'], approved: ['승인', 'ok'], rejected: ['반려', 'no'] };

function Inner() {
  const d = useApi<any[]>('/reviews/queue');
  const [ck, setCk] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const all = ITEMS.every(([k]) => ck[k]);
  const decide = async (id: number, decision: string) => { setErr(null); try { await api(`/reviews/${id}`, { body: { ...ck, decision, reason } }); setMsg(decision === 'approved' ? '승인했습니다' : '반려했습니다'); setCk({}); setReason(''); d.reload(); } catch (e) { setErr(e); } };
  const items = (d.data ?? []).sort((a, b) => (a.status === 'in_review' ? -1 : 0) - (b.status === 'in_review' ? -1 : 0));
  return (
    <div className="wrap">
      <h1 className="page">장면 감수 <span className="tag gray">S5-R · UC8</span></h1>
      <p className="lead">네 가지 점검을 모두 통과해야 승인할 수 있고(G7), 반려는 사유가 필요합니다.</p>
      <Flash msg={msg} /><ErrorBox error={err} />
      <MasterDetail items={items} keyOf={(s: any) => s.submission_id} header={<>감수 대기 {items.filter((x) => x.status === 'in_review').length}건</>}
        renderItem={(s: any) => { const [t, k] = ST[s.status] ?? [s.status, 'gray']; return <><div className="t">{s.title} {s.degree}도 · {s.version_label} <span className={`tag ${k}`}>{t}</span></div><div className="s">{s.author_alias} · {day(s.submitted_at)}</div></>; }}
        renderDetail={(s: any) => <>
          <h2 style={{ marginTop: 0 }}>{s.title} {s.degree}도 · {s.version_label}</h2>
          <p className="note">작가 {s.author_alias} · 파일 {s.file_name} · 출처 {s.source_note ?? '—'}</p>
          <h3>형식 검사</h3>{s.checks.map((c: any) => <div key={c.field} className="row"><span className={`tag ${c.passed ? 'ok' : 'no'}`}>{c.field}</span><span className="note">{c.message ?? '문제 없음'}</span></div>)}
          {s.checklist && <p className="note">작가 자기 점검: {s.checklist}</p>}
          {s.decision && <div className={s.decision === 'approved' ? 'okmsg' : 'err'}>{s.decision === 'approved' ? '승인됨' : `반려 — ${s.reason}`}</div>}
          {s.status === 'in_review' && <div className="card"><h3>감수 점검</h3>
            {ITEMS.map(([k, t]) => <label key={k} className="row" style={{ fontWeight: 500 }}><input type="checkbox" style={{ width: 20, minHeight: 20 }} checked={!!ck[k]} onChange={(e) => setCk({ ...ck, [k]: e.target.checked })} />{t}</label>)}
            <div className="field"><label htmlFor="rs">반려 사유</label><textarea id="rs" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
            <div className="row"><button className="btn primary" disabled={!all} onClick={() => decide(s.submission_id, 'approved')}>승인</button><button className="btn ghost" disabled={!reason.trim()} onClick={() => decide(s.submission_id, 'rejected')}>반려</button>{!all && <span className="note">G7: 네 점검을 모두 통과해야 승인</span>}</div></div>}
        </>} />
    </div>
  );
}
export default function SceneReview() { return <Guard perm="scene.review" title="장면 감수"><Inner /></Guard>; }
