// Raporlar: solda rapor listesi (gruplu), sağda seçilen rapor. Ayarlar sayfasıyla aynı düzen.
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';

export const REPORT_GROUPS = [
  { title: 'Giriş-Çıkış Raporları', items: [
    { to: 'giris-cikis', label: 'Aylık giriş-çıkış', desc: 'Çalışan başına gelinen gün, çalışma süresi, geç kalma ve ay sonu onayı' },
  ] },
  { title: 'Çalışan Raporları', items: [
    { to: 'calisan', label: 'Çalışan listesi', desc: 'Seçtiğiniz sütunlarla künye raporu: birim, yönetici, kıdem, sözleşme, durum' },
  ] },
  { title: 'İzin Raporları', items: [
    { to: 'izin-kullanim', label: 'İzin kullanımı', desc: 'Tarih aralığında kim, hangi türde kaç gün izin kullandı' },
    { to: 'izin-bakiye', label: 'İzin bakiyeleri', desc: 'Yasal yıllık izin hakkı, kullanılan, kalan ve sonraki hak ediş' },
    { to: 'hastalik-raporlari', label: 'Hastalık raporları', desc: 'Ay ay yüklenen raporlar, onay durumu ve tümünü ZIP olarak indirme' },
  ] },
];

export default function ReportsLayout() {
  const { pathname } = useLocation();
  const index = /\/raporlar\/?$/.test(pathname);
  return (
    <div className="settings">
      <aside className="set-nav no-print" aria-label="Raporlar menüsü">
        <Link to="/raporlar" className="set-nav__title">Raporlar</Link>
        {REPORT_GROUPS.map((g) => (
          <div key={g.title} className="set-nav__group">
            <div className="set-nav__gtitle">{g.title}</div>
            {g.items.map((i) => (
              <NavLink key={i.to} to={`/raporlar/${i.to}`} className={({ isActive }) => 'set-nav__link' + (isActive ? ' active' : '')}>{i.label}</NavLink>
            ))}
          </div>
        ))}
      </aside>
      <section className="set-body">
        {index ? (
          <>
            <header className="set-head">
              <h1 className="page-title">Raporlar</h1>
              <p className="subtitle">Her rapor Excel'e aktarılabilir ve yazdırılabilir (PDF). Müdürler yalnızca kendi ekiplerini görür.</p>
            </header>
            {REPORT_GROUPS.map((g) => (
              <section key={g.title}>
                <h2 className="set-gtitle">{g.title}</h2>
                <div className="set-grid">
                  {g.items.map((i) => <Link key={i.to} to={`/raporlar/${i.to}`} className="set-tile"><b>{i.label}</b><span>{i.desc}</span></Link>)}
                </div>
              </section>
            ))}
          </>
        ) : <Outlet />}
      </section>
    </div>
  );
}
