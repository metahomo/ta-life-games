import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useApi } from '../hooks';
import { api, pct } from '../api';
import { ErrorBox, Flash, Guard } from '../components/Bits';
import { EgoMark, formulaName, roleName } from '../components/EgoMark';

const FEELS = ['차분해요', '답답해요', '속상해요', '뿌듯해요', '헷갈려요', '지쳤어요'];

function Inner() {
  const { id } = useParams();
  const r = useApi<any>(`/sessions/${id}/review`);
  const me = useApi<any>('/me/learner');
  const [feel, setFeel] = useState<string | null>(null);
  const [task, setTask] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const d = r.data;
  if (r.error) return <div className="wrap"><ErrorBox error={r.error} /></div>;
  if (!d) return <div className="wrap muted">불러오는 중…</div>;
  const record = async (action: string) => {
    if (action === 'delete' && !confirm('자유 입력 원문과 상대역 대사를 지웁니다. 되돌릴 수 없습니다.')) return;
    try { await api(`/sessions/${id}/record`, { body: { action } }); setMsg(action === 'lock' ? '기록을 잠갔습니다.' : '기록을 지웠습니다.'); r.reload(); me.reload(); } catch (e) { setErr(e); }
  };
  const consent = async (status: string) => { try { const x = await api('/consent', { method: 'PUT', body: { status } }); setMsg(`연구 동의: ${status === 'agreed' ? `IRB 동의 — 철회 기한 ${x.withdraw_deadline_days ?? '정책 미설정'}일` : status === 'declined' ? '동의 안 함' : '철회'}`); me.reload(); } catch (e) { setErr(e); } };
  const s = d.session;
  const recordBox = (
    <div className="card">
      <h3>기록 정리 {s.record_state === 'open' && <span className="tag warn">G9 · 다음 회차 전에 필요</span>}</h3>
      {s.record_state === 'open' ? <>
        <p className="note">같은 서비스를 여럿이 쓰면 남이 내 반응 기록을 볼 수 있어요. 잠그거나 지워 주세요.</p>
        <div className="row"><button className="btn primary" onClick={() => record('lock')}>기록 잠그기</button><button className="btn ghost" onClick={() => record('delete')}>기록 지우기</button></div>
      </> : <p>이 회차 기록은 <b>{s.record_state === 'locked' ? '잠겼습니다' : '지워졌습니다'}</b>. <Link to="/play">다음 회차로</Link></p>}
    </div>
  );
  const c = me.data?.consent?.status;
  const consentBox = (
    <div className="card">
      <h3>연구 동의</h3>
      <p className="note">동의는 성적·교수자 평가와 관계없습니다. 동의하면 개인을 알 수 없게 지운 기록만 가명 키로 연구에 쓰입니다.</p>
      <div className="row">
        <button className={`btn ${c === 'declined' || !c ? 'primary' : 'ghost'}`} onClick={() => consent('declined')}>동의 안 함</button>
        <button className={`btn ${c === 'agreed' ? 'primary' : 'ghost'}`} onClick={() => consent('agreed')}>IRB 동의 — 익명화 후 반출</button>
        {c === 'agreed' && <button className="btn ghost" onClick={() => consent('withdrawn')}>동의 철회</button>}
      </div>
    </div>
  );
  return (
    <div className="wrap" style={{ maxWidth: 1000 }}>
      <h1 className="page">돌아보기 · 회차 #{s.no}</h1>
      <p className="lead">{d.title} {d.degree}도 · {s.input_mode === 'mixed' ? '자유 입력' : '선택지'} 모드</p>
      <Flash msg={msg} /><ErrorBox error={err} />
      {d.skip_to_record ? <>
        <div className="calm"><b>{s.end_kind === 'stopped_g1' ? '위기 정지로 끝난 회차예요.' : '중간에 멈춘 회차예요.'}</b> 해설과 지표는 건너뛰고 기록 정리부터 할게요. 잠시 숨을 고르세요.</div>
        <div className="grid g2" style={{ marginTop: 16 }}>{recordBox}{consentBox}</div>
      </> : <>
        <div className="calm">
          <b>지금 느낌에 이름을 붙여 볼까요?</b> 잠깐 숨을 고르고 골라 보세요.
          <div className="feel" style={{ marginTop: 8 }}>{FEELS.map((f) => <button key={f} aria-pressed={feel === f} onClick={() => setFeel(f)}>{f}</button>)}</div>
        </div>
        <div className="grid g2" style={{ marginTop: 16 }}>
          <div className="card"><h3>{s.end_kind === 'escaped' ? '빠져나왔어요' : '게임으로 이어졌어요'}</h3><p>{d.ending}</p><p className="note">{d.debrief.summary}</p></div>
          <div className="card"><h3>빠져나올 수 있던 말</h3><p style={{ fontSize: 17 }}>{d.debrief.escape_model}</p><p className="note">{d.debrief.source}</p></div>
        </div>
        <h2>차례별 흐름</h2>
        <p className="note">{d.no_good_or_bad}</p>
        <div className="tablewrap" tabIndex={0} role="region" aria-label="표 (가로·세로로 스크롤할 수 있음)"><table>
          <thead><tr><th>#</th><th>공식 단계</th><th>나의 응답</th><th>자아상태</th><th>스스로 매김</th><th>역할 이동</th></tr></thead>
          <tbody>{d.turns.map((t: any) => <tr key={t.seq}><td>{t.seq}</td><td>{formulaName(t.formula_mark)}</td><td>{t.free_text ?? t.choice_text ?? '—'}{t.response_kind === 'choice' && <span className="tag gray" style={{ marginLeft: 4 }}>선택지</span>}</td>
            <td><EgoMark k={t.ego_shown} />{t.response_kind === 'free' && t.recorded && <span className="tag slate" style={{ marginLeft: 4 }}>참고값</span>}</td>
            <td>{t.self_ego_state ? <><EgoMark k={t.self_ego_state} />{t.mismatch && <span className="tag warn" style={{ marginLeft: 4 }}>판정과 달라요</span>}</> : '—'}</td><td>{roleName(t.to_role)}</td></tr>)}</tbody></table></div>
        <div className="grid g2" style={{ marginTop: 16 }}>
          <div className="card"><h3>포착</h3>{d.captures.length ? d.captures.map((c: any, i: number) => <div key={i}>#{c.seq} {formulaName(c.formula_mark)} — {c.is_correct ? '미끼·약점 자리에서 포착' : '조금 늦게 포착'}</div>) : <p className="note">이번 회차에는 포착 버튼을 쓰지 않았어요.</p>}<p className="note">힌트 {d.hints}번 사용 — 지표를 깎지 않아요.</p></div>
          <div className="card"><h3>나의 추이 <span className="note">같은 판정 버전끼리 · 모드별</span></h3>
            {d.trend.summary.map((x: any) => <div key={x.input_mode} className="row"><span className="tag gray">{x.input_mode === 'mixed' ? '자유 입력' : '선택지'}</span><span>포착 성공률 <b>{pct(x.capture_rate)}</b></span><span>탈출률 <b>{pct(x.escape_rate)}</b></span><span className="note">{x.session_count}회</span></div>)}
            {d.trend.other_version_count > 0 && <p className="note">판정 버전이 다른 회차 {d.trend.other_version_count}개는 비교에서 뺐어요.</p>}
            <p className="note">{d.metric_limit}</p></div>
        </div>
        <div className="card" style={{ marginTop: 16 }}><h3>실제 관계에서 해 볼 과제 <span className="note">(고르지 않아도 돼요)</span></h3><div className="feel">{d.tasks.map((t: string) => <button key={t} aria-pressed={task === t} onClick={() => setTask(task === t ? null : t)}>{t}</button>)}</div></div>
        <div className="grid g2" style={{ marginTop: 16 }}>{consentBox}{recordBox}</div>
      </>}
    </div>
  );
}
export default function Review() { return <Guard perm="review.self" title="돌아보기"><Inner /></Guard>; }
