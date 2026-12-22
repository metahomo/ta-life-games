import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { ApiError } from '../api';

// 우측 상단 로그인(FR-003): 아이디·비밀번호 → 현재 사용자·역할 표시 → 로그아웃
const DEMO = [['learner1', '학습자'], ['instructor', '교수자'], ['researcher', '연구자'], ['writer', '작가'], ['itadmin', '전산 담당'], ['operator', '운영 주체']];

export function LoginBar() {
  const { user, login, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) first.current?.focus(); }, [open]);
  useEffect(() => {
    const f = (e: MouseEvent) => { if (open && ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f);
  }, [open]);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await login(u.trim(), p); setOpen(false); setP(''); } catch (x) { setErr((x as ApiError).detail); } finally { setBusy(false); }
  };
  if (user) return (
    <div className="userbox">
      <div className="userchip" aria-label={`${user.display_name}, 역할 ${user.role_label}`}>
        <span>{user.display_name}</span>
        <span className={`rolebadge ${user.role === 'learner' ? '' : 'admin'}`}>{user.role_label}</span>
      </div>
      <button className="btn ghost sm" onClick={async () => { await logout(); nav('/'); }}>로그아웃</button>
    </div>
  );
  return (
    <div className="userbox" ref={ref} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <button className="btn primary sm" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((v) => !v)}>로그인</button>
      {open && (
        <div className="loginpop" role="dialog" aria-label="로그인">
          <h2>로그인</h2>
          <form onSubmit={submit}>
            <div className="field"><label htmlFor="lu">아이디</label><input id="lu" ref={first} autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} required /></div>
            <div className="field"><label htmlFor="lp">비밀번호</label><input id="lp" type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} required /></div>
            {err && <div className="err" role="alert">{err}</div>}
            <button className="btn primary" style={{ width: '100%' }} disabled={busy}>{busy ? '확인 중…' : '로그인'}</button>
          </form>
          <div className="demo">시험 계정(비밀번호는 운영 주체에게 받은 공용 시험 비밀번호):<br />
            {DEMO.map(([id, n]) => <button key={id} type="button" onClick={() => { setU(id); document.getElementById('lp')?.focus(); }}>{n} · {id}</button>)}
          </div>
        </div>
      )}
    </div>
  );
}
