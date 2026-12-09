// Raporlar → İzin kullanımı: seçilen tarih aralığında çalışan × izin türü gün toplamları (özet) ya da tek tek izinler (detay).
// Aralığa taşan izinlerde yalnızca aralık içindeki günler sayılır.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Face, Tag } from '../../components/ui';
import { useAuth } from '../../data/api';
import { downloadCsv } from '../../data/csv';
import { isoDate } from '../../data/dates';
import { STATUS, fetchLeaveReport, fmtDays, rangeText } from '../../data/leaves';
import { formatDate, matches } from '../../data/store';

const firstOfMonth = (d, n = 0) => { const x = new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1 + n, 1); return isoDate(x); };
const lastOfMonth = (d, n = 0) => { const x = new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) + n, 0); return isoDate(x); };
const PRESETS = [
  ['bu-ay', 'Bu ay', (t) => [firstOfMonth(t), lastOfMonth(t)]],
  ['gecen-ay', 'Geçen ay', (t) => [firstOfMonth(t, -1), lastOfMonth(t, -1)]],
  ['3-ay', 'Son 3 ay', (t) => [firstOfMonth(t, -2), lastOfMonth(t)]],
  ['bu-yil', 'Bu yıl', (t) => [`${t.slice(0, 4)}-01-01`, `${t.slice(0, 4)}-12-31`]],
  ['gecen-yil', 'Geçen yıl', (t) => [`${Number(t.slice(0, 4)) - 1}-01-01`, `${Number(t.slice(0, 4)) - 1}-12-31`]],
];
const n1 = (n) => Math.round(n * 10) / 10;

