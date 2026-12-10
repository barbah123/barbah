// Yönetici / İK: bir çalışanın bir günündeki giriş-çıkış kayıtlarını düzelt.
// Kayıt silinmez; "geçersiz" sayılır. Saat düzeltilince ilk saat saklanır. Her işlem gerekçeyle denetim kaydına yazılır.
import { useCallback, useEffect, useState } from 'react';
import { Tag } from './ui';
import { addEvent, editEvent, fetchDayEvents, removeEvent } from '../data/attendance';
import { useSettings } from '../data/settings';

// Saatler şirketin saat diliminde (sunucu girilen saati de o dilimde yorumlar)
let TZ;
const hhmm = (ts) => (ts ? new Date(ts * 1000).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—');
const longDay = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });

export function EventTags({ e }) {
  return (
    <>
      {e.auto && <Tag tone="muted">Otomatik</Tag>}
      {e.source === 'manual' && <Tag tone="muted">Elle eklendi</Tag>}
      {e.original_ts ? <Tag tone="muted">Düzeltildi · ilk {hhmm(e.original_ts)}</Tag> : null}
    </>
  );
}

export default function DayEditor({ employeeId, name, date, correction, onClose, onChanged }) {
  TZ = useSettings().company?.timezone || undefined;
  const [events, setEvents] = useState(null);
  const [note, setNote] = useState(correction ? `Düzeltme talebi: ${correction.message}`.slice(0, 200) : '');
  const [form, setForm] = useState(null); // { id|null, type, time }
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try { setEvents(await fetchDayEvents(employeeId, date)); } catch (x) { setErr(x.message); }
  }, [employeeId, date]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const k = (ev) => ev.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const run = async (fn) => {
    if (!note.trim()) return setErr('Gerekçe yazın; denetim kaydında ve çalışanın bildiriminde görünür.');
    setBusy(true); setErr('');
    try { await fn(note.trim()); setForm(null); await load(); onChanged?.(); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const save = (ev) => {
    ev.preventDefault();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.time)) return setErr('Saati SS:DD biçiminde girin.');
    run((n) => (form.id ? editEvent(employeeId, date, form.id, { time: form.time, type: form.type, note: n }) : addEvent(employeeId, date, form.type, form.time, n)));
  };

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="de-t" onClick={(ev) => ev.stopPropagation()}>
        <div>
          <h2 id="de-t" className="card__title" style={{ fontSize: 18 }}>{name} · kayıtları düzenle</h2>
          <div className="muted small">{longDay(date)}</div>
        </div>
        {correction && (
          <div className="dayfix__req">
            <b>Çalışanın talebi</b>
            <p>{correction.message}</p>
            {(correction.proposed_in || correction.proposed_out) && (
              <span className="small">Önerilen: {[correction.proposed_in && `giriş ${correction.proposed_in}`, correction.proposed_out && `çıkış ${correction.proposed_out}`].filter(Boolean).join(' · ')}</span>
            )}
          </div>
        )}
        <label className="field">
          <span className="small"><b>Gerekçe</b> (zorunlu)</span>
          <input className="input" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Ör. Kamera kaydına göre çıkış 18:10" />
        </label>
        {!events ? <div className="muted">Yükleniyor…</div> : (
          <ol className="moves dayfix__list">
            {!events.length && <li className="muted small">Bu gün kayıt yok.</li>}
            {events.map((e) => {
              const off = e.status === 'rejected';
              return (
                <li key={e.id} className={off ? 'is-off' : ''}>
                  <b className="tnum">{hhmm(e.ts)}</b>
                  <span>{e.type === 'in' ? '→ Giriş' : '← Çıkış'}</span>
                  <EventTags e={e} />
                  {e.status === 'flagged' && <Tag tone="warn">Onay bekliyor</Tag>}
                  {off && <Tag tone="danger">Geçersiz</Tag>}
                  {!off && (
                    <span className="dayfix__acts">
                      <button type="button" className="linkbtn" onClick={() => setForm({ id: e.id, type: e.type, time: hhmm(e.ts) })}>Saati düzelt</button>
                      <button type="button" className="linkbtn linkbtn--danger" disabled={busy}
                        onClick={() => confirm('Kayıt geçersiz sayılsın mı? Silinmez; geçmişte "geçersiz" olarak görünür.') && run((n) => removeEvent(employeeId, date, e.id, n))}>Geçersiz say</button>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {form ? (
          <form className="dayfix__form" onSubmit={save}>
            <div className="dseg" role="radiogroup" aria-label="Tür">
              <button type="button" className={form.type === 'in' ? 'on' : ''} onClick={() => setForm({ ...form, type: 'in' })}>Giriş</button>
              <button type="button" className={form.type === 'out' ? 'on' : ''} onClick={() => setForm({ ...form, type: 'out' })}>Çıkış</button>
            </div>
            <input type="time" className="input" aria-label="Saat" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} required />
            <button type="button" className="btn" onClick={() => setForm(null)}>Vazgeç</button>
            <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Kaydediliyor…' : form.id ? 'Düzelt' : 'Ekle'}</button>
          </form>
        ) : (
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="btn" onClick={() => setForm({ id: null, type: 'in', time: correction?.proposed_in ?? '' })}>+ Giriş ekle</button>
            <button type="button" className="btn" onClick={() => setForm({ id: null, type: 'out', time: correction?.proposed_out ?? '' })}>+ Çıkış ekle</button>
          </div>
        )}
        {err && <div className="warn-text" role="alert">{err}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button type="button" className="btn btn--lg" onClick={onClose}>Kapat</button></div>
      </div>
    </div>
  );
}
