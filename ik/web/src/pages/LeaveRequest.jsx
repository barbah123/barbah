import { LIVE } from '../data/api';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, Button } from '../components/ui';
import { leaveTypes } from '../data/mock';

const history = [
  { range: '3 Eki 2026 · Mazeret · yarım gün', status: 'Onaylandı', tone: 'ok' },
  { range: '11–22 Ağu 2026 · Yıllık · 10 gün', status: 'Onaylandı', tone: 'ok' },
  { range: '2 May 2026 · Yıllık · 1 gün', status: 'Reddedildi', tone: 'warn' },
];

export default function LeaveRequest() {
  const [form, setForm] = useState({ type: 'annual', start: '2026-12-22', end: '2026-12-26', half: false, note: '', sub: 'Can Öztürk' });
  const [sent, setSent] = useState(false);
  const set = (k) => (ev) => setForm((f) => ({ ...f, [k]: ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value }));
  const days = 5; // TODO: iş günü hesabı (hafta sonu + resmi tatil) servisten gelecek
  const typeName = leaveTypes.find((t) => t.id === form.type)?.label;

  return (
    <>
      <div className="breadcrumb"><Link to="/izinler">İzinler</Link> › Yeni Talep</div>
      <h1 className="page-title">İzin Talebi Oluştur</h1>
      {LIVE && <div className="lock-note"><div><b>İzin modülü yakında.</b> Bu sayfa şimdilik örnek gösterimdir; talepler kaydedilmez.</div></div>}

      <section className="row-wrap">
        <div className="col" style={{ flex: '2 1 460px' }}>
          {!sent ? (
            <form className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }} onSubmit={(ev) => { ev.preventDefault(); setSent(true); }}>
              <div>
                <span className="label">İzin Türü</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {leaveTypes.map((t) => (
                    <button key={t.id} type="button" className={'choice' + (form.type === t.id ? ' active' : '')} onClick={() => setForm((f) => ({ ...f, type: t.id }))}>{t.label}</button>
                  ))}
                </div>
              </div>
              <div className="grid-2">
                <div><label className="label" htmlFor="start">Başlangıç</label><input id="start" type="date" className="input" value={form.start} onChange={set('start')} /></div>
                <div><label className="label" htmlFor="end">Bitiş</label><input id="end" type="date" className="input" value={form.end} onChange={set('end')} /></div>
              </div>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <input type="checkbox" checked={form.half} onChange={set('half')} /> Yarım gün
                </label>
                <span className="muted small">Hesaplanan: <b style={{ color: 'var(--color-text)' }}>{days} iş günü</b> (hafta sonu ve resmi tatil hariç)</span>
              </div>
              <div><label className="label" htmlFor="note">Açıklama (isteğe bağlı)</label><textarea id="note" className="input" placeholder="Yöneticiniz için kısa not…" value={form.note} onChange={set('note')} /></div>
              <div>
                <label className="label" htmlFor="sub">Yerine bakacak kişi</label>
                <select id="sub" className="input" value={form.sub} onChange={set('sub')}>
                  <option>Can Öztürk</option><option>Elif Kaya</option><option>Mert Demir</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                <Link to="/" className="btn btn--lg">Vazgeç</Link>
                <Button primary lg type="submit">Talebi Gönder</Button>
              </div>
            </form>
          ) : (
            <Card style={{ borderColor: 'var(--color-accent)', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="avatar avatar--sm" style={{ width: 44, height: 44, fontSize: 20 }}>✓</div>
              <h2 style={{ fontSize: 18, fontWeight: 600 }}>Talebiniz gönderildi</h2>
              <p className="muted">{typeName} · 22–26 Aralık 2026 · {days} iş günü. Yöneticiniz Barbah'a onay bildirimi gitti; sonuç e-posta ve uygulama bildirimiyle iletilecek.</p>
              <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                <Link to="/" className="btn btn--lg btn--primary">Ana Sayfaya Dön</Link>
                <Button lg onClick={() => setSent(false)}>Yeni Talep</Button>
              </div>
            </Card>
          )}

          <Card title="Geçmiş Talepler">
            {history.map((h) => (
              <div className="row" key={h.range}>
                <span style={{ flex: 1 }}>{h.range}</span>
                <span className="small" style={{ fontWeight: 600, color: h.tone === 'ok' ? 'var(--color-accent-text)' : 'var(--color-warn-text)' }}>{h.status}</span>
              </div>
            ))}
          </Card>
        </div>

        <aside className="col" style={{ flex: '1 1 260px' }}>
          <Card title="Bakiyeniz">
            <div style={{ fontSize: 32, fontWeight: 700 }}>9 <span className="muted" style={{ fontSize: 14, fontWeight: 500 }}>/ 14 gün yıllık</span></div>
            <div className="muted small" style={{ marginTop: 8 }}>Bu talep sonrası kalan: <b style={{ color: 'var(--color-text)' }}>{9 - days} gün</b></div>
            <div className="muted small" style={{ marginTop: 4 }}>Mazeret: 2 / 3 gün</div>
          </Card>
          <Card title="Aynı Tarihlerde İzinli">
            <div>Elif Kaya · 23–24 Aralık</div>
            <div className="small" style={{ color: 'var(--color-warn-text)', marginTop: 6 }}>Ekipten 2 kişi aynı anda izinli olacak.</div>
          </Card>
          <Card title="Onay Akışı">
            <div>1. Barbah (yönetici)</div>
            <div style={{ marginTop: 6 }}>2. İK onayı</div>
            <div className="muted small" style={{ marginTop: 8 }}>5 günden uzun talepler İK'ya da düşer.</div>
          </Card>
        </aside>
      </section>
    </>
  );
}
