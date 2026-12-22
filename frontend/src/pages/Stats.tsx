import { useState } from 'react';
import { useApi } from '../hooks';
import { api, day, pct } from '../api';
import { useAuth } from '../auth';
import { ErrorBox, Flash, Guard } from '../components/Bits';
import { MasterDetail } from '../components/MasterDetail';

function Inner() {
  const { can } = useAuth();
  const [period, setPeriod] = useState('');
  const d = useApi<any>(`/stats/groups?period=${period}`, [period]);
  const disc = useApi<any[]>('/teaching/discussions');
  const [op, setOp] = useState({ institution_id: 1, period_label: '2026-12', body: '' });
  const [rp, setRp] = useState('2026-12');
  const [err, setErr] = useState<unknown>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const run = async (f: () => Promise<any>, ok: (r: any) => string) => { setErr(null); try { const r = await f(); setMsg(ok(r)); d.reload(); } catch (e) { setErr(e); } };
  if (!d.data) return <div className="wrap">{d.error ? <ErrorBox error={d.error} /> : '불러오는 중…'}</div>;
  const x = d.data;
  return (
    <div className="wrap">
      <h1 className="page">기관 집단 통계 <span className="tag gray">S6 · UC10</span></h1>
      <p className="lead">개인을 지운 회차 묶음 수치만 봅니다. 학습자가 {x.group_min_size ?? '(미설정)'}명보다 적은 묶음은 가립니다(G8). 위기 정지·중단 회차는 빠집니다.</p>
      <Flash msg={msg} /><ErrorBox error={err} />
      <div className="row" style={{ marginBottom: 12 }}><label htmlFor="pd" style={{ margin: 0 }}>기간</label><input id="pd" type="month" style={{ width: 180 }} value={period} onChange={(e) => setPeriod(e.target.value)} />{period && <button className="btn ghost sm" onClick={() => setPeriod('')}>전체</button>}</div>
      <div className="tablewrap" tabIndex={0} role="region" aria-label="표 (가로·세로로 스크롤할 수 있음)"><table>
        <thead><tr><th>기관</th><th>입력 모드</th><th>판정 버전</th><th>회차</th><th>학습자</th><th>포착 성공률</th><th>탈출률</th></tr></thead>
        <tbody>{x.rows.map((r: any, i: number) => <tr key={i}><td>{r.institution}</td><td>{r.input_mode === 'mixed' ? '자유 입력' : '선택지'}</td><td className="note">{r.judge_version}</td><td>{r.session_count}</td>
          {r.blocked ? <td colSpan={3}><span className="tag warn">차단 · G8 집단 크기 미달</span></td> : <><td>{r.learner_count}</td><td><b>{pct(r.capture_rate)}</b></td><td><b>{pct(r.escape_rate)}</b></td></>}</tr>)}
          {!x.rows.length && <tr><td colSpan={7} className="muted">해당 기간 회차가 없습니다</td></tr>}</tbody></table></div>
      <p className="note">{x.metric_limit} 판정 버전이 다른 묶음끼리는 견주지 않습니다.</p>
      <div className="grid g2" style={{ marginTop: 12 }}>
        <div className="card"><h3>장면별 결말</h3><div className="tablewrap" tabIndex={0} role="region" aria-label="표 (가로·세로로 스크롤할 수 있음)"><table><thead><tr><th>장면</th><th>회차</th><th>탈출</th><th>완결</th><th>중단</th></tr></thead>
          <tbody>{x.by_scene.map((s: any) => <tr key={s.title + s.degree}><td>{s.title} {s.degree}도</td>{s.blocked ? <td colSpan={4}><span className="tag warn">차단</span></td> : <><td>{s.n}</td><td>{s.escaped}</td><td>{s.game_end}</td><td>{s.abandoned}</td></>}</tr>)}</tbody></table></div></div>
        <div className="card"><h3>학기 보고</h3>
          {can('report.create') && <div className="row" style={{ marginBottom: 8 }}><input aria-label="보고 기간" type="month" style={{ width: 180 }} value={rp} onChange={(e) => setRp(e.target.value)} /><button className="btn secondary" onClick={() => run(() => api('/group-reports', { body: { period_label: rp } }), (r) => `보고 ${r.saved}묶음 저장 · 가린 묶음 ${r.blocked}`)}>보고 고정 저장</button></div>}
          <div className="tablewrap" tabIndex={0} role="region" aria-label="표 (가로·세로로 스크롤할 수 있음)"><table><thead><tr><th>기간</th><th>기관</th><th>모드</th><th>회차</th><th>포착</th><th>탈출</th></tr></thead>
            <tbody>{x.reports.map((r: any) => <tr key={r.report_id}><td>{r.period_label}</td><td>{r.institution}</td><td>{r.input_mode === 'mixed' ? '자유' : '선택지'}</td><td>{r.session_count}</td><td>{pct(r.capture_rate)}</td><td>{pct(r.escape_rate)}</td></tr>)}</tbody></table></div></div>
      </div>
      <h2>수업 의견</h2>
      {can('stats.opinion') && <div className="card row" style={{ marginBottom: 12 }}><select aria-label="기관" style={{ width: 180 }} value={op.institution_id} onChange={(e) => setOp({ ...op, institution_id: Number(e.target.value) })}><option value={1}>한○ 상담대학원</option><option value={2}>새○ 상담연수원</option></select>
        <input aria-label="기간" style={{ width: 120 }} value={op.period_label} onChange={(e) => setOp({ ...op, period_label: e.target.value })} /><input aria-label="의견" style={{ flex: 1 }} placeholder="수업 운영 의견 (개인 정보 쓰지 않기)" value={op.body} onChange={(e) => setOp({ ...op, body: e.target.value })} />
        <button className="btn secondary" onClick={() => run(() => api('/stats/opinions', { body: op }), () => '의견을 남겼습니다')}>남기기</button></div>}
      <div className="grid g3">{x.opinions.map((o: any) => <div key={o.opinion_id} className="card"><div className="note">{o.institution} · {o.period_label} · {day(o.written_at)}</div><p style={{ marginBottom: 0 }}>{o.body}</p></div>)}</div>
      <h2>장면별 토론 묶음 <span className="note">(교수자 교안)</span></h2>
      <MasterDetail items={disc.data ?? []} keyOf={(s: any) => `${s.title}-${s.degree}`}
        renderItem={(s: any) => <><div className="t">{s.title} <span className="deg">{s.degree}도</span></div><div className="s">{s.version}</div></>}
        renderDetail={(s: any) => <><h2 style={{ marginTop: 0 }}>{s.title} {s.degree}도</h2><p className="note">{s.setting}</p><p>{s.summary}</p><div className="coach"><b>탈출 대사 본보기</b><span>{s.escape_model}</span></div><h3>토론 질문</h3><ol>{s.discussion.map((q: string) => <li key={q}>{q}</li>)}</ol></>} />
    </div>
  );
}
export default function Stats() { return <Guard perm="stats.view" title="집단 통계"><Inner /></Guard>; }
