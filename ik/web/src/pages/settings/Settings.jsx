import { useMemo, useState } from 'react';
import { Link, NavLink, useParams } from 'react-router-dom';
import { useSettings } from '../../data/settings';
import { can, LIVE, useAuth } from '../../data/api';
import { useEmployees } from '../../data/store';
import * as S from './sections';
import LeaveTypes from './LeaveTypes';
import KolayImport from './KolayImport';

// Ayarlar menüsü. "keys": arama kutusunda bu kelimelerle de bulunur.
export const GROUPS = [
  { title: 'Şirket', items: [
    { id: 'sirket', label: 'Şirket bilgileri', desc: 'Unvan, vergi bilgileri, adres, saat dilimi', keys: 'unvan vergi adres logo saat dilimi şirket sil', C: S.Company },
    { id: 'abonelik', label: 'Abonelik', desc: 'Paket, kullanılan koltuk, deneme süresi', keys: 'paket plan ödeme fatura koltuk deneme', C: S.Subscription },
  ] },
  { title: 'Çalışma, giriş-çıkış ve izin', items: [
    { id: 'calisma', label: 'Çalışma düzeni', desc: 'Çalışma günleri, mesai saatleri, geç kalma, mola', keys: 'mesai saat gün geç kalma tolerans mola öğle yarım gün arife', C: S.Work },
    { id: 'dogrulama', label: 'İşyeri ve doğrulama', desc: 'Konum, şirket IP, Wi-Fi, cihaz eşleme', keys: 'işyeri ofis konum gps ip wifi wi-fi bssid cihaz eşleme doğrulama şube', C: S.Verification },
    { id: 'tatiller', label: 'Tatil takvimi', desc: 'Resmi tatiller ve şirkete özel izin günleri', keys: 'tatil bayram arife köprü resmi', C: S.Holidays },
    { id: 'izin-turleri', label: 'İzin türleri', desc: 'Yıllık, mazeret, rapor, ücretsiz izin ve diğerleri', keys: 'izin tür yıllık mazeret rapor hastalık ücretsiz evlilik doğum babalık ölüm', C: LeaveTypes },
  ] },
  { title: 'Kişiler ve erişim', items: [
    { id: 'roller', label: 'Roller ve yetkiler', desc: 'Kim neyi görür ve onaylar', keys: 'rol yetki erişim müdür ik yönetici izin onay vize', C: S.Roles },
    { id: 'profil', label: 'Profil düzenleme izinleri', desc: 'Çalışan hangi bilgisini kendisi değiştirebilir', keys: 'profil alan düzenleme telefon adres iban onay', C: S.ProfileFields },
    { id: 'ozel-alanlar', label: 'Özel alanlar', desc: 'Çalışan profiline şirketinize özel alanlar', keys: 'özel alan form ek bilgi beden ehliyet', C: S.CustomFields },
  ] },
  { title: 'İletişim ve uyum', items: [
    { id: 'bildirimler', label: 'Bildirimler', desc: 'Hatırlatmalar ve yöneticilere giden uyarılar', keys: 'bildirim hatırlatma sabah akşam push özet vize bitiş', C: S.Notifications },
    { id: 'kvkk', label: 'KVKK aydınlatma metni', desc: 'Çalışanların onayladığı metin ve sürümü', keys: 'kvkk aydınlatma gizlilik onay metin', C: S.Kvkk },
    { id: 'denetim', label: 'Denetim kaydı', desc: 'Kim, ne zaman, neyi değiştirdi', keys: 'denetim log kayıt geçmiş işlem audit', C: S.Audit },
    { id: 'kolayik', label: "Kolay İK'dan aktar", desc: 'Çalışanlar, özlük, izin geçmişi ve bakiyeler', keys: 'kolay ik kolayik aktar taşı geçiş göç import', C: KolayImport },
    { id: 'veri', label: 'Veri aktarımı', desc: "Excel'den içe aktarma, dışa aktarma", keys: 'excel içe aktar dışa aktar csv yedek', C: S.DataTransfer },
  ] },
];
const ALL = GROUPS.flatMap((g) => g.items);

const LOCAL_ONLY = ['profil', 'ozel-alanlar'];

