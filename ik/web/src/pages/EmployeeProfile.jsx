import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Card, Button, Face, KV, Progress } from '../components/ui';
import { findEmployee, useEmployees } from '../data/store';
import VisaDocs from './VisaDocs';
import MonthTimesheet from '../components/MonthTimesheet';
import { defaultMonth } from '../data/timesheet';

// Sekme ve ay adreste tutulur: rapordan veya bildirimden doğrudan "Giriş-Çıkış · Kasım" açılabilir
const TABS = [
  ['kisisel', 'Kişisel'], ['is', 'İş Bilgileri'], ['giris-cikis', 'Giriş-Çıkış'], ['izin', 'İzin'],
  ['belgeler', 'Belgeler'], ['vize', 'Vize Belgeleri'], ['zimmet', 'Zimmet'], ['notlar', 'Notlar'],
];
const statusLabel = { pending: 'Onay bekliyor', approved: 'Onaylandı', rejected: 'Reddedildi' };

export default function EmployeeProfile() {
  const { id } = useParams();
  useEmployees();
  const e = findEmployee(id);
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('sekme')) ? params.get('sekme') : 'kisisel';
  const month = /^\d{4}-\d{2}$/.test(params.get('ay') ?? '') ? params.get('ay') : defaultMonth();
  const go = (sekme, ay) => setParams(ay ? { sekme, ay } : { sekme }, { replace: true });
  if (!e) {
    return (
      <>
        <div className="breadcrumb"><Link to="/calisanlar">Çalışanlar</Link></div>
        <div className="card">Çalışan bulunamadı. <Link to="/calisanlar">Listeye dön</Link></div>
      </>
    );
  }

  return (
    <>
      <div className="breadcrumb no-print"><Link to="/calisanlar">Çalışanlar</Link> › {e.name}</div>

      <header className="card no-print" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 20 }}>
        <Face name={e.name} size={76} />
        <div style={{ flex: '1 1 260px' }}>
          <h1 style={{ fontSize: 22, fontWeight: 700 }}>{e.name}</h1>
          <div className="subtitle">{[e.title, e.department !== '—' && `${e.department} Ekibi`, e.office !== '—' && e.office].filter((x) => x && x !== '—').join(' · ')}</div>
          <div className="muted small" style={{ marginTop: 2 }}>{[e.sicil !== '—' && `Sicil ${e.sicil}`, `Yöneticisi: ${e.manager}`].filter(Boolean).join(' · ')}</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button>Mesaj</Button><Button>Düzenle</Button><Button primary>İşlem ▾</Button>
        </div>
      </header>

      <div className="tabs no-print" role="tablist">
        {TABS.map(([k, t]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={'tab' + (tab === k ? ' active' : '')} onClick={() => go(k)}>{t}</button>
        ))}
      </div>

      {tab === 'giris-cikis' ? (
        <MonthTimesheet employee={e} month={month} onMonth={(m) => go('giris-cikis', m)} />
      ) : (
      <section className="row-wrap">
        <div className="col" style={{ flex: '2 1 460px' }}>
          {tab === 'kisisel' && (
            <>
              <Card title="Temel Bilgiler">
                <KV k="Ad Soyad">{e.name}</KV>
                <KV k="Doğum Tarihi">{e.birthDate}</KV>
                <KV k="E-posta (iş)">{e.email}</KV>
                <KV k="Telefon">{e.phone}</KV>
                <KV k="Adres">{e.address}</KV>
              </Card>
              <Card title="Acil Durum Kişisi">
                <KV k="Ad">{e.emergency.name}</KV>
                <KV k="Yakınlık">{e.emergency.relation}</KV>
                <KV k="Telefon">{e.emergency.phone}</KV>
              </Card>
            </>
          )}
          {tab === 'is' && (
            <>
              <Card title="Pozisyon">
                <KV k="İşe Giriş">{e.job.startDate}</KV>
                <KV k="Kıdem">{e.job.tenure}</KV>
                <KV k="Departman">{e.department}</KV>
                <KV k="Çalışma Şekli">{e.job.workType}</KV>
                <KV k="Sözleşme">{e.job.contract}</KV>
              </Card>
              <Card title="Pozisyon Geçmişi">
                {e.history.length === 0 && <div className="muted small" style={{ padding: '10px 0' }}>Pozisyon geçmişi yok.</div>}
              {e.history.map((h) => <KV key={h.range} k={h.range}>{h.title}</KV>)}
              </Card>
            </>
          )}
          {tab === 'izin' && (
            <Card title="İzin Geçmişi" action={<Link to="/izinler" className="btn btn--primary">+ İzin Talebi</Link>}>
              {e.leaves.length === 0 && <div className="muted small" style={{ padding: '10px 0' }}>Kayıtlı izin yok.</div>}
              {e.leaves.map((l) => (
                <KV key={l.range} k={l.range}>
                  {l.type} · {l.days} · <span style={{ color: l.status === 'pending' ? 'var(--color-warn-text)' : 'inherit' }}>{statusLabel[l.status]}</span>
                </KV>
              ))}
            </Card>
          )}
          {tab === 'vize' && <VisaDocs employee={e} />}
          {tab === 'belgeler' && (
            <Card title="Belgeler" action={<Button>Yükle</Button>}>
              {e.documents.length === 0 && <div className="muted small" style={{ padding: '10px 0' }}>Henüz belge yüklenmedi.</div>}
              {e.documents.map((d) => <KV key={d.name} k={d.name}>{d.meta}</KV>)}
            </Card>
          )}
          {tab === 'zimmet' && (
            <Card title="Zimmetli Eşyalar">
              {e.assets.length === 0 && <div className="muted small" style={{ padding: '10px 0' }}>Zimmetli eşya yok.</div>}
              {e.assets.map((a) => <KV key={a.name} k={a.name}>{a.meta}</KV>)}
            </Card>
          )}
          {tab === 'notlar' && (
            <Card title="Notlar">
              {e.notes.length === 0 && <div className="muted small" style={{ padding: '10px 0' }}>Henüz not yok.</div>}
              {e.notes.map((n) => <KV key={n.who} k={n.who}>{n.text}</KV>)}
            </Card>
          )}
        </div>

        <aside className="col" style={{ flex: '1 1 260px' }}>
          <Card title="İzin Bakiyesi">
            <BalanceRow label="Yıllık izin" b={e.leaveBalance.annual} />
            <BalanceRow label="Mazeret izni" b={e.leaveBalance.excuse} last />
          </Card>
          <Card title="Ekip">
            <div className="muted small">Yöneticisi</div>
            <div style={{ fontWeight: 500, margin: '2px 0 10px' }}>{e.manager}</div>
            <div className="muted small">Ekip arkadaşları</div>
            <div style={{ marginTop: 2 }}>{e.team.length ? e.team.join(', ') : '—'}</div>
          </Card>
        </aside>
      </section>
      )}
    </>
  );
}

function BalanceRow({ label, b, last }) {
  const left = b.total - b.used;
  return (
    <div style={{ marginBottom: last ? 0 : 14 }}>
      <div className="small" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>{label}</span><b>{left} / {b.total} gün</b>
      </div>
      <div style={{ marginTop: 6 }}><Progress value={left} max={b.total} /></div>
    </div>
  );
}
