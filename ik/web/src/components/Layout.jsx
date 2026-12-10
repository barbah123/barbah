import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { fetchCorrections } from '../data/attendance';
import logo from '../assets/arita-logo.jpg';
import { LIVE, logout, useAuth } from '../data/api';
import { roleLabels } from '../data/mock';

const links = [
  { to: '/', label: 'Ana Sayfa', end: true },
  { to: '/calisanlar', label: 'Çalışanlar' },
  { to: '/izinler', label: 'İzinler' },
  { to: '/duzeltmeler', label: 'Düzeltme Talepleri', count: true },
  { to: '/bordro', label: 'Bordro', preview: true },
  { to: '/organizasyon', label: 'Organizasyon', preview: true },
  { to: '/raporlar', label: 'Raporlar' },
  { to: '/ayarlar', label: 'Ayarlar' },
];

export default function Layout() {
  const { me } = useAuth();
  // Bekleyen düzeltme talebi sayısı: sayfa değiştikçe ve bir talep kapanınca yenilenir
  const loc = useLocation();
  const [pending, setPending] = useState(0);
  useEffect(() => {
    const load = () => fetchCorrections().then((l) => setPending(l.length), () => {});
    load();
    window.addEventListener('rita:corrections', load);
    return () => window.removeEventListener('rita:corrections', load);
  }, [loc.pathname]);
  return (
    <div className="layout">
      <nav className="sidebar" aria-label="Ana menü">
        <div className="sidebar__brand">
          <div className="sidebar__brand-box">
            <img src={logo} alt="arita" />
            <span>Rita</span>
          </div>
        </div>
        {links.filter((l) => !(LIVE && l.preview)).map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            className={({ isActive }) => 'sidebar__link' + (isActive ? ' active' : '')}
          >
            {l.label}
            {l.count && pending > 0 && <span className="nav-count" aria-label={`${pending} bekleyen`}>{pending}</span>}
          </NavLink>
        ))}
        {LIVE && me && (
          <div className="sidebar__user">
            <b>{me.first_name} {me.last_name}</b>
            <span>{roleLabels[me.role]} · {me.company_name}</span>
            <button type="button" onClick={logout}>Çıkış yap</button>
          </div>
        )}
      </nav>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
