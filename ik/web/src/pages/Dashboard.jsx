import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Card, Button, Avatar, Tag, KpiCard, initials } from '../components/ui';
import { dashboard, currentUser } from '../data/mock';
import { useEmployees } from '../data/store';
import { LIVE } from '../data/api';
import LiveDashboard from './LiveDashboard';
import DailyAttendance from '../components/DailyAttendance';

export default function Dashboard() {
  return LIVE ? <LiveDashboard /> : <PreviewDashboard />;
}

function PreviewDashboard() {
  const [done, setDone] = useState({});
  const nav = useNavigate();
  const total = useEmployees().length;
  const kpis = dashboard.kpis.map((k) => (k.label === 'Toplam Çalışan' ? { ...k, value: total } : k));
  const approvals = dashboard.approvals.filter((a) => !done[a.id]);
  const decide = (id) => setDone((d) => ({ ...d, [id]: true }));

  return (
    <>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
        <div style={{ flex: '1 1 300px' }}>
          <h1 className="page-title">Günaydın, {currentUser.name}</h1>
          <p className="subtitle">Perşembe, 3 Aralık 2026 · Bugün {approvals.length} onay bekliyor</p>
        </div>
        <input className="input search" aria-label="Ara" placeholder="Çalışan, belge veya talep ara…" />
        <Button primary onClick={() => nav('/calisanlar/yeni')}>+ Çalışan Ekle</Button>
      </header>

      <section className="grid-4">
        {kpis.map((k) => <KpiCard key={k.label} {...k} />)}
      </section>

      <DailyAttendance />

      <section className="row-wrap">
        <Card title="Onay Bekleyenler" action={<Link to="/izinler" className="small">Tümü</Link>} style={{ flex: '2 1 420px' }}>
          {approvals.map((a) => (
            <div className="row" key={a.id}>
              <Avatar initials={initials(a.name)} />
              <div className="row__body">
                <div className="row__name">{a.name}</div>
                <div className="row__meta">{a.what}</div>
              </div>
              <Button onClick={() => decide(a.id)}>Reddet</Button>
              <Button primary onClick={() => decide(a.id)}>Onayla</Button>
            </div>
          ))}
          {approvals.length === 0 && <div className="muted small" style={{ padding: '16px 0' }}>Bekleyen talep kalmadı.</div>}
        </Card>

        <Card title="Bugün Kim Yok?" style={{ flex: '1 1 280px' }}>
          {dashboard.outToday.map((p) => (
            <div className="row" key={p.name}>
              <Avatar initials={initials(p.name)} />
              <div className="row__body">
                <div className="row__name">{p.name}</div>
                <div className="row__meta">{p.meta}</div>
              </div>
            </div>
          ))}
        </Card>
      </section>

      <section className="row-wrap">
        <Card title="Yaklaşan Tarihler" style={{ flex: '1 1 300px' }}>
          {dashboard.upcoming.map((u) => (
            <div className="row" key={u.text}><Tag tone={u.tone}>{u.date}</Tag><span>{u.text}</span></div>
          ))}
        </Card>
        <Card title="Yeni Katılanlar" style={{ flex: '1 1 300px' }}>
          {dashboard.newHires.map((n) => (
            <div className="row" key={n.name}>
              <Avatar initials={initials(n.name)} />
              <div className="row__body">
                <div className="row__name">{n.name}</div>
                <div className="row__meta">{n.meta}</div>
              </div>
              <Tag tone={n.onboarding >= 50 ? 'ok' : 'warn'}>Oryantasyon {n.onboarding}%</Tag>
            </div>
          ))}
        </Card>
      </section>
    </>
  );
}
