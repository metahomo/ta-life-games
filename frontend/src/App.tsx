import { NavLink, Route, Routes, Link } from 'react-router-dom';
import { useAuth } from './auth';
import { LoginBar } from './components/LoginBar';
import Dashboard from './pages/Dashboard';
import PlayHome from './pages/PlayHome';
import Play from './pages/Play';
import Review from './pages/Review';
import Install from './pages/Install';
import Validate from './pages/Validate';
import Export from './pages/Export';
import SceneWrite from './pages/SceneWrite';
import SceneReview from './pages/SceneReview';
import Stats from './pages/Stats';
import Crisis from './pages/Crisis';
import Users from './pages/Users';

// 메뉴는 권한에 따라 보인다. 화면 권한은 서버가 다시 검사한다(RBAC)
const MENU: { to: string; label: string; perm: string | null }[] = [
  { to: '/', label: '대시보드', perm: null },
  { to: '/play', label: '실습', perm: 'play' },
  { to: '/admin/install', label: '설치·갱신', perm: 'install.manage|install.view' },
  { to: '/admin/validate', label: '판정 재검증', perm: 'validate.manage' },
  { to: '/admin/export', label: '익명 반출', perm: 'export.manage' },
  { to: '/admin/scenes/write', label: '장면 제출', perm: 'scene.submit' },
  { to: '/admin/scenes/review', label: '장면 감수', perm: 'scene.review' },
  { to: '/admin/stats', label: '집단 통계', perm: 'stats.view' },
  { to: '/admin/crisis', label: '위기 정지', perm: 'crisis.resume' },
  { to: '/admin/users', label: '사용자·권한', perm: 'users.manage' },
];

export default function App() {
  const { can } = useAuth();
  const visible = MENU.filter((m) => !m.perm || m.perm.split('|').some(can));
  return (
    <>
      <a href="#main" className="skip">본문으로 건너뛰기</a>
      <header className="topbar">
        <div className="in">
          <Link to="/" className="brand" aria-label="Life Games People Play 대시보드">
            <span className="logo" aria-hidden><svg width="18" height="18" viewBox="0 0 32 32"><path d="M7 24l9-16 9 16z" fill="none" stroke="#fff" strokeWidth="3" /></svg></span>
            <span>Life Games People Play<small>생활게임 알아차림 실습</small></span>
          </Link>
          <nav className="mainnav" aria-label="주 메뉴">
            {visible.map((m) => <NavLink key={m.to} to={m.to} end={m.to === '/'}>{m.label}</NavLink>)}
          </nav>
          <LoginBar />
        </div>
      </header>
      <main id="main">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/play" element={<PlayHome />} />
          <Route path="/play/:id" element={<Play />} />
          <Route path="/review/:id" element={<Review />} />
          <Route path="/admin/install" element={<Install />} />
          <Route path="/admin/validate" element={<Validate />} />
          <Route path="/admin/export" element={<Export />} />
          <Route path="/admin/scenes/write" element={<SceneWrite />} />
          <Route path="/admin/scenes/review" element={<SceneReview />} />
          <Route path="/admin/stats" element={<Stats />} />
          <Route path="/admin/crisis" element={<Crisis />} />
          <Route path="/admin/users" element={<Users />} />
          <Route path="*" element={<div className="wrap"><h1 className="page">없는 화면입니다</h1><Link to="/">대시보드로</Link></div>} />
        </Routes>
      </main>
      <footer className="footer">교육용 모의 장면이며 상담·치료·위험 평가를 대신하지 않습니다 · 위기 상황이면 109(자살예방 상담전화)로 연락하세요</footer>
    </>
  );
}
