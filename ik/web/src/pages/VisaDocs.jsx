import { useRef, useState } from 'react';
import { Button, Card, Tag } from '../components/ui';
import { addDoc, formatDate, removeDoc, useDocs, useDocsLoader } from '../data/store';

const OK_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif'];
const MAX = 10 * 1024 * 1024;
const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const day = (ts) => new Date(ts).toLocaleDateString('tr-TR');

function validity(iso) {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const left = Math.round((new Date(y, m - 1, d) - now) / 86400000);
  if (left < 0) return <Tag tone="danger">Süresi doldu</Tag>;
  if (left <= 30) return <Tag tone="warn">{left} gün kaldı</Tag>;
  return <Tag>{formatDate(iso)} tarihine kadar</Tag>;
}

export default function VisaDocs({ employee: e }) {
  useDocsLoader(e.id);
  const docs = useDocs(e.id);
  const [busy, setBusy] = useState(false);
  const first = e.name.split(' ')[0];
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [meta, setMeta] = useState({ title: '', country: '', validUntil: '' });
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [drag, setDrag] = useState(false);

  const choose = (f) => {
    setErr(''); setNotice('');
    if (!f) return;
    if (!OK_TYPES.includes(f.type)) return setErr('Yalnızca PDF, JPG, PNG veya HEIC yüklenebilir.');
    if (f.size > MAX) return setErr('Dosya en fazla 10 MB olabilir.');
    setFile(f);
    setMeta((m) => ({ ...m, title: m.title || f.name.replace(/\.[^.]+$/, '') }));
  };
  const save = async (ev) => {
    ev.preventDefault();
    setErr(''); setBusy(true);
    try {
      await addDoc(e.id, file, meta);
      setFile(null); setMeta({ title: '', country: '', validUntil: '' });
      setNotice(e.hasAccount === false
        ? `Yüklendi. ${first} uygulamayı aktive edince görecek.`
        : `Yüklendi. ${first} adlı çalışanın telefonuna bildirim gönderildi.`);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const remove = async (id) => {
    setErr('');
    try { await removeDoc(id); } catch (x) { setErr(x.message); }
    setConfirm(null);
  };

  return (
    <>
      <div className="lock-note">
        <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="4" y="9" width="12" height="9" rx="2" fill="currentColor" /><path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
        <div>
          <b>Yalnızca {first} açabilir.</b> Yüklediğiniz belgeyi {first} kendi Rita uygulamasından görüp indirir. Siz ve diğer yöneticiler
          yalnızca belgenin adını ve açılıp açılmadığını görürsünüz; içeriği açamazsınız. Dosyalar şifreli saklanır.
        </div>
      </div>

      {!file ? (
        <label className={'drop' + (drag ? ' drop--on' : '')}
          onDragOver={(ev) => { ev.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(ev) => { ev.preventDefault(); setDrag(false); choose(ev.dataTransfer.files[0]); }}>
          <input ref={input} type="file" accept=".pdf,.jpg,.jpeg,.png,.heic,application/pdf,image/*" hidden onChange={(ev) => { choose(ev.target.files[0]); ev.target.value = ''; }} />
          <b>Vize belgesi yükle</b>
          <span className="muted small">Dosyayı buraya sürükleyin ya da tıklayıp seçin · PDF, JPG, PNG, HEIC · en fazla 10 MB</span>
        </label>
      ) : (
        <form className="card" onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 14, borderColor: 'var(--color-accent)' }}>
          <div className="card__title">Yeni vize belgesi</div>
          <div className="muted small">Dosya: {file.name} · {size(file.size)}</div>
          <div className="grid-3">
            <div><label className="label" htmlFor="vt">Belge adı</label><input id="vt" className="input" value={meta.title} onChange={(ev) => setMeta({ ...meta, title: ev.target.value })} /></div>
            <div><label className="label" htmlFor="vc">Ülke</label><input id="vc" className="input" placeholder="Almanya" value={meta.country} onChange={(ev) => setMeta({ ...meta, country: ev.target.value })} /></div>
            <div><label className="label" htmlFor="vu">Geçerlilik bitişi</label><input id="vu" type="date" className="input" value={meta.validUntil} onChange={(ev) => setMeta({ ...meta, validUntil: ev.target.value })} /></div>
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <Button onClick={() => setFile(null)}>Vazgeç</Button>
            <Button primary type="submit" disabled={busy}>{busy ? 'Yükleniyor…' : 'Yükle ve bildirim gönder'}</Button>
          </div>
        </form>
      )}
      {err && <div role="alert" style={{ color: 'var(--color-danger, #b42318)', fontSize: 13 }}>{err}</div>}
      {notice && <div role="status" style={{ color: 'var(--color-accent-text)', fontSize: 13 }}>{notice}</div>}

      <Card title={`Vize Belgeleri (${docs.length})`}>
        {docs.length === 0 && <div className="muted small" style={{ padding: '10px 0' }}>Henüz vize belgesi yüklenmedi.</div>}
        {docs.map((d) => (
          <div className="doc" key={d.id}>
            <div className="doc__icon" aria-hidden="true">{d.type === 'PDF' ? 'PDF' : 'IMG'}</div>
            <div className="row__body">
              <div className="doc__title"><span className="row__name">{d.title}</span>{validity(d.validUntil)}</div>
              <div className="row__meta">{[d.country, d.type, size(d.size), `${day(d.createdAt)} · ${d.uploadedBy}`].filter(Boolean).join(' · ')}</div>
              <div className="row__meta" style={{ color: d.openedAt ? 'var(--color-accent-text)' : undefined }}>
                {d.openedAt ? `✓ ${first} ${day(d.openedAt)} tarihinde açtı` : `${first} henüz açmadı`}
              </div>
            </div>
            {confirm === d.id ? (
              <div style={{ display: 'flex', gap: 6 }}>
                <Button onClick={() => setConfirm(null)}>Vazgeç</Button>
                <Button className="btn--danger" onClick={() => remove(d.id)}>Kalıcı olarak sil</Button>
              </div>
            ) : <Button onClick={() => setConfirm(d.id)}>Sil</Button>}
          </div>
        ))}
      </Card>
    </>
  );
}
