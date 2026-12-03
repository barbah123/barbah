// Raporlar → İzin bakiyeleri: her çalışanın yasal yıllık izin hakkı, devir/düzeltme, kullanılan, bekleyen, kalan
// ve bir sonraki hak ediş. Biriken (kullanılmayan) ve eksiye düşen (avans) bakiyeler öne çıkarılır.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Face } from '../../components/ui';
import { useAuth } from '../../data/api';
import { downloadCsv } from '../../data/csv';
import { fetchBalanceReport, fmtDays } from '../../data/leaves';
import { formatDate, matches } from '../../data/store';

const n = (v) => (Math.round(v * 10) / 10).toLocaleString('tr-TR');
const FILTERS = [
  ['', 'Tümü', () => true],
  ['biriken', '20 gün ve üzeri biriken', (r) => r.remaining >= 20],
  ['avans', 'Eksiye düşen (avans)', (r) => r.remaining < 0],
  ['yakin', '60 gün içinde hak edecek', (r, t) => r.next && r.next.date <= addDays(t, 60)],
  ['eksik', 'İşe giriş tarihi eksik', (r) => !r.hire_date],
];
function addDays(iso, d) { const x = new Date(`${iso}T12:00:00`); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); }

export default function LeaveBalanceReport() {
  const nav = useNavigate();
  const { me } = useAuth();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState({ k: 'remaining', dir: -1 });

  useEffect(() => { fetchBalanceReport().then(setData, (x) => setErr(x.message)); }, []);
  const today = data?.today ?? new Date().toISOString().slice(0, 10);
  const all = data?.rows ?? [];
  const test = (k) => FILTERS.find((x) => x[0] === k)[2];
  const rows = useMemo(() => all.filter((r) => test(filter)(r, today) && (!q || matches(q, [r.first_name, r.last_name, r.department_name, r.title])))
    .sort((a, b) => {
      const v = (r) => (sort.k === 'name' ? `${r.first_name} ${r.last_name}` : sort.k === 'next' ? r.next?.date ?? '9999' : sort.k === 'hire' ? r.hire_date ?? '9999' : r[sort.k]);
      const x = v(a), y = v(b);
      return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'tr')) * sort.dir;
    }), [all, filter, q, sort, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  const th = (k, l, num = true) => (
    <th className={num ? 'num' : ''} aria-sort={sort.k === k ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>
      <button type="button" className="th-sort" onClick={() => setSort((s) => ({ k, dir: s.k === k ? -s.dir : num ? -1 : 1 }))}>{l}{sort.k === k ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}</button>
    </th>
  );
  const excel = () => downloadCsv(`izin-bakiyeleri-${today}.csv`,
    ['Çalışan', 'Birim', 'İşe giriş', 'Hizmet yılı', 'Doğum tarihi', 'Yasal hak (gün)', 'Devir/düzeltme (gün)', 'Kullanılan (gün)', 'Onay bekleyen (gün)', 'Kalan (gün)', 'Kullanılabilir (gün)', 'Sonraki hak ediş', 'Sonraki hak (gün)'],
    rows.map((r) => [`${r.first_name} ${r.last_name}`, r.department_name, r.hire_date, r.service_years, r.birth_date, r.earned, r.adjustments, r.used, r.pending, r.remaining, r.available, r.next?.date, r.next?.days]));

  return (
    <section className="card ts">
      <div className="print-only ts__printhead">
        <b>{me?.company_name ?? 'Rita'}</b>
        <h1>Yıllık İzin Bakiye Raporu</h1>
        <div>{formatDate(today)} itibarıyla · {rows.length} çalışan</div>
      </div>
      <div className="daily__head no-print">
        <div>
          <h2 className="card__title">İzin bakiyeleri</h2>
          <div className="muted small">{formatDate(today)} itibarıyla yıllık izin</div>
        </div>
        <div className="daily__nav">
          <button type="button" className="btn" onClick={() => window.print()} disabled={!data}>Yazdır / PDF</button>
          <button type="button" className="btn btn--primary" onClick={excel} disabled={!rows.length}>Excel</button>
        </div>
      </div>

      {data && (
        <div className="rep__stats lv__bstats no-print" role="group" aria-label="Filtre">
          {FILTERS.map(([k, l]) => {
            const c = all.filter((r) => test(k)(r, today)).length;
            return (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
                className={`dstat ${filter === k ? 'on' : ''} ${k === 'avans' && c ? 'dstat--danger' : (k === 'biriken' || k === 'eksik') && c ? 'dstat--warn' : ''}`}>
                <b>{c}</b><span>{k === '' ? 'Çalışan' : l}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="daily__tools no-print">
        <span className="muted small">{filter ? `${FILTERS.find((x) => x[0] === filter)[1]} · ${rows.length} çalışan` : 'Kartlara tıklayarak süzebilirsiniz'}</span>
        <input type="search" className="input daily__search" placeholder="Çalışan ara" aria-label="Çalışan ara" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {err && <div className="warn-text" role="alert">{err}</div>}

      <div className="daily__scroll">
        <table className="table rep__table">
          <thead>
            <tr>
              {th('name', 'Çalışan', false)}{th('hire', 'İşe giriş', false)}{th('earned', 'Yasal hak')}{th('adjustments', 'Devir / düz.')}
              {th('used', 'Kullanılan')}{th('pending', 'Bekleyen')}{th('remaining', 'Kalan')}{th('next', 'Sonraki hak ediş', false)}
            </tr>
          </thead>
          <tbody>
            {!data && !err && <tr><td colSpan={8} className="muted">Yükleniyor…</td></tr>}
            {data && !rows.length && <tr><td colSpan={8} className="muted">Bu filtreye uyan çalışan yok.</td></tr>}
            {rows.map((r) => {
              const name = `${r.first_name} ${r.last_name}`;
              const open = () => nav(`/calisanlar/${r.id}?sekme=izin`);
              return (
                <tr key={r.id} tabIndex={0} onClick={open} onKeyDown={(e) => e.key === 'Enter' && open()}>
                  <td data-l="Çalışan"><div className="person"><Face name={name} size={30} /><div><div className="row__name">{name}</div><div className="row__meta">{r.department_name || r.title || ''}</div></div></div></td>
                  <td data-l="İşe giriş" className="nowrap">{r.hire_date ? <>{formatDate(r.hire_date)}<div className="row__meta">{r.service_years} yıl</div></> : <span className="late">girilmemiş</span>}</td>
                  <td data-l="Yasal hak" className="num tnum">{n(r.earned)}</td>
                  <td data-l="Devir / düz." className="num tnum">{r.adjustments ? (r.adjustments > 0 ? '+' : '') + n(r.adjustments) : '—'}</td>
                  <td data-l="Kullanılan" className="num tnum">{n(r.used)}</td>
                  <td data-l="Bekleyen" className="num tnum">{r.pending ? n(r.pending) : '—'}</td>
                  <td data-l="Kalan" className={'num tnum ' + (r.remaining < 0 ? 'late' : '')}><b>{n(r.remaining)}</b></td>
                  <td data-l="Sonraki" className="nowrap">{r.next ? <>{formatDate(r.next.date)}<div className="row__meta">+{r.next.days} gün</div></> : '—'}</td>
                </tr>
              );
            })}
          </tbody>
          {rows.length > 0 && (
            <tfoot><tr>
              <td colSpan={2}><b>Toplam · {rows.length} çalışan</b></td>
              <td className="num tnum">{n(sum('earned'))}</td><td className="num tnum">{n(sum('adjustments'))}</td><td className="num tnum">{n(sum('used'))}</td>
              <td className="num tnum">{n(sum('pending'))}</td><td className="num tnum"><b>{fmtDays(sum('remaining'))}</b></td><td />
            </tr></tfoot>
          )}
        </table>
      </div>
      <p className="muted small rep__foot">
        Yasal hak, 4857 sayılı İş Kanunu md. 53'e göre işe giriş ve doğum tarihinden hesaplanır: 1–5 yıl 14 gün, 5–15 yıl 20 gün, 15 yıl ve üzeri 26 gün;
        18 yaş ve altı ile 50 yaş ve üstü en az 20 gün. Önceki sistemden devreden izinler çalışan kartındaki “Devir ve düzeltmeler”den eklenir.
      </p>
    </section>
  );
}
