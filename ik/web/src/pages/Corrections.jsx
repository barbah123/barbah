// Giriş-çıkış düzeltme talepleri: çalışan mobil uygulamadan bir gün için bildirir, İK/yönetici günü düzeltip talebi kapatır.
import { useCallback, useEffect, useState } from 'react';
import { Face, Tag } from '../components/ui';
import DayEditor from '../components/DayEditor';
import { fetchCorrections, resolveCorrection } from '../data/attendance';

const longDay = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'long' });
const stamp = (ts) => new Date(ts * 1000).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const TABS = [['open', 'Bekleyen'], ['done', 'Düzeltilen'], ['rejected', 'Reddedilen']];

export default function Corrections() {
  const [status, setStatus] = useState('open');
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState(null);
  const [reject, setReject] = useState(null); // { id, text }
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    try { setList(await fetchCorrections({ status })); setErr(''); } catch (x) { setErr(x.message); }
  }, [status]);
  useEffect(() => { setList(null); load(); }, [load]);

  const resolve = async (id, decision, response = '') => {
    setBusy(id); setErr('');
    try { await resolveCorrection(id, decision, response); setReject(null); await load(); window.dispatchEvent(new Event('rita:corrections')); } catch (x) { setErr(x.message); }
    setBusy(null);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Düzeltme Talepleri</h1>
          <div className="subtitle">Çalışanlar giriş-çıkış kayıtlarını değiştiremez; eksik ya da yanlış bir gün için mobil uygulamadan talep bırakır. Günü düzeltip talebi kapatın — çalışana bildirim gider.</div>
        </div>
      </div>
      <section className="card">
        <div className="dseg" role="tablist" aria-label="Durum" style={{ marginBottom: 14 }}>
          {TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={status === k} className={status === k ? 'on' : ''} onClick={() => setStatus(k)}>{l}</button>)}
        </div>
        {err && <div className="warn-text" role="alert">{err}</div>}
        {!list && !err && <div className="muted">Yükleniyor…</div>}
        {list && !list.length && <div className="muted">{status === 'open' ? 'Bekleyen talep yok.' : 'Kayıt yok.'}</div>}
        <ul className="corr">
          {list?.map((c) => (
            <li key={c.id} className="corr__item">
              <Face name={c.employee_name} size={40} />
              <div className="corr__body">
                <div><b>{c.employee_name}</b> <span className="muted small">· {c.department_name ?? ''}</span></div>
                <div className="small"><b>{longDay(c.date)}</b> <span className="muted">· {stamp(c.created_at)} tarihinde bildirdi</span></div>
                <p className="corr__msg">{c.message}</p>
                {(c.proposed_in || c.proposed_out) && <div className="small">Önerilen: {[c.proposed_in && `giriş ${c.proposed_in}`, c.proposed_out && `çıkış ${c.proposed_out}`].filter(Boolean).join(' · ')}</div>}
                {c.status !== 'open' && (
                  <div className="small" style={{ marginTop: 6 }}>
                    <Tag tone={c.status === 'done' ? 'ok' : 'danger'}>{c.status === 'done' ? 'Düzeltildi' : 'Reddedildi'}</Tag>
                    {' '}{c.resolved_by_name}{c.resolved_at ? ` · ${stamp(c.resolved_at)}` : ''}{c.response ? ` — ${c.response}` : ''}
                  </div>
                )}
                {reject?.id === c.id && (
                  <form className="corr__reject" onSubmit={(e) => { e.preventDefault(); if (reject.text.trim()) resolve(c.id, 'rejected', reject.text.trim()); }}>
                    <input className="input" autoFocus placeholder="Ret gerekçesi (çalışana iletilir)" value={reject.text} onChange={(e) => setReject({ id: c.id, text: e.target.value })} />
                    <button type="button" className="btn" onClick={() => setReject(null)}>Vazgeç</button>
                    <button type="submit" className="btn btn--danger" disabled={!reject.text.trim() || busy === c.id}>Reddet</button>
                  </form>
                )}
              </div>
              {c.status === 'open' && reject?.id !== c.id && (
                <div className="corr__acts">
                  <button type="button" className="btn btn--primary" onClick={() => setEditing(c)}>Günü düzenle</button>
                  <button type="button" className="btn" disabled={busy === c.id} onClick={() => resolve(c.id, 'done')}>Düzeltildi</button>
                  <button type="button" className="linkbtn linkbtn--danger" onClick={() => setReject({ id: c.id, text: '' })}>Reddet</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      {editing && (
        <DayEditor employeeId={editing.employee_id} name={editing.employee_name} date={editing.date} correction={editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}
