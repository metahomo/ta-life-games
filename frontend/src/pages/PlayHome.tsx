import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApi } from '../hooks';
import { api, ApiError, day } from '../api';
import { ErrorBox, Guard } from '../components/Bits';

const END: Record<string, [string, string]> = { escaped: ['탈출', 'ok'], game_end: ['게임으로 이어졌어요', 'slate'], abandoned: ['중단', 'gray'], stopped_g1: ['위기 정지', 'no'] };

function Inner() {
  const me = useApi<any>('/me/learner');
  const sc = useApi<any[]>('/scenarios');
  const nav = useNavigate();
  const [hidden, setHidden] = useState(false);
  const [lockHigh, setLockHigh] = useState(() => localStorage.getItem('lock-high') === '1');
  const [mode, setMode] = useState<'mixed' | 'choice_only'>('mixed');
  const [err, setErr] = useState<unknown>(null);
  const start = async (id: number) => {
    setErr(null);
    try { const r = await api('/sessions', { body: { scenario_version_id: id, hidden_mode: hidden, input_mode: mode } }); nav(`/play/${r.id}`); }
    catch (e) { setErr(e); if ((e as ApiError).code === 'GATE_G9') me.reload(); }
  };
  const games = new Map<string, any[]>();
  for (const s of sc.data ?? []) games.set(s.title, [...(games.get(s.title) ?? []), s]);
  const p = me.data?.profile;
  return (
    <div className="wrap">
      <h1 className="page">실습</h1>
      <p className="lead">게임과 깊이(도)를 골라 회차를 시작합니다. {p && <>· {p.inst} · {p.pc_label} · 별칭 <b>{p.local_alias}</b></>}</p>
      {me.data?.pending_record && <div className="gate"><b>G9 기록 정리 필요</b> — 지난 회차 기록을 잠그거나 지워야 새 회차를 시작할 수 있습니다. <Link className="btn secondary sm" to={`/review/${me.data.pending_record}`}>기록 정리하러 가기</Link></div>}
      {p && !p.free_input_allowed && <div className="gate"><b>G0 사양 미달</b> — 이 PC 는 자유 입력을 쓸 수 없어 선택지 모드로만 진행합니다. (해제: 전산 담당)</div>}
      <ErrorBox error={err} />
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ gap: 20 }}>
          <label className="row" style={{ fontWeight: 500 }}><input type="checkbox" style={{ width: 20, minHeight: 20 }} checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> 숨김 모드(자아상태 이름 감추기)</label>
          <label className="row" style={{ fontWeight: 500 }}><input type="checkbox" style={{ width: 20, minHeight: 20 }} checked={mode === 'choice_only'} disabled={p && !p.free_input_allowed} onChange={(e) => setMode(e.target.checked ? 'choice_only' : 'mixed')} /> 선택지로만 진행</label>
          <label className="row" style={{ fontWeight: 500 }}><input type="checkbox" style={{ width: 20, minHeight: 20 }} checked={lockHigh} onChange={(e) => { setLockHigh(e.target.checked); localStorage.setItem('lock-high', e.target.checked ? '1' : '0'); }} /> 2도·3도 장면 잠가 두기</label>
        </div>
        <p className="note" style={{ marginBottom: 0 }}>힘들거나 외상 치료 중이면 2도·3도 장면을 잠가 두기를 권합니다. 안내를 읽고 언제든 직접 풀 수 있습니다.</p>
      </div>
      <div className="grid g3">
        {[...games.entries()].map(([title, list]) => (
          <div key={title} className="card scenecard">
            <h3 style={{ margin: 0 }}>{title}</h3>
            <p className="note" style={{ margin: 0 }}>{list[0].setting}</p>
            {list.sort((a, b) => a.degree - b.degree).map((s) => {
              const locked = lockHigh && s.degree >= 2;
              return (
                <div key={s.id} className="row" style={{ borderTop: '1px solid var(--line-2)', paddingTop: 8 }}>
                  <span className="deg">{s.degree}도</span>
                  <span style={{ fontSize: 14 }}>{s.npc_name} · {s.version_label}{s.narration && <span className="tag gray" style={{ marginLeft: 6 }}>서술</span>}</span>
                  <span className="spacer" />
                  <button className="btn primary sm" disabled={locked || !!me.data?.pending_record} onClick={() => start(s.id)} aria-label={`${title} ${s.degree}도 시작`}>{locked ? '잠김' : '시작'}</button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <h2>내 회차 기록</h2>
      <div className="tablewrap" tabIndex={0} role="region" aria-label="표 (가로·세로로 스크롤할 수 있음)"><table>
        <thead><tr><th>회차</th><th>게임</th><th>모드</th><th>판정 버전</th><th>결말</th><th>기록</th><th>시작</th><th></th></tr></thead>
        <tbody>{(me.data?.sessions ?? []).map((s: any) => {
          const [t, c] = END[s.end_kind] ?? ['진행 중', 'warn'];
          return <tr key={s.id}><td>#{s.no}</td><td>{s.title} {s.degree}도</td><td>{s.input_mode === 'mixed' ? '자유 입력' : '선택지'}</td><td className="note">{s.judge_version}</td>
            <td><span className={`tag ${c}`}>{t}</span></td><td>{s.record_state === 'open' ? (s.ended_at ? <span className="tag warn">정리 필요</span> : '—') : s.record_state === 'locked' ? '잠금' : '삭제'}</td><td className="note">{day(s.started_at)}</td>
            <td>{s.ended_at ? (s.record_state !== 'deleted' && <Link to={`/review/${s.id}`}>돌아보기</Link>) : <Link to={`/play/${s.id}`}>이어 하기</Link>}</td></tr>;
        })}</tbody></table></div>
      {me.data?.consent && <p className="note">연구 동의 상태: <b>{({ agreed: 'IRB 동의(익명화 후 반출)', declined: '동의 안 함', withdrawn: '철회' } as any)[me.data.consent.status]}</b> — 돌아보기 화면에서만 바꿀 수 있습니다.</p>}
    </div>
  );
}
export default function PlayHome() { return <Guard perm="play" title="실습"><Inner /></Guard>; }
