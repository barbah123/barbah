import { useEffect, useState } from 'react';
import { Button } from './ui';
import { useAuth } from '../data/api';
import { createInvite, whatsappLink } from '../data/store';

const isHR = (me) => me?.role === 'admin' || me?.role === 'hr';
/** Kod üretirken gönderilecek rol: yalnızca İK kişinin mevcut rolünü korur; müdür için sunucu "çalışan" kabul eder. */
export const inviteRole = (me, e) => (isHR(me) && e.role && !(e.role === 'admin' && me.role !== 'admin') ? e.role : undefined);
export const canInvite = (me) => isHR(me) || me?.role === 'manager';

const copyText = async (t) => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } };
const until = (s) => new Date(s * 1000).toLocaleDateString('tr-TR');

function useEsc(onClose) {
  useEffect(() => { const k = (ev) => ev.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
}

/** Profilde tek kişi için aktivasyon / parola sıfırlama kodu */
export function InviteDialog({ employee: e, onClose }) {
  const { me } = useAuth();
  const reset = e.status === 'active';
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  useEsc(onClose);
  const make = async () => {
    setBusy(true); setErr('');
    try { setRes(await createInvite(e, inviteRole(me, e))); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const copy = async () => { if (await copyText(res.share)) { setCopied(true); setTimeout(() => setCopied(false), 2000); } };
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="inv-t" onClick={(ev) => ev.stopPropagation()}>
        <h2 id="inv-t" className="card__title" style={{ fontSize: 18 }}>{reset ? 'Parola sıfırlama kodu' : 'Aktivasyon kodu'} · {e.name}</h2>
        {!res ? (
          <>
            <p className="muted small">
              {reset
                ? `${e.name} uygulamaya zaten giriş yapmış. Üreteceğiniz kodla yeni parola belirler.`
                : `${e.name} bu kodla Rita uygulamasında hesabını açar ve kendi parolasını belirler.`}
              {' '}Kod 7 gün geçerli ve tek kullanımlıktır; daha önce üretilmiş kullanılmamış kod geçersiz olur.
            </p>
            {err && <div className="warn-text" role="alert">{err}</div>}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn--lg" onClick={onClose}>Vazgeç</button>
              <button type="button" className="btn btn--primary btn--lg" disabled={busy} onClick={make}>{busy ? 'Üretiliyor…' : 'Kodu üret'}</button>
            </div>
          </>
        ) : (
          <>
            <div>
              <div className="muted small">{until(res.expiresAt)} tarihine kadar geçerli · tek kullanımlık</div>
              <div className="code">{res.code}</div>
            </div>
            <p className="small">Bu mesajı çalışana WhatsApp veya SMS ile gönderin.</p>
            <pre className="share">{res.share}</pre>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <Button primary onClick={copy}>{copied ? 'Kopyalandı ✓' : 'Mesajı kopyala'}</Button>
              <a className="btn" href={whatsappLink(e.phone, res.share)} target="_blank" rel="noreferrer">WhatsApp ile gönder</a>
              <button type="button" className="btn" onClick={onClose}>Kapat</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Davet bekleyenlerin hepsine tek seferde kod: sonuç Excel'e kopyalanır ya da satır satır WhatsApp'tan gönderilir */
export function BulkInvite({ people, onClose }) {
  const { me } = useAuth();
  const [sel, setSel] = useState(() => new Set(people.map((p) => p.id)));
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  useEsc(() => !busy && onClose());
  const chosen = people.filter((p) => sel.has(p.id));
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const run = async () => {
    setBusy(true);
    const out = chosen.map((p) => ({ p, code: '', share: '', err: '' }));
    setRows([...out]);
    // Sırayla: hatalar kişi kişi görünsün, sunucu yorulmasın
    for (const r of out) {
      try { Object.assign(r, await createInvite(r.p, inviteRole(me, r.p))); } catch (x) { r.err = x.message; }
      setRows([...out]);
    }
    setBusy(false);
  };
  const done = rows?.filter((r) => r.code) ?? [];
  const copyAll = async () => {
    const t = [['Ad Soyad', 'Telefon', 'E-posta', 'Aktivasyon kodu', 'Mesaj'],
      ...done.map((r) => [r.p.name, r.p.phone === '—' ? '' : r.p.phone, r.p.email === '—' ? '' : r.p.email, r.code, r.share.replace(/\n/g, ' ')])].map((x) => x.join('\t')).join('\n');
    setToast((await copyText(t)) ? `${done.length} kişi kopyalandı. Excel'e yapıştırabilirsiniz.` : 'Tarayıcı panoya kopyalamaya izin vermedi.');
  };

  return (
    <div className="modal-bg" onClick={() => !busy && onClose()}>
      <div className="modal modal--wide" role="dialog" aria-modal="true" aria-labelledby="binv-t" onClick={(ev) => ev.stopPropagation()}>
        <h2 id="binv-t" className="card__title" style={{ fontSize: 18 }}>Davet bekleyenlere aktivasyon kodu</h2>
        {!rows ? (
          <>
            <p className="muted small">Seçilen her kişiye 7 gün geçerli, tek kullanımlık bir kod üretilir. Daha önce üretilmiş kullanılmamış kodlar geçersiz olur. Kodlar sonra Excel'e kopyalanabilir ya da WhatsApp'tan tek tek gönderilebilir.</p>
            {people.length === 0 ? <div className="muted">Davet bekleyen çalışan yok.</div> : (
              <>
                <div className="small" style={{ display: 'flex', gap: 12 }}>
                  <b>{chosen.length} / {people.length} seçili</b>
                  <button type="button" className="linkbtn" onClick={() => setSel(new Set(people.map((p) => p.id)))}>Tümünü seç</button>
                  <button type="button" className="linkbtn" onClick={() => setSel(new Set())}>Hiçbiri</button>
                </div>
                <div className="inv-list">
                  {people.map((p) => (
                    <label key={p.id} className="inv-row">
                      <input type="checkbox" checked={sel.has(p.id)} onChange={() => toggle(p.id)} />
                      <span className="inv-row__name">{p.name}</span>
                      <span className="muted small">{p.phone !== '—' ? p.phone : 'telefon yok'}</span>
                    </label>
                  ))}
                </div>
              </>
            )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn--lg" onClick={onClose}>Vazgeç</button>
              <button type="button" className="btn btn--primary btn--lg" disabled={!chosen.length} onClick={run}>{chosen.length || ''} Kişiye Kod Üret</button>
            </div>
          </>
        ) : (
          <>
            <div className="small">
              {busy ? `Üretiliyor… ${rows.filter((r) => r.code || r.err).length} / ${rows.length}` : `${done.length} kod üretildi`}
              {rows.some((r) => r.err) && <span className="warn-text"> · {rows.filter((r) => r.err).length} kişide hata</span>}
            </div>
            <div className="inv-list">
              {rows.map((r) => (
                <div key={r.p.id} className="inv-row">
                  <span className="inv-row__name">{r.p.name}</span>
                  {r.err ? <span className="warn-text small">{r.err}</span>
                    : r.code ? <>
                      <code className="inv-row__code">{r.code}</code>
                      <a className="btn btn--sm" href={whatsappLink(r.p.phone, r.share)} target="_blank" rel="noreferrer">WhatsApp</a>
                    </> : <span className="muted small">bekliyor…</span>}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn--lg" disabled={busy || !done.length} onClick={copyAll}>Excel için kopyala</button>
              <button type="button" className="btn btn--primary btn--lg" disabled={busy} onClick={onClose}>Kapat</button>
            </div>
            {toast && <div className="muted small" role="status">{toast}</div>}
          </>
        )}
      </div>
    </div>
  );
}
