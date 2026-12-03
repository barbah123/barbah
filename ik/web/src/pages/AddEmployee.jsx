import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card } from '../components/ui';
import { roleLabels } from '../data/mock';
import { LIVE } from '../data/api';
import { addEmployee, departmentNames, useEmployees } from '../data/store';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const empty = () => ({ firstName: '', lastName: '', email: '', phone: '', title: '', department: '', manager: '', office: 'İstanbul Ofis', start: today(), birth: '', role: 'employee' });

export default function AddEmployee() {
  const all = useEmployees();
  const nav = useNavigate();
  const [f, setF] = useState(empty);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k) => (ev) => setF((x) => ({ ...x, [k]: ev.target.value }));

  const submit = (ev) => {
    ev.preventDefault();
    if (!f.firstName.trim() || !f.lastName.trim()) return setErr('Ad ve soyad zorunlu.');
    if (f.email && !/^\S+@\S+\.\S+$/.test(f.email.trim())) return setErr('E-posta adresi geçersiz görünüyor.');
    if (f.email && all.some((e) => e.email.toLowerCase() === f.email.trim().toLowerCase())) return setErr('Bu e-posta başka bir çalışanda kayıtlı.');
    setErr('');
    setBusy(true);
    addEmployee(f).then(setDone, (x) => setErr(x.message)).finally(() => setBusy(false));
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(done.share); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setCopied(false); }
  };

  if (done) {
    return (
      <>
        <div className="breadcrumb"><Link to="/calisanlar">Çalışanlar</Link> › Yeni çalışan</div>
        <h1 className="page-title">{done.employee.name} eklendi</h1>
        <Card style={{ borderColor: 'var(--color-accent)', display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 620 }}>
          <div>
            <div className="muted small">Aktivasyon kodu · 7 gün geçerli</div>
            <div className="code">{done.code}</div>
          </div>
          <p className="small">Bu mesajı çalışana WhatsApp veya SMS ile gönderin. Çalışan Rita'yı indirip kodla kendi parolasını belirler.</p>
          <pre className="share">{done.share}</pre>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Button primary onClick={copy}>{copied ? 'Kopyalandı ✓' : 'Mesajı kopyala'}</Button>
            <Button onClick={() => nav(`/calisanlar/${done.employee.id}`)}>Profili aç</Button>
            <Button onClick={() => { setDone(null); setF(empty()); }}>Bir çalışan daha ekle</Button>
            <Link to="/calisanlar" className="btn">Listeye dön</Link>
          </div>
        </Card>
      </>
    );
  }

  return (
    <>
      <div className="breadcrumb"><Link to="/calisanlar">Çalışanlar</Link> › Yeni çalışan</div>
      <h1 className="page-title">Yeni Çalışan</h1>
      <form className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 760 }} onSubmit={submit} autoComplete="off">
        <div className="grid-2">
          <Field id="fn" label="Ad *"><input id="fn" className="input" value={f.firstName} onChange={set('firstName')} /></Field>
          <Field id="ln" label="Soyad *"><input id="ln" className="input" value={f.lastName} onChange={set('lastName')} /></Field>
          <Field id="em" label="İş e-postası"><input id="em" type="email" className="input" value={f.email} onChange={set('email')} placeholder="ad@arita.com.tr" /></Field>
          <Field id="ph" label="Telefon"><input id="ph" type="tel" className="input" value={f.phone} onChange={set('phone')} placeholder="+90 5xx xxx xx xx" /></Field>
          <Field id="ti" label="Unvan"><input id="ti" className="input" value={f.title} onChange={set('title')} /></Field>
          <Field id="dp" label="Birim">
            <select id="dp" className="input" value={f.department} onChange={set('department')}>
              <option value="">Seçin</option>{departmentNames().map((d) => <option key={d}>{d}</option>)}
            </select>
          </Field>
          <Field id="mg" label="Yöneticisi">
            <select id="mg" className="input" value={f.manager} onChange={set('manager')}>
              <option value="">Seçin</option>{all.filter((e) => e.status === 'active').map((e) => <option key={e.id}>{e.name}</option>)}
            </select>
          </Field>
          {!LIVE && <Field id="of" label="Çalışma yeri">
            <select id="of" className="input" value={f.office} onChange={set('office')}>
              <option>İstanbul Ofis</option><option>Ankara Şube</option><option>Uzaktan</option>
            </select>
          </Field>}
          <Field id="st" label="İşe giriş tarihi"><input id="st" type="date" className="input" value={f.start} onChange={set('start')} /></Field>
          <Field id="bd" label="Doğum tarihi"><input id="bd" type="date" className="input" value={f.birth} onChange={set('birth')} /></Field>
        </div>
        <div>
          <span className="label">Uygulamadaki yetkisi</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {['employee', 'manager', 'hr'].map((r) => (
              <button key={r} type="button" className={'choice' + (f.role === r ? ' active' : '')} onClick={() => setF((x) => ({ ...x, role: r }))}>{roleLabels[r]}</button>
            ))}
          </div>
          <p className="muted small" style={{ marginTop: 8 }}>Müdür kendi ekibinin giriş-çıkışlarını görür ve onaylar. İK tüm çalışanları ve ayarları yönetir.</p>
        </div>
        {err && <div role="alert" style={{ color: 'var(--color-warn-text)', fontSize: 13 }}>{err}</div>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <Link to="/calisanlar" className="btn btn--lg">Vazgeç</Link>
          <Button primary lg type="submit" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Kaydet ve davet kodu oluştur'}</Button>
        </div>
      </form>
    </>
  );
}

function Field({ id, label, children }) {
  return <div><label className="label" htmlFor={id}>{label}</label>{children}</div>;
}
