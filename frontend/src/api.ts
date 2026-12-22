// API 호출은 상대경로 /api 만(배포 조건). 오류는 {detail, code} 를 그대로 올린다.
export class ApiError extends Error {
  constructor(public status: number, public code: string, public detail: string, public extra: any = {}) { super(detail); }
}
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
    headers: opts.body !== undefined ? { 'content-type': 'application/json' } : {},
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
  });
  const text = await r.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!r.ok) throw new ApiError(r.status, data?.code ?? 'HTTP', data?.detail ?? `요청 실패(${r.status})`, data);
  return data as T;
}
export const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(Number(v) * 100)}%`);
export const day = (s?: string | null) => (s ? s.slice(0, 16).replace('T', ' ') : '—');
