import { useEffect, useState } from 'react';
import { Button } from './ui';
import { LIVE, useAuth } from '../data/api';
import { createInvite, whatsappLink } from '../data/store';

const isHR = (me) => me?.role === 'admin' || me?.role === 'hr';
/** Kod üretirken gönderilecek rol: yalnızca İK kişinin mevcut rolünü korur; müdür için sunucu "çalışan" kabul eder. */
export const inviteRole = (me, e) => (isHR(me) && e.role && !(e.role === 'admin' && me.role !== 'admin') ? e.role : undefined);
export const canInvite = (me) => isHR(me) || me?.role === 'manager';
/** E-posta gönderimi sunucuda kurulu mu (Cloudflare Email Service) */
export const emailOn = (me) => !LIVE || !!me?.features?.email;
const mailOf = (e) => (e.email && e.email !== '—' ? e.email : '');

function MailResult({ r }) {
  if (r.emailedTo) return <div className="ok-text small">✓ Kod {r.emailedTo} adresine e-postayla gönderildi.</div>;
  if (r.emailError) return <div className="warn-text small">E-posta gönderilemedi: {r.emailError}. Kodu aşağıdan paylaşabilirsiniz.</div>;
  return null;
}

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
  const mail = mailOf(e);
  const make = async (send) => {
    setBusy(send ? 'mail' : 'code'); setErr('');
    try { setRes(await createInvite(e, inviteRole(me, e), send)); } catch (x) { setErr(x.message); } finally { setBusy(false); }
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
            {!emailOn(me) ? <p className="muted small">E-postayla gönderim henüz kurulmadı; kodu WhatsApp/SMS ile paylaşabilirsiniz.</p>
              : !mail && <p className="muted small">Kayıtlı e-posta adresi yok; e-postayla göndermek için önce profile e-posta ekleyin.</p>}
            {err && <div className="warn-text" role="alert">{err}</div>}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn--lg" onClick={onClose}>Vazgeç</button>
              <button type="button" className="btn btn--lg" disabled={!!busy} onClick={() => make(false)}>{busy === 'code' ? 'Üretiliyor…' : 'Yalnızca kodu üret'}</button>
              <button type="button" className="btn btn--primary btn--lg" disabled={!!busy || !emailOn(me) || !mail} onClick={() => make(true)}
                title={mail ? `${mail} adresine gönderilir` : undefined}>{busy === 'mail' ? 'Gönderiliyor…' : 'Kodu e-postayla gönder'}</button>
            </div>
            {mail && emailOn(me) && <div className="muted small" style={{ textAlign: 'right' }}>{mail}</div>}
          </>
        ) : (
          <>
            <div>
              <div className="muted small">{until(res.expiresAt)} tarihine kadar geçerli · tek kullanımlık</div>
              <div className="code">{res.code}</div>
            </div>
            <MailResult r={res} />
            <p className="small">{res.emailedTo ? 'İsterseniz WhatsApp veya SMS ile de gönderebilirsiniz.' : 'Bu mesajı çalışana WhatsApp veya SMS ile gönderin.'}</p>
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
  const [mail, setMail] = useState(() => emailOn(me));
  useEsc(() => !busy && onClose());
  const chosen = people.filter((p) => sel.has(p.id));
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const run = async () => {
    setBusy(true);
    const out = chosen.map((p) => ({ p, code: '', share: '', err: '' }));
    setRows([...out]);
    // Sırayla: hatalar kişi kişi görünsün, sunucu yorulmasın
    for (const r of out) {
      try { Object.assign(r, await createInvite(r.p, inviteRole(me, r.p), mail && !!mailOf(r.p))); } catch (x) { r.err = x.message; }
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
                      <span className="muted small">{[mailOf(p), p.phone !== '—' && p.phone].filter(Boolean).join(' · ') || 'iletişim bilgisi yok'}</span>
                    </label>
                  ))}
                </div>
              </>
            )}
            <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center', opacity: emailOn(me) ? 1 : 0.6 }}>
              <input type="checkbox" checked={mail} disabled={!emailOn(me)} onChange={(ev) => setMail(ev.target.checked)} />
              Kodları kayıtlı e-posta adreslerine de gönder
              {emailOn(me) ? <span className="muted">({chosen.filter(mailOf).length} kişinin e-postası var)</span> : <span className="muted">(e-posta gönderimi henüz kurulmadı)</span>}
            </label>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn--lg" onClick={onClose}>Vazgeç</button>
              <button type="button" className="btn btn--primary btn--lg" disabled={!chosen.length} onClick={run}>{chosen.length || ''} Kişiye Kod Üret</button>
            </div>
          </>
        ) : (
          <>
            <div className="small">
              {busy ? `Üretiliyor… ${rows.filter((r) => r.code || r.err).length} / ${rows.length}` : `${done.length} kod üretildi`}
              {rows.some((r) => r.emailedTo) && <span> · {rows.filter((r) => r.emailedTo).length} e-posta gönderildi</span>}
              {rows.some((r) => r.err) && <span className="warn-text"> · {rows.filter((r) => r.err).length} kişide hata</span>}
            </div>
            <div className="inv-list">
              {rows.map((r) => (
                <div key={r.p.id} className="inv-row">
                  <span className="inv-row__name">{r.p.name}</span>
                  {r.err ? <span className="warn-text small">{r.err}</span>
                    : r.code ? <>
                      <code className="inv-row__code">{r.code}</code>
                      {r.emailedTo ? <span className="ok-text small" title={r.emailedTo}>✓ e-posta</span>
                        : mail && <span className="warn-text small" title={r.emailError}>{mailOf(r.p) ? 'e-posta gitmedi' : 'e-posta yok'}</span>}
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
