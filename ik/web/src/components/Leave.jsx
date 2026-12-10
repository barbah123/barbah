// İzin ekranlarının ortak parçaları: talep tablosu (onay / ret / iptal) ve İK'nın çalışan adına izin girdiği form.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Face, Tag } from './ui';
import { can } from '../data/api';
import { isoDate } from '../data/dates';
import { STATUS, attachReport, cancelLeave, openReport, createLeave, decideLeave, estimateDays, fetchEmployeeLeaves, fetchTypes, fmtDays, rangeText } from '../data/leaves';
import { matches, useEmployees } from '../data/store';

/** Talep tablosu. showEmployee=false: çalışan kartında (kişi sütunu gizli). */
export function LeaveTable({ rows, showEmployee = true, onChange, empty = 'Kayıt yok.' }) {
  const [busy, setBusy] = useState(null);
  const [ask, setAsk] = useState(null); // { id, kind: 'reject' | 'cancel' }
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const today = isoDate();

  const act = async (fn) => {
    setErr('');
    try { await fn(); setAsk(null); setNote(''); onChange?.(); } catch (x) { setErr(x.message); }
    setBusy(null);
  };

  return (
    <div className="daily__scroll">
      {err && <div className="warn-text" role="alert" style={{ margin: '0 20px 8px' }}>{err}</div>}
      <table className="table lv__table">
        <thead>
          <tr>
            {showEmployee && <th>Çalışan</th>}
            <th>Tür</th><th>Tarih</th><th className="num">Gün</th><th>Durum</th><th>Açıklama</th><th className="no-print" />
          </tr>
        </thead>
        <tbody>
          {!rows.length && <tr><td colSpan={showEmployee ? 7 : 6} className="muted">{empty}</td></tr>}
          {rows.map((r) => {
            const [label, tone] = STATUS[r.status] ?? [r.status, 'muted'];
            const name = `${r.first_name} ${r.last_name}`;
            const ongoing = r.status === 'approved' && r.start_date <= today && r.end_date >= today;
            const asking = ask?.id === r.id;
            return (
              <tr key={r.id} className={asking ? 'is-open' : ''}>
                {showEmployee && (
                  <td data-l="Çalışan">
                    <Link to={`/calisanlar/${r.employee_id}?sekme=izin`} className="person lv__person">
                      <Face name={name} size={32} />
                      <div><div className="row__name">{name}</div><div className="row__meta">{r.title || r.department_name || ''}</div></div>
                    </Link>
                  </td>
                )}
                <td data-l="Tür">
                  {r.type_name}{!r.paid && <div className="row__meta">ücretsiz</div>}
                  <ReportCell r={r} onChange={onChange} onError={setErr} />
                </td>
                <td data-l="Tarih" className="nowrap">{rangeText(r.start_date, r.end_date)}{r.half_day ? <div className="row__meta">yarım gün</div> : null}</td>
                <td data-l="Gün" className="num tnum nowrap">{fmtDays(r.days)}</td>
                <td data-l="Durum">
                  <Tag tone={ongoing ? 'ok' : tone}>{ongoing ? 'İzinde' : label}</Tag>
                  {r.decided_by_name && r.status !== 'pending' && <div className="row__meta">{r.decided_by_name}</div>}
                </td>
                <td data-l="Açıklama" className="lv__note">
                  {r.note && <div>{r.note}</div>}
                  {r.decision_note && <div className="row__meta">Yanıt: {r.decision_note}</div>}
                </td>
                <td className="no-print lv__act">
                  {asking ? (
                    <form className="lv__ask" onSubmit={(e) => { e.preventDefault(); setBusy(r.id); act(() => (ask.kind === 'reject' ? decideLeave(r.id, 'reject', note) : cancelLeave(r.id, note))); }}>
                      <input className="input" autoFocus placeholder={ask.kind === 'reject' ? 'Reddetme nedeni' : 'İptal nedeni'} value={note} onChange={(e) => setNote(e.target.value)} />
                      <button type="submit" className="btn btn--danger" disabled={busy === r.id || note.trim().length < 3}>{ask.kind === 'reject' ? 'Reddet' : 'İptal et'}</button>
                      <button type="button" className="btn" onClick={() => { setAsk(null); setNote(''); }}>Vazgeç</button>
                    </form>
                  ) : r.can_decide ? (
                    <div className="lv__btns">
                      <button type="button" className="btn btn--primary" disabled={busy === r.id} onClick={() => { setBusy(r.id); act(() => decideLeave(r.id, 'approve')); }}>Onayla</button>
                      <button type="button" className="btn" onClick={() => setAsk({ id: r.id, kind: 'reject' })}>Reddet</button>
                    </div>
                  ) : r.status === 'approved' && r.end_date >= today && can('employees') ? (
                    <button type="button" className="linkbtn small" onClick={() => setAsk({ id: r.id, kind: 'cancel' })}>İptal et</button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Tablo hücresi: rapor varsa "Raporu aç", hastalık izninde eksikse "Rapor ekle" (İK / onaylayan). */
export function ReportCell({ r, onChange, onError, bare = false }) {
  const [busy, setBusy] = useState(false);
  const run = async (fn) => { onError?.(''); setBusy(true); try { await fn(); } catch (x) { onError?.(x.message); } setBusy(false); };
  const mayAttach = (r.can_decide || can('employees')) && (r.status === 'pending' || r.status === 'approved');
  if (r.report_id) {
    return (
      <div className="lv__report no-print">
        <button type="button" className="linkbtn small" disabled={busy} onClick={() => run(() => openReport(r.id))} title={r.report_name || ''}>
          📎 Raporu aç
        </button>
        {!bare && r.report_institution && <div className="row__meta">{r.report_institution}</div>}
      </div>
    );
  }
  if (r.type_code !== 'sick' || r.status === 'rejected' || r.status === 'cancelled') return null;
  return (
    <div className="lv__report">
      <div className="row__meta warn-text">Rapor eklenmemiş</div>
      {mayAttach && (
        <label className="linkbtn small no-print">
          {busy ? 'Yükleniyor…' : '+ Rapor ekle'}
          <input type="file" hidden accept="application/pdf,image/*" disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(async () => { await attachReport(r.id, f); onChange?.(); }); }} />
        </label>
      )}
    </div>
  );
}

/** İK / yetkili müdür çalışan adına izin girer; kayıt onaylı olarak düşer. */
export function LeaveForm({ employee, onDone, onCancel }) {
  const emps = useEmployees();
  const [types, setTypes] = useState([]);
  const [f, setF] = useState({ employee_id: employee?.id ?? '', type_id: '', start: isoDate(), end: isoDate(), half: false, note: '', institution: '' });
  const [file, setFile] = useState(null);
  const [q, setQ] = useState('');
  const [bal, setBal] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  useEffect(() => { fetchTypes().then((t) => { setTypes(t); setF((x) => ({ ...x, type_id: x.type_id || t[0]?.id })); }, (x) => setErr(x.message)); }, []);
  useEffect(() => {
    setBal(null);
    if (f.employee_id) fetchEmployeeLeaves(f.employee_id).then((d) => setBal(d.balance), () => {});
  }, [f.employee_id]);

  const type = types.find((t) => t.id === f.type_id);
  const single = f.start && f.start === f.end;
  const days = type ? estimateDays(f.start, f.end, type.counting, f.half && single) : 0;
  const candidates = useMemo(() => emps.filter((e) => e.status !== 'passive' && (!q || matches(q, [e.name, e.department, e.title]))).slice(0, 8), [emps, q]);
  const chosen = emps.find((e) => String(e.id) === String(f.employee_id));

  const submit = async (e) => {
    e.preventDefault();
    if (!f.employee_id) return setErr('Çalışanı seçin.');
    setBusy(true); setErr('');
    try {
      const r = await createLeave({ employee_id: f.employee_id, type_id: f.type_id, start_date: f.start, end_date: f.end, half_day: f.half && single, note: f.note.trim() || undefined });
      if (file && type?.code === 'sick') {
        try { await attachReport(r.id, file, f.institution.trim() || undefined); }
        catch (x) { r.warning = [r.warning, `İzin kaydedildi ama rapor yüklenemedi: ${x.message}`].filter(Boolean).join(' '); }
      }
      onDone?.(r);
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };

  return (
    <form className="card lv__form" onSubmit={submit}>
      <div className="card__head"><h2 className="card__title">İzin gir</h2><span className="muted small">Çalışan adına girilen izin onaylı kaydedilir ve çalışana bildirim gider.</span></div>
      {!employee && (
        <div>
          <span className="label">Çalışan</span>
          {chosen ? (
            <div className="lv__chosen"><Face name={chosen.name} size={30} /><b>{chosen.name}</b><span className="muted small">{chosen.department}</span>
              <button type="button" className="linkbtn small" onClick={() => setF((x) => ({ ...x, employee_id: '' }))}>Değiştir</button></div>
          ) : (
            <>
              <input className="input" placeholder="Ad, birim veya unvan ile ara" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
              <div className="lv__pick">
                {candidates.map((e) => (
                  <button key={e.id} type="button" className="choice" onClick={() => { setF((x) => ({ ...x, employee_id: e.id })); setQ(''); }}>{e.name}</button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
      <div>
        <span className="label">İzin türü</span>
        <div className="lv__types">
          {types.map((t) => (
            <button key={t.id} type="button" className={'choice' + (f.type_id === t.id ? ' active' : '')} onClick={() => setF((x) => ({ ...x, type_id: t.id }))}>{t.name}</button>
          ))}
        </div>
      </div>
      <div className="lv__dates">
        <div><label className="label" htmlFor="lv-s">Başlangıç</label><input id="lv-s" type="date" className="input" value={f.start} onChange={(e) => setF((x) => ({ ...x, start: e.target.value, end: x.end < e.target.value ? e.target.value : x.end }))} /></div>
        <div><label className="label" htmlFor="lv-e">Bitiş</label><input id="lv-e" type="date" className="input" min={f.start} value={f.end} onChange={set('end')} /></div>
        {single && <label className="check lv__half"><input type="checkbox" checked={f.half} onChange={set('half')} /> Yarım gün</label>}
      </div>
      <div className="lv__calc">
        <b>{fmtDays(days)}</b> {type?.counting === 'calendar' ? 'takvim günü' : 'iş günü (hafta sonu ve resmi tatiller sayılmaz)'}
        {!!type?.max_days && days > type.max_days && <span className="warn-text"> · {type.name} en fazla {type.max_days} gün</span>}
        {!!type?.uses_balance && bal && (
          <div className={'small ' + (days > bal.available ? 'warn-text' : 'muted')}>
            Kullanılabilir yıllık izin: {fmtDays(bal.available)}
            {days > bal.available && ` — bakiye ${fmtDays(bal.available - days)}e düşecek (avans izin).`}
          </div>
        )}
      </div>
      {type?.code === 'sick' && (
        <div className="lv__dates">
          <div><label className="label" htmlFor="lv-i">Raporu veren kurum</label><input id="lv-i" className="input" maxLength={120} value={f.institution} onChange={set('institution')} placeholder="Ör. Devlet hastanesi" /></div>
          <div>
            <label className="label" htmlFor="lv-f">Rapor belgesi (PDF / fotoğraf)</label>
            <input id="lv-f" type="file" className="input" accept="application/pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
        </div>
      )}
      <div><label className="label" htmlFor="lv-n">Açıklama (isteğe bağlı)</label><input id="lv-n" className="input" maxLength={500} value={f.note} onChange={set('note')} placeholder="Ör. Doktor raporu, evrak İK'da" /></div>
      {err && <div className="warn-text" role="alert">{err}</div>}
      <div className="lv__foot">
        {onCancel && <button type="button" className="btn" onClick={onCancel}>Vazgeç</button>}
        <button type="submit" className="btn btn--primary" disabled={busy || !days}>{busy ? 'Kaydediliyor…' : 'İzni kaydet'}</button>
      </div>
    </form>
  );
}
