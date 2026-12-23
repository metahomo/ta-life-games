import { useState } from 'react';
import { useApi } from '../hooks';
import { api, day } from '../api';
import { useAuth } from '../auth';
import { ErrorBox, Flash, Guard } from '../components/Bits';
import { MasterDetail } from '../components/MasterDetail';

function Inner() {
  const { user: me } = useAuth();
  const d = useApi<any>('/users');
  const pol = useApi<any[]>('/policies');
  const [err, setErr] = useState<unknown>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [nu, setNu] = useState({ username: '', display_name: '', password: '', role: 'learner' });
  const run = async (f: () => Promise<any>, ok: string) => { setErr(null); try { await f(); setMsg(ok); d.reload(); pol.reload(); } catch (e) { setErr(e); } };
  if (!d.data) return <div className="wrap">{d.error ? <ErrorBox error={d.error} /> : '불러오는 중…'}</div>;
  const roles = d.data.roles;
  const label = (r: string) => roles.find((x: any) => x.role === r)?.label ?? r;
  return (
    <div className="wrap">
      <h1 className="page">사용자·권한 <span className="tag gray">RBAC</span></h1>
      <p className="lead">역할마다 권한 목록이 있고, 모든 API 가 서버에서 권한을 검사합니다. 역할 변경은 연구자와 운영 주체만 할 수 있습니다.</p>
      <Flash msg={msg} /><ErrorBox error={err} />
      <MasterDetail items={d.data.users} keyOf={(u: any) => u.user_id} header={<>계정 {d.data.users.length}개</>}
        renderItem={(u: any) => <><div className="t">{u.display_name} <span className={`tag ${u.role === 'learner' ? '' : 'warn'}`}>{label(u.role)}</span>{!u.active && <span className="tag gray">비활성</span>}{u.locked_until && <span className="tag no">잠김</span>}</div><div className="s">{u.username} · 최근 로그인 {day(u.last_login)}</div></>}
        renderDetail={(u: any) => <>
          <h2 style={{ marginTop: 0 }}>{u.display_name}</h2>
          <p className="note">아이디 <code>{u.username}</code>{u.local_alias && <> · 학습자 별칭 {u.local_alias}</>} · 만든 날 {day(u.created_at)}</p>
          <div className="row"><label htmlFor="rl" style={{ margin: 0 }}>역할</label>
            <select id="rl" style={{ width: 200 }} value={u.role} disabled={u.user_id === me?.id} onChange={(e) => run(() => api(`/users/${u.user_id}`, { method: 'PUT', body: { role: e.target.value } }), '역할을 바꿨습니다')}>
              {roles.map((r: any) => <option key={r.role} value={r.role} disabled={r.role === 'learner' && !u.local_alias}>{r.label}</option>)}</select>
            <button className="btn ghost" disabled={u.user_id === me?.id} onClick={() => run(() => api(`/users/${u.user_id}`, { method: 'PUT', body: { active: !u.active } }), u.active ? '비활성화했습니다' : '활성화했습니다')}>{u.active ? '비활성화' : '활성화'}</button>
            {u.locked_until && <button className="btn secondary" onClick={() => run(() => api(`/users/${u.user_id}`, { method: 'PUT', body: { unlock: true } }), '잠금을 풀었습니다')}>잠금 해제</button>}</div>
          <h3>이 역할의 권한</h3><div className="row">{roles.find((r: any) => r.role === u.role)?.perms.map((p: string) => <code key={p}>{p}</code>)}</div>
        </>} />
      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card"><h3>새 계정</h3>
          <div className="grid g2"><div className="field"><label htmlFor="nu1">아이디</label><input id="nu1" value={nu.username} onChange={(e) => setNu({ ...nu, username: e.target.value })} /></div><div className="field"><label htmlFor="nu2">표시 이름</label><input id="nu2" value={nu.display_name} onChange={(e) => setNu({ ...nu, display_name: e.target.value })} /></div>
            <div className="field"><label htmlFor="nu3">비밀번호(8자 이상)</label><input id="nu3" type="password" autoComplete="new-password" value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} /></div><div className="field"><label htmlFor="nu4">역할</label><select id="nu4" value={nu.role} onChange={(e) => setNu({ ...nu, role: e.target.value })}>{roles.map((r: any) => <option key={r.role} value={r.role}>{r.label}</option>)}</select></div></div>
          <button className="btn primary" onClick={() => run(() => api('/users', { body: nu }), '계정을 만들었습니다')}>만들기</button></div>
        <div className="card"><h3>역할별 권한표</h3><div className="tablewrap" tabIndex={0} role="region" aria-label="표 (가로·세로로 스크롤할 수 있음)"><table><thead><tr><th>역할</th><th>권한</th></tr></thead><tbody>{roles.map((r: any) => <tr key={r.role}><td>{r.label}</td><td>{r.perms.map((p: string) => <code key={p} style={{ marginRight: 4 }}>{p}</code>)}</td></tr>)}</tbody></table></div></div>
      </div>
      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card"><h3>정책값</h3><p className="note">비우면 안전한 쪽으로 동작합니다(확신 하한 없음 → 판정 미기록, 집단 기준 없음 → 수치 가림).</p>
          <div className="tablewrap" tabIndex={0} role="region" aria-label="표 (가로·세로로 스크롤할 수 있음)"><table><tbody>{(pol.data ?? []).map((p: any) => <tr key={p.policy_key}><td><code>{p.policy_key}</code></td><td><input aria-label={p.policy_key} defaultValue={p.policy_value ?? ''} placeholder="미설정" style={{ minHeight: 36, padding: 4 }} onBlur={(e) => { if ((e.target.value || null) !== p.policy_value) run(() => api(`/policies/${p.policy_key}`, { method: 'PUT', body: { value: e.target.value } }), `${p.policy_key} 저장`); }} /></td></tr>)}</tbody></table></div></div>
        <div className="card"><h3>감사 기록</h3><div className="tablewrap" style={{ maxHeight: 420 }} tabIndex={0} role="region" aria-label="감사 기록 표"><table><thead><tr><th>시각</th><th>사용자</th><th>동작</th><th>대상</th></tr></thead><tbody>{d.data.audit.map((a: any) => <tr key={a.audit_id}><td className="note">{day(a.at)}</td><td>{a.username ?? '—'}</td><td><code>{a.action}</code></td><td className="note">{a.target}</td></tr>)}</tbody></table></div></div>
      </div>
    </div>
  );
}
export default function Users() { return <Guard perm="users.manage" title="사용자·권한"><Inner /></Guard>; }
