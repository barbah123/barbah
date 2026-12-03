import { NavLink, Outlet } from 'react-router-dom';
import logo from '../assets/arita-logo.jpg';

const links = [
  { to: '/', label: 'Ana Sayfa', end: true },
  { to: '/calisanlar', label: 'Çalışanlar' },
  { to: '/izinler', label: 'İzinler' },
  { to: '/bordro', label: 'Bordro' },
  { to: '/organizasyon', label: 'Organizasyon' },
  { to: '/raporlar', label: 'Raporlar' },
  { to: '/ayarlar', label: 'Ayarlar' },
];

export default function Layout() {
  return (
    <div className="layout">
      <nav className="sidebar" aria-label="Ana menü">
        <div className="sidebar__brand">
          <div className="sidebar__brand-box">
            <img src={logo} alt="arita" />
            <span>Rita</span>
          </div>
        </div>
        {links.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            className={({ isActive }) => 'sidebar__link' + (isActive ? ' active' : '')}
          >
            {l.label}
          </NavLink>
        ))}
      </nav>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
