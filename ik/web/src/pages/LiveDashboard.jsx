// Canlı ana sayfa: bugünkü giriş-çıkış durumu, onay bekleyen kayıtlar ve cihazlar, süresi yaklaşan vizeler.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, Face, KpiCard, Tag } from '../components/ui';
import { request, useAuth } from '../data/api';

const hhmm = (ts) => (ts ? new Date(ts * 1000).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '—');
const STATE = { iceride: ['İçeride', 'ok'], cikti: ['Çıktı', 'muted'], gelmedi: ['Gelmedi', 'warn'] };

export default function LiveDashboard() {
  const { me } = useAuth();
  const nav = useNavigate();
  const [daily, setDaily] = useState(null);
  const [review, setReview] = useState([]);
  const [devices, setDevices] = useState([]);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const [d, r, dv] = await Promise.all([
        request('/attendance/daily'),
        request('/attendance/review'),
        request('/devices?status=pending'),
      ]);
      setDaily(d); setReview(r); setDevices(dv);
    } catch (x) { setErr(x.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (path, body) => {
    setErr('');
    try { await request(path, { method: 'POST', body }); await load(); } catch (x) { setErr(x.message); }
  };

  const t = daily?.totals;
  const today = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';
  const pending = review.length + devices.length;

  return (
    <>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
        <div style={{ flex: '1 1 300px' }}>
          <h1 className="page-title">{hello}, {me.first_name}</h1>
          <p className="subtitle">{today}{daily?.holiday_name ? ` · ${daily.holiday_name}` : ''} · {pending ? `${pending} onay bekliyor` : 'Bekleyen onay yok'}</p>
        </div>
        <Button primary onClick={() => nav('/calisanlar/yeni')}>+ Çalışan Ekle</Button>
      </header>
      {err && <div className="warn-text" role="alert">{err}</div>}

      <section className="grid-4">
        <KpiCard label="Toplam Çalışan" value={t?.employees ?? '—'} hint={t ? `${t.present} kişi bugün giriş yaptı` : ''} hintOk />
        <KpiCard label="Şu an İçeride" value={t?.inside ?? '—'} hint="Açık giriş kaydı olanlar" />
        <KpiCard label="Geç Kalan" value={t?.late ?? '—'} hint={t ? `${t.absent} kişi henüz gelmedi` : ''} warn={!!t?.late} />
        <KpiCard label="Bekleyen Onay" value={pending} hint={`${review.length} kayıt, ${devices.length} cihaz`} warn={pending > 0} />
      </section>

      <section className="row-wrap">
        <Card title="Onay Bekleyenler" style={{ flex: '2 1 420px' }}>
          {review.map((r) => (
            <div className="row" key={r.id}>
              <Face name={r.employee_name} size={36} />
              <div className="row__body">
                <div className="row__name">{r.employee_name}</div>
                <div className="row__meta">{r.type === 'in' ? 'Giriş' : 'Çıkış'} {new Date(r.ts * 1000).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {r.reason_labels.join(', ')}</div>
              </div>
              <Button onClick={() => act(`/attendance/${r.id}/review`, { decision: 'reject' })}>Reddet</Button>
              <Button primary onClick={() => act(`/attendance/${r.id}/review`, { decision: 'approve' })}>Onayla</Button>
            </div>
          ))}
          {devices.map((d) => (
            <div className="row" key={d.id}>
              <Face name={d.employee_name} size={36} />
              <div className="row__body">
                <div className="row__name">{d.employee_name}</div>
                <div className="row__meta">Yeni cihaz · {d.model || d.platform || 'Telefon'}</div>
              </div>
              <Button onClick={() => act(`/devices/${d.id}/revoke`)}>Reddet</Button>
              <Button primary onClick={() => act(`/devices/${d.id}/approve`)}>Onayla</Button>
            </div>
          ))}
          {!pending && <div className="muted small" style={{ padding: '16px 0' }}>Bekleyen onay yok.</div>}
        </Card>

        <Card title="Bugün" action={<Link to="/calisanlar" className="small">Çalışanlar</Link>} style={{ flex: '1 1 320px' }}>
          {!daily && <div className="muted small">Yükleniyor…</div>}
          {daily?.rows.map((r) => {
            const [label, tone] = STATE[r.state];
            return (
              <div className="row" key={r.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/calisanlar/${r.id}`)}>
                <Face name={`${r.first_name} ${r.last_name}`} size={36} />
                <div className="row__body">
                  <div className="row__name">{r.first_name} {r.last_name}</div>
                  <div className="row__meta">{r.first_in ? `${hhmm(r.first_in)} – ${r.open ? '…' : hhmm(r.last_out)}` : 'Kayıt yok'}{r.late_minutes > 0 ? ` · ${r.late_minutes} dk geç` : ''}</div>
                </div>
                <Tag tone={tone}>{label}</Tag>
              </div>
            );
          })}
          {daily && !daily.rows.length && <div className="muted small">Henüz çalışan yok.</div>}
        </Card>
      </section>
    </>
  );
}
