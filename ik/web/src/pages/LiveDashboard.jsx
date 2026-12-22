// Canlı ana sayfa: bugünkü giriş-çıkış durumu, onay bekleyen kayıtlar ve cihazlar, süresi yaklaşan vizeler.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, Face, KpiCard, Tag } from '../components/ui';
import { request, useAuth } from '../data/api';
import DailyAttendance from '../components/DailyAttendance';


export default function LiveDashboard() {
  const { me } = useAuth();
  const nav = useNavigate();
  const [daily, setDaily] = useState(null);
  const [review, setReview] = useState([]);
  const [devices, setDevices] = useState([]);
  const [hl, setHl] = useState(null);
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
  useEffect(() => { request('/me/highlights').then(setHl, () => {}); }, []);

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

      </section>

      {hl && <Highlights hl={hl} meId={me.id} onOpen={(id) => nav(`/calisanlar/${id}`)} />}

      <DailyAttendance />
    </>
  );
}

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const dayMonth = (md) => `${Number(md.slice(3))} ${MONTHS[Number(md.slice(0, 2)) - 1]}`;
const when = (n, md) => (n === 0 ? 'Bugün 🎉' : n === 1 ? 'Yarın' : `${dayMonth(md)} · ${n} gün sonra`);

/** Yaklaşan doğum günleri, şirket yıldönümleri ve bugün izinli olanlar (şirket geneli, 14 gün) */
function Highlights({ hl, meId, onOpen }) {
  const name = (p) => `${p.first_name} ${p.last_name}${p.id === meId ? ' (sen)' : ''}`;
  const Row = ({ p, meta, right, bold }) => (
    <button type="button" className="row hl-row" onClick={() => onOpen(p.id)}>
      <Face name={`${p.first_name} ${p.last_name}`} size={34} />
      <div className="row__body">
        <div className="row__name">{name(p)}</div>
        <div className="row__meta">{meta}</div>
      </div>
      <span className={bold ? 'hl-today' : 'muted small'}>{right}</span>
    </button>
  );
  const empty = (t) => <div className="muted small" style={{ padding: '12px 0' }}>{t}</div>;
  return (
    <section className="row-wrap">
      <Card title="🎂 Yaklaşan doğum günleri" style={{ flex: '1 1 300px' }}>
        {hl.birthdays.length ? hl.birthdays.map((p) => (
          <Row key={p.id} p={p} meta={p.title || p.department_name || ''} right={when(p.in_days, p.day)} bold={p.in_days === 0} />
        )) : empty('Önümüzdeki 14 günde doğum günü yok.')}
      </Card>
      <Card title="🎉 Şirket yıldönümleri" style={{ flex: '1 1 300px' }}>
        {hl.anniversaries.length ? hl.anniversaries.map((p) => (
          <Row key={p.id} p={p} meta={`${p.years}. yıl`} right={when(p.in_days, p.day)} bold={p.in_days === 0} />
        )) : empty('Önümüzdeki 14 günde yıldönümü yok.')}
      </Card>
      <Card title="🌴 Bugün izinli" style={{ flex: '1 1 300px' }}>
        {hl.on_leave.length ? hl.on_leave.map((p) => (
          <Row key={p.id} p={p} meta={p.leave_name || p.title || ''} right={p.half_day ? 'Yarım gün' : `${dayMonth(p.until.slice(5))} dahil`} />
        )) : empty('Bugün izinli kimse yok.')}
      </Card>
    </section>
  );
}
