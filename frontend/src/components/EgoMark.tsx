// 자아상태 표지 — 색·약어·모양을 함께(FR-123)
const SYM: Record<string, [string, string]> = {
  CP: ['■', '비판적 부모'], NP: ['●', '양육적 부모'], A: ['◆', '어른'], FC: ['▲', '자유로운 어린이'],
  NC: ['△', '순응하는 어린이(긍정)'], AC: ['▼', '순응하는 어린이'], RC: ['✕', '반항하는 어린이'],
};
export const EGO_KEYS = Object.keys(SYM);
export const egoName = (k: string) => SYM[k]?.[1] ?? k;
export function EgoMark({ k, full }: { k: string | null | undefined; full?: boolean }) {
  if (!k) return <span className="muted">—</span>;
  const [sym, name] = SYM[k] ?? ['?', k];
  return <span className={`ego ${k.toLowerCase()}`} title={name}><span className="sym" aria-hidden>{sym}</span>{k}{full && <span style={{ fontWeight: 500 }}> {name}</span>}<span className="sr-only">{name}</span></span>;
}
const ROLE: Record<string, string> = { persecutor: '박해자', rescuer: '구원자', victim: '희생자' };
export const roleName = (r: string | null | undefined) => (r ? ROLE[r] ?? r : '—');
const FORMULA: Record<string, string> = { con: '미끼(콘)', gimmick: '약점(기믹)', response: '반응', switch: '전환', crossup: '혼란(크로스업)', payoff: '결말' };
export const formulaName = (f: string) => FORMULA[f] ?? f;