export default function LeaveUsageReport() {
  const nav = useNavigate();
  const { me } = useAuth();
  const today = isoDate();
  const [preset, setPreset] = useState('bu-yil');
  const [range, setRange] = useState(PRESETS[3][2](today));
  const [view, setView] = useState('ozet');
  const [f, setF] = useState({ type: '', status: 'approved', q: '' });
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!range[0] || !range[1] || range[1] < range[0]) return;
    let off = false;
    setData(null); setErr('');
    fetchLeaveReport(range[0], range[1]).then((d) => !off && setData(d), (x) => !off && setErr(x.message));
    return () => { off = true; };
  }, [range]);

  const rows = useMemo(() => (data?.rows ?? []).filter((r) => (!f.type || r.type_id === f.type) && (!f.status || r.status === f.status)
    && (!f.q || matches(f.q, [r.first_name, r.last_name, r.department_name, r.type_name]))), [data, f]);
  const usedTypes = useMemo(() => (data?.types ?? []).filter((t) => rows.some((r) => r.type_id === t.id)), [data, rows]);
  const people = useMemo(() => {
    const m = new Map();
    for (const r of rows) {
      const p = m.get(r.employee_id) ?? m.set(r.employee_id, { id: r.employee_id, name: `${r.first_name} ${r.last_name}`, dept: r.department_name, title: r.title, by: {}, total: 0, paid: 0, unpaid: 0, count: 0 }).get(r.employee_id);
      p.by[r.type_id] = (p.by[r.type_id] ?? 0) + r.days_in_range;
      p.total += r.days_in_range; p[r.paid ? 'paid' : 'unpaid'] += r.days_in_range; p.count++;
    }
    return [...m.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'tr'));
  }, [rows]);
  const typeTotal = (id) => people.reduce((a, p) => a + (p.by[id] ?? 0), 0);
  const grand = people.reduce((a, p) => a + p.total, 0);

  const pick = (k) => { setPreset(k); setRange(PRESETS.find((p) => p[0] === k)[2](today)); };
  const label = `${formatDate(range[0])} – ${formatDate(range[1])}`;
  const excel = () => {
    if (view === 'ozet') {
      downloadCsv(`izin-ozet-${range[0]}_${range[1]}.csv`, ['Çalışan', 'Birim', ...usedTypes.map((t) => `${t.name} (gün)`), 'Ücretli (gün)', 'Ücretsiz (gün)', 'Toplam (gün)'],
        people.map((p) => [p.name, p.dept, ...usedTypes.map((t) => p.by[t.id] ?? 0), p.paid, p.unpaid, p.total]));
    } else {
      downloadCsv(`izin-detay-${range[0]}_${range[1]}.csv`, ['Çalışan', 'Birim', 'İzin türü', 'Ücretli', 'Başlangıç', 'Bitiş', 'Yarım gün', 'Toplam gün', 'Aralıktaki gün', 'Durum', 'Onaylayan', 'Açıklama'],
        rows.map((r) => [`${r.first_name} ${r.last_name}`, r.department_name, r.type_name, r.paid ? 'Evet' : 'Hayır', r.start_date, r.end_date, r.half_day ? 'Evet' : '', r.days, r.days_in_range, STATUS[r.status][0], r.decided_by_name, r.note]));
    }
  };

  return (
    <section className="card ts">
      <div className="print-only ts__printhead">
        <b>{me?.company_name ?? 'Rita'}</b>
        <h1>İzin Kullanım Raporu</h1>
        <div>{label}{f.status === 'pending' ? ' · onay bekleyenler' : f.status === '' ? ' · onaylı ve bekleyen' : ''}</div>
      </div>
      <div className="daily__head no-print">
        <div>
          <h2 className="card__title">İzin kullanımı</h2>
          <div className="muted small">{label}</div>
        </div>
        <div className="daily__nav">
          <button type="button" className="btn" onClick={() => window.print()} disabled={!data}>Yazdır / PDF</button>
          <button type="button" className="btn btn--primary" onClick={excel} disabled={!rows.length}>Excel</button>
        </div>
      </div>

      <div className="rep__filters no-print">
        <div className="dseg" role="tablist" aria-label="Dönem">
          {PRESETS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={preset === k} className={preset === k ? 'on' : ''} onClick={() => pick(k)}>{l}</button>)}
        </div>
        <label className="small rep__range">
          <input type="date" className="input" aria-label="Başlangıç" value={range[0]} onChange={(e) => { setPreset(''); setRange([e.target.value, range[1]]); }} /> –
          <input type="date" className="input" aria-label="Bitiş" value={range[1]} min={range[0]} onChange={(e) => { setPreset(''); setRange([range[0], e.target.value]); }} />
        </label>
      </div>
      <div className="rep__filters no-print">
        <div className="dseg" role="tablist" aria-label="Görünüm">
          <button type="button" role="tab" aria-selected={view === 'ozet'} className={view === 'ozet' ? 'on' : ''} onClick={() => setView('ozet')}>Çalışan özeti</button>
          <button type="button" role="tab" aria-selected={view === 'detay'} className={view === 'detay' ? 'on' : ''} onClick={() => setView('detay')}>İzin listesi</button>
        </div>
        <select className="input" aria-label="Tür" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
          <option value="">Tüm izin türleri</option>{(data?.types ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select className="input" aria-label="Durum" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
          <option value="approved">Onaylı izinler</option><option value="pending">Onay bekleyenler</option><option value="">Onaylı + bekleyen</option>
        </select>
        <input type="search" className="input" placeholder="Çalışan ara" aria-label="Çalışan ara" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
      </div>

      {data && (
        <div className="rep__stats" role="group" aria-label="Özet">
          <div className="dstat ts__num"><b>{fmtDays(n1(grand))}</b><span>Toplam izin</span></div>
          <div className="dstat ts__num"><b>{people.length}</b><span>İzin kullanan çalışan</span></div>
          <div className="dstat ts__num"><b>{rows.length}</b><span>İzin kaydı</span></div>
          <div className="dstat ts__num"><b>{fmtDays(n1(people.reduce((a, p) => a + p.unpaid, 0)))}</b><span>Ücretsiz / raporlu</span></div>
        </div>
      )}
      {err && <div className="warn-text" role="alert">{err}</div>}
      {range[1] < range[0] && <div className="warn-text">Bitiş tarihi başlangıçtan önce olamaz.</div>}

      <div className="daily__scroll">
        {view === 'ozet' ? (
          <table className="table rep__table">
            <thead>
              <tr><th>Çalışan</th>{usedTypes.map((t) => <th key={t.id} className="num">{t.name}</th>)}<th className="num">Toplam</th></tr>
            </thead>
            <tbody>
              {!data && !err && <tr><td colSpan={2} className="muted">Yükleniyor…</td></tr>}
              {data && !people.length && <tr><td colSpan={2} className="muted">Bu dönemde izin kaydı yok.</td></tr>}
              {people.map((p) => (
                <tr key={p.id} tabIndex={0} onClick={() => nav(`/calisanlar/${p.id}?sekme=izin`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/calisanlar/${p.id}?sekme=izin`)}>
                  <td data-l="Çalışan"><div className="person"><Face name={p.name} size={30} /><div><div className="row__name">{p.name}</div><div className="row__meta">{p.dept || p.title || ''}</div></div></div></td>
                  {usedTypes.map((t) => <td key={t.id} data-l={t.name} className="num tnum">{p.by[t.id] ? n1(p.by[t.id]).toLocaleString('tr-TR') : '—'}</td>)}
                  <td data-l="Toplam" className="num tnum"><b>{n1(p.total).toLocaleString('tr-TR')}</b></td>
                </tr>
              ))}
            </tbody>
            {people.length > 0 && (
              <tfoot><tr><td><b>Toplam · {people.length} çalışan</b></td>{usedTypes.map((t) => <td key={t.id} className="num tnum">{n1(typeTotal(t.id)).toLocaleString('tr-TR')}</td>)}<td className="num tnum"><b>{n1(grand).toLocaleString('tr-TR')}</b></td></tr></tfoot>
            )}
          </table>
        ) : (
          <table className="table rep__table">
            <thead><tr><th>Çalışan</th><th>Tür</th><th>Tarih</th><th className="num">Gün</th><th className="num">Dönemdeki</th><th>Durum</th><th>Açıklama</th></tr></thead>
            <tbody>
              {data && !rows.length && <tr><td colSpan={7} className="muted">Bu dönemde izin kaydı yok.</td></tr>}
              {rows.map((r) => (
                <tr key={r.id} tabIndex={0} onClick={() => nav(`/calisanlar/${r.employee_id}?sekme=izin`)}>
                  <td data-l="Çalışan" className="row__name">{r.first_name} {r.last_name}<div className="row__meta">{r.department_name}</div></td>
                  <td data-l="Tür">{r.type_name}{!r.paid && <div className="row__meta">ücretsiz</div>}</td>
                  <td data-l="Tarih" className="nowrap">{rangeText(r.start_date, r.end_date)}{r.half_day ? ' (yarım)' : ''}</td>
                  <td data-l="Gün" className="num tnum">{n1(r.days).toLocaleString('tr-TR')}</td>
                  <td data-l="Dönemdeki" className="num tnum">{n1(r.days_in_range).toLocaleString('tr-TR')}</td>
                  <td data-l="Durum"><Tag tone={STATUS[r.status][1]}>{STATUS[r.status][0]}</Tag></td>
                  <td data-l="Açıklama" className="lv__note">{r.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="muted small no-print rep__foot">
        Yıllık izin ve mazeret iş günüyle (hafta sonu ve resmi tatil hariç), rapor ve ücretsiz izin takvim günüyle sayılır.
        Dönemin dışına taşan izinlerde yalnızca dönem içindeki günler “Dönemdeki” sütununa ve özete yansır. Bugün: {formatDate(today)}.
      </p>
    </section>
  );
}
