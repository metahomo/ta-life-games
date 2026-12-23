import { Link } from 'react-router-dom';
import { useApi } from '../hooks';
import { useAuth } from '../auth';
import { pct, day } from '../api';
import { Meter } from '../components/Bits';

// 메인 대시보드(FR-001·002): 서비스 전반을 한눈에 — 지표 8종, 기능 지도, 역할별 진입, 최근 추이. 개인 단위 수치 없음
const FEATURES = [
  { to: '/play', perm: 'play', uc: 'UC1·2·3·4', s: 'S1', t: '게임 회차 실습', d: '상대역과 대화하며 미끼·약점을 포착하고 어른자아로 빠져나오는 연습' },
  { to: '/play', perm: 'review.self', uc: 'UC5', s: 'S2', t: '돌아보기·기록 보호', d: '해설과 탈출 대사 본보기, 같은 판정 버전끼리의 추이, 잠금·삭제' },
  { to: '/admin/crisis', perm: 'crisis.resume', uc: 'UC4', s: 'S1-X', t: '위기 정지 확인', d: '위기 신호로 멈춘 회차의 재개 확인 — 학습자 원문은 보이지 않음' },
  { to: '/admin/validate', perm: 'validate.manage', uc: 'UC6', s: 'S3', t: '판정 일치율 재검증', d: '연구자 정답 표본으로 모델·프롬프트 버전을 재고 승인' },
  { to: '/admin/export', perm: 'export.manage', uc: 'UC7', s: 'S4', t: '익명 표본 반출', d: '동의가 유효한 기록만 가명 키로, 익명화 내역과 함께' },
  { to: '/admin/scenes/write', perm: 'scene.submit', uc: 'UC8', s: 'S5-W', t: '장면 제출', d: 'stage·effect·hint·debrief 형식 검사 후 감수 요청' },
  { to: '/admin/scenes/review', perm: 'scene.review', uc: 'UC8', s: 'S5-R', t: '장면 감수', d: '3도 묘사·끌어들이는 대사·문화 맥락·출처 네 가지 점검' },
  { to: '/admin/install', perm: 'install.manage', uc: 'UC9', s: 'S0', t: '설치·갱신', d: '실습실 PC 사양 진단, 꾸러미 적용, 위기 지원 연락처' },
  { to: '/admin/stats', perm: 'stats.view', uc: 'UC10', s: 'S6', t: '기관 집단 통계', d: '개인을 지운 묶음 수치와 수업 의견, 토론 묶음' },
  { to: '/admin/users', perm: 'users.manage', uc: '공통', s: 'RBAC', t: '사용자·권한', d: '계정과 역할, 역할별 권한표, 감사 기록' },
];
const ROLES = [
  ['학습자', '실습 · 돌아보기 · 동의', 'learner'], ['교수자', '위기 재개 · 집단 통계 · 보고', 'instructor'], ['연구자', '최상위 · 연구와 관리 전체', 'researcher'],
  ['작가', '장면 제출', 'writer'], ['전산 담당', '설치·갱신', 'it_admin'], ['운영 주체', '최상위 · 연구와 관리 전체 · 실습', 'operator'],
];