export default function Settings() {
  const { section } = useParams();
  const auth = useAuth();
  const [q, setQ] = useState('');
  const item = ALL.find((i) => i.id === section);
  const norm = (s) => s.toLocaleLowerCase('tr');
  const hits = (i) => !q || norm(`${i.label} ${i.desc} ${i.keys}`).includes(norm(q.trim()));

  return (
    <div className="settings">
      <aside className="set-nav" aria-label="Ayarlar menüsü">
        <Link to="/ayarlar" className="set-nav__title">Ayarlar</Link>
        <input className="input" type="search" placeholder="Ayar ara…" aria-label="Ayar ara" value={q} onChange={(ev) => setQ(ev.target.value)} autoComplete="off" />
        {GROUPS.map((g) => {
          const items = g.items.filter(hits);
          if (!items.length) return null;
          return (
            <div key={g.title} className="set-nav__group">
              <div className="set-nav__gtitle">{g.title}</div>
              {items.map((i) => (
                <NavLink key={i.id} to={`/ayarlar/${i.id}`} className={({ isActive }) => 'set-nav__link' + (isActive ? ' active' : '')}>{i.label}</NavLink>
              ))}
            </div>
          );
        })}
        {q && !ALL.some(hits) && <div className="muted small" style={{ padding: 8 }}>“{q}” ile eşleşen ayar yok.</div>}
      </aside>
      <section className="set-body">
        {LIVE && !can('settings') && <div className="lock-note"><div><b>Salt okunur.</b> Şirket ayarlarını değiştirme yetkiniz kapalı; yönetici Roller ve yetkiler'den açabilir.</div></div>}
        {LIVE && section === 'roller' && auth.me?.role !== 'admin' && <div className="lock-note"><div>Yetkileri yalnızca <b>yönetici</b> rolündeki kullanıcı değiştirebilir.</div></div>}
        {LIVE && LOCAL_ONLY.includes(section) && <div className="lock-note"><div>Bu ayar şimdilik <b>yalnızca bu tarayıcıda</b> saklanır; mobil uygulamaya yansıması yakında.</div></div>}
        {item ? <item.C /> : <Overview q={q} hits={hits} />}
      </section>
    </div>
  );
}

function Overview({ hits }) {
  const s = useSettings();
  const emps = useEmployees();
  const wp = s.attendance.workplaces;
  const steps = [
    { done: !!s.company.legal_name && !!s.company.tax_no, label: 'Şirket unvanı ve vergi bilgileri', to: 'sirket' },
    { done: wp.length > 0 && wp.every((w) => w.lat), label: 'İşyeri konumu kaydedildi', to: 'dogrulama' },
    { done: wp.some((w) => w.allowed_ips.length || w.wifi_bssids.length), label: 'Şirket ağı (IP veya Wi-Fi) eklendi', to: 'dogrulama' },
    { done: emps.length > 1, label: `Çalışanlar eklendi (${emps.length})`, to: null, link: '/calisanlar' },
    { done: s.notifications.morning_enabled || s.notifications.evening_enabled, label: 'Hatırlatmalar açık', to: 'bildirimler' },
    { done: s.kvkk.version > 1, label: 'KVKK metni şirketinize göre düzenlendi', to: 'kvkk' },
  ];
  const done = steps.filter((x) => x.done).length;
  return (
    <>
      <header className="set-head">
        <h1 className="page-title">Ayarlar</h1>
        <p className="subtitle">Rita'yı şirketinize göre ayarlayın. Değişiklikler çalışanların uygulamasına anında yansır.</p>
      </header>
      <section className="card setup">
        <div className="setup__top">
          <div>
            <div className="card__title">Kurulum</div>
            <div className="muted small">{done} / {steps.length} adım tamamlandı</div>
          </div>
          <div className="setup__pct">%{Math.round((done / steps.length) * 100)}</div>
        </div>
        <div className="bar" style={{ margin: '10px 0 6px' }}><span style={{ width: `${(done / steps.length) * 100}%` }} /></div>
        <ul className="setup__list">
          {steps.map((x) => (
            <li key={x.label} className={x.done ? 'is-done' : ''}>
              <span className="setup__dot" aria-hidden="true">{x.done ? '✓' : ''}</span>
              <span className="setup__label">{x.label}</span>
              {!x.done && <Link to={x.link ?? `/ayarlar/${x.to}`} className="small">Tamamla ›</Link>}
            </li>
          ))}
        </ul>
      </section>
      {GROUPS.map((g) => {
        const items = g.items.filter(hits);
        if (!items.length) return null;
        return (
          <section key={g.title}>
            <h2 className="set-gtitle">{g.title}</h2>
            <div className="set-grid">
              {items.map((i) => (
                <Link key={i.id} to={`/ayarlar/${i.id}`} className="set-tile">
                  <b>{i.label}</b><span>{i.desc}</span>
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}
