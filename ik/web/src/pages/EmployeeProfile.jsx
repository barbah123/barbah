import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Card, Button, Face, KV } from '../components/ui';
import { findEmployee, useEmployees } from '../data/store';
import VisaDocs from './VisaDocs';
import MonthTimesheet from '../components/MonthTimesheet';
import EmployeeLeaves, { LeaveBalanceMini } from '../components/EmployeeLeaves';
import { defaultMonth } from '../data/timesheet';
import PersonalInfo from '../components/PersonalInfo';
import ImportArchive from '../components/ImportArchive';
import { can, LIVE, useAuth } from '../data/api';
import JobEditor from '../components/JobEditor';
import { InviteDialog, canInvite } from '../components/Invite';
import { useState } from 'react';

// Sekme ve ay adreste tutulur: rapordan veya bildirimden doğrudan "Giriş-Çıkış · Kasım" açılabilir
const TABS = [
  ['kisisel', 'Kişisel'], ['is', 'İş Bilgileri'], ['giris-cikis', 'Giriş-Çıkış'], ['izin', 'İzin'],
  ['belgeler', 'Belgeler'], ['vize', 'Vize Belgeleri'], ['zimmet', 'Zimmet'], ['notlar', 'Notlar'],
];

export default function EmployeeProfile() {
  const { id } = useParams();
  const { me } = useAuth();
  useEmployees();
  // Kolay İK arşivi (maaş geçmişi vb.) yalnızca İK'ya görünür
  const tabs = TABS.concat(!LIVE || me?.role === 'admin' || me?.role === 'hr' ? [['arsiv', 'Kolay İK arşivi']] : []);
  const e = findEmployee(id);
  const [inv, setInv] = useState(false);
  const [edit, setEdit] = useState(false);
  const canEdit = can('employees');
  const [params, setParams] = useSearchParams();
  const tab = tabs.some(([k]) => k === params.get('sekme')) ? params.get('sekme') : 'kisisel';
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
          {e.status !== 'passive' && (!LIVE || canInvite(me)) && (
            <Button primary={e.status === 'invited'} onClick={() => setInv(true)}>
              {e.status === 'invited' ? 'Davet kodu gönder' : 'Parola sıfırlama kodu'}
            </Button>
          )}
          <Button>Mesaj</Button>{canEdit && <Button onClick={() => setEdit(true)}>Düzenle</Button>}<Button primary={e.status !== 'invited'}>İşlem ▾</Button>
        </div>
      </header>
      {inv && <InviteDialog employee={e} onClose={() => setInv(false)} />}
      {edit && <JobEditor employee={e} onClose={() => setEdit(false)} />}

      <div className="tabs no-print" role="tablist">
        {tabs.map(([k, t]) => (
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
              <Card title="Temel bilgiler">
                <KV k="Ad Soyad">{e.name}</KV>
                <KV k="E-posta (iş)">{e.email}</KV>
                <KV k="Telefon (iş)">{e.phone}</KV>
              </Card>
              <PersonalInfo employee={e} />
            </>
          )}
          {tab === 'is' && (
            <>
              <Card title="Pozisyon" action={canEdit && <Button onClick={() => setEdit(true)}>Düzenle</Button>}>
                <KV k="Unvan">{e.title}</KV>
                <KV k="Birim">{e.department}</KV>
                <KV k="Yöneticisi">{e.manager}</KV>
                <KV k="İşyeri">{e.office}</KV>
                <KV k="İşe Giriş">{e.job.startDate}</KV>
                <KV k="Kıdem">{e.job.tenure}</KV>
                <KV k="Çalışma Şekli">{e.job.workType}</KV>
                {e.job.contract !== '—' && <KV k="Sözleşme">{e.job.contract}</KV>}
                <KV k="Çalışma Modeli">{e.job.workMode ?? '—'}</KV>
              </Card>
              <Card title="Pozisyon Geçmişi">
                {e.history.length === 0 && <div className="muted small" style={{ padding: '10px 0' }}>Pozisyon geçmişi yok.</div>}
              {e.history.map((h) => <KV key={h.range} k={h.range}>{h.title}</KV>)}
              </Card>
            </>
          )}
          {tab === 'izin' && <EmployeeLeaves employee={e} />}
          {tab === 'vize' && <VisaDocs employee={e} />}
          {tab === 'arsiv' && <ImportArchive employee={e} />}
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
          <LeaveBalanceMini employee={e} onOpen={() => go('izin')} />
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
