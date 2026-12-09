// Çalışan kartı → İzin sekmesi: yasal yıllık izin bakiyesi (nasıl hesaplandığıyla), talepler, devir/avans düzeltmeleri.
import { useCallback, useEffect, useState } from 'react';
import { Card, Progress } from './ui';
import { LeaveForm, LeaveTable } from './Leave';
import { can } from '../data/api';
import { addAdjustment, entitlements, fetchEmployeeLeaves, fmtDays, useLeavesVersion } from '../data/leaves';
import { formatDate, updateEmployee } from '../data/store';

export function useEmployeeLeaves(id) {
  const v = useLeavesVersion();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => { fetchEmployeeLeaves(id).then((d) => { setData(d); setErr(''); }, (x) => setErr(x.message)); }, [id]);
  useEffect(load, [load, v]);
  return { data, err, load };
}

/** Profilin sağ sütunundaki kısa özet. */
export function LeaveBalanceMini({ employee, onOpen }) {
  const { data } = useEmployeeLeaves(employee.id);
  const b = data?.balance;
  const upcoming = data?.requests.filter((r) => r.status !== 'rejected' && r.status !== 'cancelled' && r.end_date >= data.today).slice(-1)[0];
  return (
    <Card title="İzin Bakiyesi" action={<button type="button" className="linkbtn small" onClick={onOpen}>Ayrıntı</button>}>
      {!b ? <div className="muted small">Yükleniyor…</div> : (
        <>
          <div className="small" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Yıllık izin</span><b className={b.available < 0 ? 'late' : ''}>{fmtDays(b.available)} kullanılabilir</b>
          </div>
          {b.earned + b.adjustments > 0 && <div style={{ marginTop: 6 }}><Progress value={Math.max(0, b.remaining)} max={Math.max(1, b.earned + b.adjustments)} /></div>}
          <div className="muted small" style={{ marginTop: 8 }}>
            {!b.hire_date ? 'İşe giriş tarihi girilmemiş.' : b.next ? `${formatDate(b.next.date)}: +${b.next.days} gün hak edecek` : ''}
          </div>
          {upcoming && <div className="small" style={{ marginTop: 6 }}>{upcoming.status === 'pending' ? 'Bekleyen talep' : 'Yaklaşan izin'}: {upcoming.type_name}, {formatDate(upcoming.start_date)}</div>}
        </>
      )}
    </Card>
  );
}

export default function EmployeeLeaves({ employee }) {
  const { data, err, load } = useEmployeeLeaves(employee.id);
  const [form, setForm] = useState(false);
  const [msg, setMsg] = useState('');
  if (err) return <div className="card warn-text">{err}</div>;
  if (!data) return <div className="card muted">Yükleniyor…</div>;
  const b = data.balance;
  const manage = can('employees') && data.can_manage !== false;

  return (
    <div className="col" style={{ gap: 16 }}>
      <section className="lv__bal card">
        <div className="lv__balmain">
          <div className="muted small">Kullanılabilir yıllık izin</div>
          <div className={'lv__big ' + (b.available < 0 ? 'late' : '')}>{fmtDays(b.available)}</div>
          {b.pending > 0 && <div className="small muted">{fmtDays(b.pending)} onay bekleyen talep düşüldü</div>}
          {b.available < 0 && <div className="small late">Avans izin kullanılmış; sonraki hak edişten düşülür.</div>}
        </div>
        <dl className="lv__nums">
          <div><dt>Yasal hak (toplam)</dt><dd>{fmtDays(b.earned)}</dd></div>
          <div><dt>Devir / düzeltme</dt><dd>{b.adjustments > 0 ? '+' : ''}{fmtDays(b.adjustments)}</dd></div>
          <div><dt>Kullanılan</dt><dd>−{fmtDays(b.used)}</dd></div>
          <div><dt>Kalan</dt><dd><b>{fmtDays(b.remaining)}</b></dd></div>
        </dl>
        <Basis employee={employee} b={b} onSaved={load} />
      </section>

      {msg && <div className="lv__toast" role="status">{msg}</div>}
      {form && <LeaveForm employee={employee} onCancel={() => setForm(false)} onDone={(r) => { setForm(false); setMsg(`${r.type_name} kaydedildi.${r.warning ? ' ' + r.warning : ''}`); load(); }} />}

      <Card title="İzin talepleri" action={manage && !form && <button type="button" className="btn btn--primary" onClick={() => setForm(true)}>+ İzin gir</button>} style={{ paddingBottom: 6 }}>
        <LeaveTable rows={data.requests} showEmployee={false} onChange={load} empty="Henüz izin kaydı yok." />
      </Card>

      <Adjustments employee={employee} list={data.adjustments} canEdit={can('employees')} onSaved={load} />
    </div>
  );
}

