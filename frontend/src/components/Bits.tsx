import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api';
import { useAuth } from '../auth';

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  const e = error as ApiError;
  return <div className="err" role="alert">{e.detail ?? String(e)}{e.code?.startsWith('GATE_') && <> · <b>{e.code.replace('GATE_', '')}</b> 해제 주체: {e.extra?.releaser}</>}</div>;
}
export function GateBlock({ code, reason, releaser }: { code: string; reason: string; releaser?: string }) {
  return <div className="gate" role="status"><b>{code} 차단</b> — {reason}{releaser && <span className="note"> (해제: {releaser})</span>}</div>;
}
// 권한이 없거나 로그인하지 않았으면 안내(서버도 같은 권한으로 막는다)
export function Guard({ perm, children, title }: { perm: string | string[]; children: ReactNode; title: string }) {
  const { user, ready, can } = useAuth();
  if (!ready) return <div className="wrap muted">불러오는 중…</div>;
  const perms = Array.isArray(perm) ? perm : [perm];
  if (!user) return <div className="wrap"><h1 className="page">{title}</h1><div className="card">이 화면은 로그인한 뒤 쓸 수 있습니다. <b>오른쪽 위 「로그인」</b>을 눌러 주세요.</div></div>;
  if (!perms.some(can)) return <div className="wrap"><h1 className="page">{title}</h1><div className="card">현재 역할(<b>{user.role_label}</b>)에는 이 화면 권한이 없습니다. <Link to="/">대시보드로</Link></div></div>;
  return <>{children}</>;
}
export function Flash({ msg }: { msg: string | null }) {
  const [v, setV] = useState(msg);
  useEffect(() => { setV(msg); if (msg) { const t = setTimeout(() => setV(null), 4000); return () => clearTimeout(t); } }, [msg]);
  return v ? <div className="okmsg" role="status">{v}</div> : null;
}
export function Meter({ parts }: { parts: { v: number; c: string; label: string }[] }) {
  const t = parts.reduce((a, b) => a + b.v, 0) || 1;
  return <div className="meter" role="img" aria-label={parts.map((p) => `${p.label} ${p.v}`).join(', ')}>{parts.map((p) => <i key={p.label} style={{ width: `${(p.v / t) * 100}%`, background: p.c }} />)}</div>;
}
