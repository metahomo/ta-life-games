import { useState } from 'react';
import { useApi } from '../hooks';
import { api, day } from '../api';
import { useAuth } from '../auth';
import { ErrorBox, Flash, GateBlock, Guard } from '../components/Bits';
import { MasterDetail } from '../components/MasterDetail';

// S0 설치·갱신(UC_09) — 전산 담당(운영 주체는 보기만)
async function sha256(t: string) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }

function Inner() {
  const { can } = useAuth();
  const edit = can('install.manage');
  const d = useApi<any>('/install/profiles');
  const [err, setErr] = useState<unknown>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [mem, setMem] = useState('16384'); const [spd, setSpd] = useState('30');
  const [pv, setPv] = useState('pkg-2026.3'); const [man, setMan] = useState('lgpp bundle 2026.3\nscenes: 8\nglossary: g-2026.2');
  const [ct, setCt] = useState({ kind: 'crisis_center', text: '' });
  const run = async (f: () => Promise<any>, ok: string) => { setErr(null); try { await f(); setMsg(ok); d.reload(); } catch (e) { setErr(e); } };
  if (!d.data) return <div className="wrap">{d.error ? <ErrorBox error={d.error} /> : '불러오는 중…'}</div>;
  return (
    <div className="wrap">
      <h1 className="page">설치·갱신 <span className="tag gray">S0 · UC9</span></h1>
      <p className="lead">실습실 PC 마다 사양을 진단해 모델 크기와 자유 입력 허용을 정하고, 갱신 꾸러미와 위기 지원 연락처를 관리합니다. 사양 기준: 메모리 {d.data.spec_min.memory_mb ?? '미설정'}MB · 속도 {d.data.spec_min.speed ?? '미설정'}</p>
      <Flash msg={msg} /><ErrorBox error={err} />
      <MasterDetail items={d.data.profiles} keyOf={(p: any) => p.install_profile_id} header={<>PC {d.data.profiles.length}대</>}
        renderItem={(p: any) => <><div className="t">{p.pc_label}{p.g0_open > 0 && <span className="tag warn">G0</span>}{!p.installed_at && <span className="tag gray">설치 전</span>}</div><div className="s">{p.institution} · 학습자 {p.learners} · {p.model_size ?? '모델 미정'}</div></>}
        renderDetail={(p: any) => {
          const contacts = d.data.contacts.filter((c: any) => c.institution_id === p.institution_id);
          return <>
            <h2 style={{ marginTop: 0 }}>{p.pc_label}</h2>
            {p.g0_open > 0 && <GateBlock code="G0" reason="사양 미달로 자유 입력을 끄고 선택지 모드로 운영합니다." releaser="전산 담당·연구자·운영 주체" />}
            <div className="grid g3">
              <div className="card"><div className="note">메모리</div><b>{p.memory_measured ?? '—'}</b></div>
              <div className="card"><div className="note">속도 · 응답</div><b>{p.speed_measured ?? '—'} · {p.response_ms ? `${(p.response_ms / 1000).toFixed(1)}초` : '—'}</b></div>
              <div className="card"><div className="note">모델 · 자유 입력</div><b>{p.model_size ?? '—'} · {p.free_input_allowed ? '허용' : '선택지만'}</b></div>
            </div>
            <p className="note">진단 {day(p.diagnosed_at)} · 설치 완료 {day(p.installed_at)}</p>
            {edit && <div className="card"><h3>사양 진단</h3><div className="row"><div style={{ flex: 1 }}><label htmlFor="mem">메모리(MB)</label><input id="mem" value={mem} onChange={(e) => setMem(e.target.value)} inputMode="numeric" /></div><div style={{ flex: 1 }}><label htmlFor="spd">속도 지수</label><input id="spd" value={spd} onChange={(e) => setSpd(e.target.value)} inputMode="numeric" /></div>
              <button className="btn primary" style={{ alignSelf: 'flex-end' }} onClick={() => run(() => api('/install/diagnose', { body: { install_profile_id: p.install_profile_id, memory_mb: Number(mem), speed: Number(spd) } }), '진단 결과를 저장했습니다')}>진단 저장</button></div></div>}
            <h3>꾸러미 적용 이력</h3>
            <div className="tablewrap" tabIndex={0} role="region" aria-label="표 (가로·세로로 스크롤할 수 있음)"><table><thead><tr><th>판본</th><th>용어표</th><th>판정 버전</th><th>적용</th></tr></thead><tbody>{p.applies.map((a: any) => <tr key={a.package_apply_id}><td>{a.package_version}</td><td>{a.glossary}</td><td>{a.judge}</td><td>{day(a.applied_at)}</td></tr>)}</tbody></table></div>
            {edit && <div className="card" style={{ marginTop: 12 }}><h3>갱신 꾸러미 적용</h3><div className="field"><label htmlFor="pv">판본</label><input id="pv" value={pv} onChange={(e) => setPv(e.target.value)} /></div><div className="field"><label htmlFor="man">꾸러미 목록(해시 대조)</label><textarea id="man" value={man} onChange={(e) => setMan(e.target.value)} /></div>
              <button className="btn secondary" onClick={() => run(async () => api('/install/packages', { body: { install_profile_id: p.install_profile_id, package_version: pv, manifest: man, sha256: await sha256(man) } }), '꾸러미를 적용했습니다')}>해시 확인 후 적용</button>
              <button className="btn ghost" style={{ marginLeft: 8 }} onClick={() => run(() => api('/install/packages', { body: { install_profile_id: p.install_profile_id, package_version: pv, manifest: man, sha256: '0' } }), '')}>손상 꾸러미 시험</button></div>}
            <h3>위기 지원 연락처 <span className="note">(정지 화면에 실림)</span></h3>
            {contacts.length ? contacts.map((c: any) => <div key={c.help_contact_id} className="row"><span className="tag">{c.contact_kind === 'crisis_center' ? '위기 지원 기관' : '학교 상담실'}</span>{c.contact_text}<span className="note">확인 {day(c.confirmed_at)}</span></div>) : <div className="err">연락처가 없어 설치를 마칠 수 없습니다.</div>}
            {edit && <div className="row" style={{ marginTop: 8 }}><select aria-label="연락처 종류" style={{ width: 160 }} value={ct.kind} onChange={(e) => setCt({ ...ct, kind: e.target.value })}><option value="crisis_center">위기 지원 기관</option><option value="school_counsel">학교 상담실</option></select>
              <input aria-label="연락처 내용" style={{ flex: 1 }} placeholder="예: 학생상담센터 내선 2580" value={ct.text} onChange={(e) => setCt({ ...ct, text: e.target.value })} />
              <button className="btn secondary" onClick={() => run(() => api('/install/contacts', { method: 'PUT', body: { institution_id: p.institution_id, contact_kind: ct.kind, contact_text: ct.text } }), '연락처를 저장했습니다')}>저장</button>
              <button className="btn primary" onClick={() => run(() => api('/install/complete', { body: { install_profile_id: p.install_profile_id } }), '설치를 완료했습니다')}>설치 완료</button></div>}
          </>;
        }} />
    </div>
  );
}
export default function Install() { return <Guard perm={['install.manage', 'install.view']} title="설치·갱신"><Inner /></Guard>; }
