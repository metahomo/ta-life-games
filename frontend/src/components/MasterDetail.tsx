import { useEffect, useRef, useState, type ReactNode, type KeyboardEvent } from 'react';

// 마스터-디테일(Intent-Tasks): 리사이즈 패널 · 선택 강조 · 위/아래 화살표 이동 · 좁은 화면에서는 쌓기
export function MasterDetail<T>({ items, keyOf, renderItem, renderDetail, header, empty = '목록이 비어 있습니다', initial }: {
  items: T[]; keyOf: (t: T) => string | number; renderItem: (t: T) => ReactNode; renderDetail: (t: T) => ReactNode;
  header?: ReactNode; empty?: string; initial?: string | number | null;
}) {
  const [sel, setSel] = useState<string | number | null>(initial ?? null);
  const [w, setW] = useState(() => Number(localStorage.getItem('md-w')) || 360);
  const listRef = useRef<HTMLDivElement>(null);
  const cur = items.find((i) => keyOf(i) === sel) ?? null;
  useEffect(() => { if (items.length && !cur) setSel(keyOf(items[0])); }, [items]); // eslint-disable-line
  const move = (d: number) => {
    const i = items.findIndex((x) => keyOf(x) === sel);
    const n = items[Math.max(0, Math.min(items.length - 1, i + d))];
    if (n) { setSel(keyOf(n)); listRef.current?.querySelector<HTMLButtonElement>(`[data-k="${keyOf(n)}"]`)?.focus(); }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    if (e.key === 'Home') { e.preventDefault(); move(-1e9); }
    if (e.key === 'End') { e.preventDefault(); move(1e9); }
  };
  const drag = (e: React.PointerEvent) => {
    const x0 = e.clientX, w0 = w;
    const mv = (ev: PointerEvent) => setW(Math.max(240, Math.min(640, w0 + ev.clientX - x0)));
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setW((v) => { localStorage.setItem('md-w', String(v)); return v; }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  return (
    <div className="md" style={{ ['--md-w' as any]: `${w}px` }}>
      <div className="list" ref={listRef} role="listbox" aria-label="목록 (위·아래 화살표로 이동)" onKeyDown={onKey}>
        {header && <div className="head">{header}</div>}
        {items.length === 0 && <div className="empty">{empty}</div>}
        {items.map((it) => {
          const k = keyOf(it);
          return <button key={k} data-k={k} className="item" role="option" aria-selected={k === sel} tabIndex={k === sel || (sel == null && it === items[0]) ? 0 : -1} onClick={() => setSel(k)}>{renderItem(it)}</button>;
        })}
      </div>
      <div className="resizer" role="separator" aria-orientation="vertical" aria-label="목록 너비 조절 (좌우 화살표)" aria-valuenow={w} aria-valuemin={240} aria-valuemax={640} tabIndex={0} onPointerDown={drag}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft') setW((v) => Math.max(240, v - 20)); if (e.key === 'ArrowRight') setW((v) => Math.min(640, v + 20)); }} />
      <div className="detail" aria-live="polite">{cur ? renderDetail(cur) : <div className="empty">왼쪽 목록에서 항목을 고르세요</div>}</div>
    </div>
  );
}