// Hesabın dayanağı: işe giriş ve doğum tarihi (düzenlenebilir) + yıl yıl hak ediş
function Basis({ employee, b, onSaved }) {
  const [edit, setEdit] = useState(false);
  const [hire, setHire] = useState(b.hire_date ?? '');
  const [birth, setBirth] = useState(b.birth_date ?? '');
  const [err, setErr] = useState('');
  const list = entitlements(b.hire_date, b.birth_date, new Date().toISOString().slice(0, 10));
  const save = async (e) => {
    e.preventDefault(); setErr('');
    try { await updateEmployee(employee.id, { hire_date: hire || null, birth_date: birth || null }); setEdit(false); onSaved(); } catch (x) { setErr(x.message); }
  };
  return (
    <div className="lv__basis">
      {!edit ? (
        <div className="small">
          İşe giriş: <b>{b.hire_date ? formatDate(b.hire_date) : 'girilmemiş'}</b>{b.hire_date ? ` (${b.service_years} yıl)` : ''} ·
          Doğum tarihi: <b>{b.birth_date ? formatDate(b.birth_date) : 'girilmemiş'}</b>
          {can('employees') && <> · <button type="button" className="linkbtn small" onClick={() => setEdit(true)}>Düzenle</button></>}
          {b.next && <div className="muted">Sonraki hak ediş: {formatDate(b.next.date)}, {b.next.year}. yıl → {b.next.days} gün</div>}
          {!b.hire_date && <div className="late">İşe giriş tarihi olmadan yıllık izin hakkı hesaplanamaz.</div>}
        </div>
      ) : (
        <form className="lv__basisform" onSubmit={save}>
          <label className="small">İşe giriş <input type="date" className="input" value={hire} onChange={(e) => setHire(e.target.value)} /></label>
          <label className="small">Doğum tarihi <input type="date" className="input" value={birth} onChange={(e) => setBirth(e.target.value)} /></label>
          <button type="submit" className="btn btn--primary">Kaydet</button>
          <button type="button" className="btn" onClick={() => setEdit(false)}>Vazgeç</button>
          {err && <div className="warn-text">{err}</div>}
        </form>
      )}
      {list.length > 0 && (
        <details className="ts__hist">
          <summary className="small">Yıl yıl hak ediş ({list.length})</summary>
          <ol className="lv__ent">
            {list.map((x) => <li key={x.year} className="small"><b>{x.year}. yıl</b> · {formatDate(x.date)} · {x.days} gün</li>)}
          </ol>
          <p className="muted small">4857 sayılı İş Kanunu md. 53: 1–5 yıl 14 gün, 5–15 yıl 20 gün, 15 yıl ve üzeri 26 gün; 18 yaş ve altı ile 50 yaş ve üstü en az 20 gün.</p>
        </details>
      )}
    </div>
  );
}

function Adjustments({ employee, list, canEdit, onSaved }) {
  const [days, setDays] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setErr('');
    try { await addAdjustment(employee.id, Number(String(days).replace(',', '.')), note.trim()); setDays(''); setNote(''); setOpen(false); onSaved(); } catch (x) { setErr(x.message); }
  };
  return (
    <Card title="Devir ve düzeltmeler" action={canEdit && !open && <button type="button" className="btn" onClick={() => setOpen(true)}>+ Düzeltme</button>}>
      <p className="muted small" style={{ marginTop: 0 }}>Önceki sistemden devreden izin (+), avans verilen izin (+) ya da hatalı kaydın telafisi (−) için kullanın.</p>
      {open && (
        <form className="lv__adjform" onSubmit={save}>
          <input className="input" inputMode="decimal" placeholder="Gün (ör. 3 veya -1,5)" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Gün" />
          <input className="input" placeholder="Açıklama (ör. 2025'ten devreden)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Açıklama" />
          <button type="submit" className="btn btn--primary">Ekle</button>
          <button type="button" className="btn" onClick={() => setOpen(false)}>Vazgeç</button>
          {err && <div className="warn-text">{err}</div>}
        </form>
      )}
      {!list.length ? <div className="muted small">Düzeltme yok.</div> : list.map((a) => (
        <div key={a.id} className="kv"><b className={a.days < 0 ? 'late' : ''}>{a.days > 0 ? '+' : ''}{fmtDays(a.days)}</b><span>{a.note} <span className="muted small">· {a.created_by_name ?? 'İK'}, {new Date(a.created_at * 1000).toLocaleDateString('tr-TR')}</span></span></div>
      ))}
    </Card>
  );
}
