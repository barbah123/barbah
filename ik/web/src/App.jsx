import { useEffect, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import EmployeeProfile from './pages/EmployeeProfile';
import LeaveRequest from './pages/LeaveRequest';
import Employees from './pages/Employees';
import AddEmployee from './pages/AddEmployee';
import Settings from './pages/settings/Settings';
import Login from './pages/Login';
import Reports from './pages/Reports';
import { LIVE, loadMe, logout, useAuth } from './data/api';
import { loadEmployees } from './data/store';
import { loadAudit, loadSettings } from './data/settings';

/** Canlıda: oturum yoksa giriş ekranı; varsa önce profil, çalışanlar ve ayarlar yüklenir. */
function useBoot() {
  const { token } = useAuth();
  const [state, setState] = useState(LIVE ? 'idle' : 'ready');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!LIVE || !token) return;
    let off = false;
    setState('loading');
    (async () => {
      await loadMe();
      await loadEmployees();
      await Promise.all([loadSettings(), loadAudit().catch(() => {})]);
    })().then(() => !off && setState('ready'), (e) => { if (!off) { setError(e.message); setState('error'); } });
    return () => { off = true; };
  }, [token]);
  return { token, state, error };
}

export default function App() {
  const { token, state, error } = useBoot();
  if (LIVE && !token) return <Login />;
  if (state === 'error') {
    return (
      <div className="login"><div className="card login__box">
        <b>Panel yüklenemedi</b><p className="small">{error}</p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn--primary" onClick={() => location.reload()}>Tekrar dene</button>
          <button className="btn" onClick={logout}>Çıkış yap</button>
        </div>
      </div></div>
    );
  }
  if (state !== 'ready') return <div className="login"><div className="muted">Yükleniyor…</div></div>;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="calisanlar" element={<Employees />} />
        <Route path="calisanlar/yeni" element={<AddEmployee />} />
        <Route path="calisanlar/:id" element={<EmployeeProfile />} />
        <Route path="izinler" element={<LeaveRequest />} />
        <Route path="raporlar" element={<Reports />} />
        <Route path="ayarlar" element={<Settings />} />
        <Route path="ayarlar/:section" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