export default function Dashboard() {
  const { data: d, error } = useApi<any>('/dashboard');
  const { user, can } = useAuth();
  if (error) return <div className="wrap"><div className="err">대시보드를 불러오지 못했습니다: {error.detail}</div></div>;
  if (!d) return <div className="wrap muted">불러오는 중…</div>;
  const k = d.kpi;
  // 최근 14일 축을 빈 날 포함으로 채운다
  const byDay = new Map(d.weekly.map((w: any) => [w.d, w.n]));
  const days = Array.from({ length: 14 }, (_, i) => { const t = new Date(Date.now() - (13 - i) * 864e5); const k = `${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; return { d: k, n: Number(byDay.get(k) ?? 0) }; });
  const maxW = Math.max(1, ...days.map((w) => w.n));
  const s = k.sessions;
  return (
    <div className="wrap">
      <section className="hero" aria-labelledby="hero-t">
        <div>
          <h1 id="hero-t">{d.service.name}</h1>
          <p>{d.service.subtitle} — 심리게임이 1도·2도·3도로 깊어지는 흐름을 대화로 겪으며, 게임에 들어서는 순간을 <b>포착</b>하고 <b>어른자아</b>로 빠져나오는 연습을 합니다.</p>
          <div className="notice">{d.service.notice} 위기 감지가 모든 위기를 잡지는 못합니다.</div>
          <div className="flow" aria-label="실습 흐름">{['고지 확인', '장면 대화', '포착·힌트·삼각형', '자유 입력 판정', '결말 또는 탈출', '돌아보기', '기록 잠금·삭제'].map((x, i) => <span key={x}>{i + 1}. {x}</span>)}</div>
        </div>
        <div className="card" style={{ background: 'rgba(255,255,255,.96)' }}>
          {user ? <>
            <h3>{user.display_name} 님, 반갑습니다</h3>
            <p className="note">역할: <b>{user.role_label}</b> · 쓸 수 있는 기능은 아래 카드와 위 메뉴에 표시됩니다.</p>
            {can('play') ? <Link className="btn primary" to="/play">실습 시작하기</Link> : <a className="btn secondary" href="#features">내 업무로 가기</a>}
          </> : <>
            <h3>시작하기</h3>
            <p className="note">오른쪽 위 <b>로그인</b> 후 역할에 맞는 기능이 열립니다. 로그인하지 않아도 이 대시보드는 볼 수 있습니다.</p>
            <ul className="note" style={{ paddingLeft: 18, margin: 0 }}>{ROLES.map(([n, t]) => <li key={n}><b>{n}</b> — {t}</li>)}</ul>
          </>}
        </div>
      </section>

      <h2>운영 지표 <span className="note">(개인 단위 수치 없음)</span></h2>
      <div className="grid g4">
        <div className="card kpi"><span className="k">판본 · version</span><span className="v">{k.version.package ?? '미설치'}</span><span className="s">용어표 {k.version.glossary} · 위기 규칙 {k.version.crisis_rules}</span><span className="note">적용 {day(k.version.applied_at)}</span></div>
        <div className="card kpi"><span className="k">입력 모드 · mode</span><span className="v">{k.mode.mixed} <small className="muted" style={{ fontSize: 14 }}>자유 입력 PC</small></span><Meter parts={[{ v: k.mode.mixed, c: 'var(--teal)', label: '자유 입력 허용' }, { v: k.mode.choice_only, c: 'var(--amber)', label: '선택지 전용' }]} /><span className="s">선택지 전용 {k.mode.choice_only}대 (G0)</span></div>
        <div className="card kpi"><span className="k">판정 모델 · model</span><span className="v" style={{ fontSize: 20 }}>{k.model ? `${k.model.name}` : '승인 없음'}</span><span className="s">{k.model?.prompt} · 연구자 일치율 <b>{pct(k.model?.agreement_rate)}</b></span><span className="tag slate" style={{ alignSelf: 'flex-start' }}>참고값</span></div>
        <div className="card kpi"><span className="k">열린 게이트 · gates</span><span className="v">{k.gates.reduce((a: number, g: any) => a + g.n, 0)}</span><div className="row">{k.gates.map((g: any) => <span key={g.code} className={`tag ${g.code === 'G1' ? 'no' : 'warn'}`} title={g.name}>{g.code} {g.name} {g.n}</span>)}</div></div>
        <div className="card kpi"><span className="k">회차 · sessions</span><span className="v">{s.total}</span><Meter parts={[{ v: s.escaped, c: 'var(--teal)', label: '탈출' }, { v: s.game_end, c: 'var(--slate)', label: '게임 완결' }, { v: s.abandoned, c: 'var(--line)', label: '중단' }, { v: s.stopped, c: 'var(--stop)', label: '위기 정지' }]} /><span className="s">탈출 {s.escaped} · 완결 {s.game_end} · 중단 {s.abandoned} · 정지 {s.stopped} · 진행 {s.active}</span></div>
        <div className="card kpi"><span className="k">장면 감수 · review</span><span className="v">{k.review.approved}<small className="muted" style={{ fontSize: 14 }}> 승인 장면</small></span><span className="s">감수 대기 {k.review.in_review} · 초안 {k.review.draft} · 반려 {k.review.rejected}</span></div>
        <div className="card kpi"><span className="k">위기 연락처 · contact</span><span className="v">{k.contact.with_contact}/{k.contact.institutions}</span><span className="s">연락처를 등록한 기관 · 확인 기한 지남 {k.contact.stale}건</span></div>
        <div className="card kpi"><span className="k">정책값 · policy</span><span className="v">{k.policy.total - k.policy.unset.length}/{k.policy.total}</span><span className="s">미설정: {k.policy.unset.length ? k.policy.unset.join(', ') : '없음'}</span><span className="note">미설정이면 안전한 쪽으로 동작</span></div>
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>최근 2주 회차 시작</h3>
          <div className="bars" role="img" aria-label={`일별 회차 수: ${days.map((w) => `${w.d} ${w.n}`).join(', ')}`}>
            {days.map((w) => <div key={w.d} style={{ height: `${(w.n / maxW) * 100}%`, opacity: w.n ? 1 : 0.25 }}>{w.n > 0 && <span>{w.n}</span>}</div>)}
          </div>
          <div className="barlbl" aria-hidden>{days.map((w) => <span key={w.d}>{w.d.slice(3)}</span>)}</div>
        </div>
        <div className="card">
          <h3>게임별 완료 회차</h3>
          <div className="tablewrap" tabIndex={0} role="region" aria-label="표 (가로·세로로 스크롤할 수 있음)"><table><thead><tr><th>게임</th><th>완료</th><th>탈출</th><th>탈출 비율</th></tr></thead>
            <tbody>{d.games.map((g: any) => <tr key={g.title}><td>{g.title}</td><td>{g.n}</td><td>{g.escaped}</td><td>{g.n ? pct(g.escaped / g.n) : '—'}</td></tr>)}</tbody></table></div>
          <p className="note">{d.service.metric_limit}</p>
        </div>
      </div>

      <h2 id="features">기능 지도 <span className="note">유스케이스 10건 · 화면 9개</span></h2>
      <div className="grid g3">
        {FEATURES.map((f) => {
          const ok = can(f.perm) || (f.perm === 'install.manage' && can('install.view'));
          return (
            <Link key={f.t} to={ok ? f.to : '/'} className={`feature ${ok ? '' : 'locked'}`} aria-disabled={!ok} onClick={(e) => { if (!ok) e.preventDefault(); }}>
              <div className="row"><span className="tag gray">{f.s}</span><span className="tag slate">{f.uc}</span>{!ok && <span className="tag warn">{user ? '권한 없음' : '로그인 필요'}</span>}</div>
              <span className="t">{f.t}</span><span className="d">{f.d}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
