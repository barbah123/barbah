// Raporlar → Çalışan listesi: sütunları seçilebilir künye raporu, filtreler, dağılım özeti, sıralama, Excel ve yazdırma.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Tag } from '../../components/ui';
import { useAuth } from '../../data/api';
import { downloadCsv } from '../../data/csv';
import { fmtDays } from '../../data/leaves';
import { ACCOUNT, DISABILITY, EDU_LEVEL, EDU_STATUS, GENDER, MARITAL, MILITARY, fetchEmployeeReportFull, fmtIban } from '../../data/profile';
import { roleLabels } from '../../data/mock';
import { WORK, WORK_MODE, formatDate, matches } from '../../data/store';

const yrs = (from, to) => (from ? Number(to.slice(0, 4)) - Number(from.slice(0, 4)) - (to.slice(5) < from.slice(5) ? 1 : 0) : null);
function tenure(from, to) {
  if (!from || from > to) return '';
  const m = (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)) - (to.slice(8) < from.slice(8) ? 1 : 0);
  return m < 1 ? 'Yeni' : [Math.floor(m / 12) && `${Math.floor(m / 12)} yıl`, m % 12 && `${m % 12} ay`].filter(Boolean).join(' ');
}
const status = (r) => (r.status === 'passive' ? 'Ayrıldı' : r.has_account ? 'Aktif' : 'Davet bekliyor');

// key, başlık, değer (ekran ve Excel), sıralama değeri, varsayılan görünür mü
const COLUMNS = [
  { k: 'name', l: 'Ad Soyad', v: (r) => `${r.first_name} ${r.last_name}`, on: true, fixed: true },
  { k: 'title', l: 'Unvan', v: (r) => r.title, on: true },
  { k: 'department', l: 'Birim', v: (r) => r.department_name, on: true },
  { k: 'manager', l: 'Yöneticisi', v: (r) => r.manager_name, on: true },
  { k: 'workplace', l: 'İşyeri', v: (r) => r.workplace_name },
  { k: 'email', l: 'E-posta', v: (r) => r.email },
  { k: 'phone', l: 'Telefon', v: (r) => r.phone },
  { k: 'hire', l: 'İşe giriş', v: (r) => (r.hire_date ? formatDate(r.hire_date) : ''), s: (r) => r.hire_date ?? '', on: true },
  { k: 'tenure', l: 'Kıdem', v: (r, t) => tenure(r.hire_date, r.termination_date ?? t), s: (r) => r.hire_date ? -Date.parse(r.hire_date) : 1e15, on: true },
  { k: 'birth', l: 'Doğum tarihi', v: (r) => (r.birth_date ? formatDate(r.birth_date) : ''), s: (r) => r.birth_date ?? '' },
  { k: 'age', l: 'Yaş', v: (r, t) => yrs(r.birth_date, t) ?? '', num: true },
  { k: 'type', l: 'Sözleşme türü', v: (r) => WORK[r.employment_type] ?? r.employment_type ?? '' },
  { k: 'contract_end', l: 'Sözleşme bitişi', v: (r) => (r.contract_end_date ? formatDate(r.contract_end_date) : ''), s: (r) => r.contract_end_date ?? '' },
  { k: 'mode', l: 'Çalışma şekli', v: (r) => WORK_MODE[r.work_mode] ?? r.work_mode ?? '', on: true },
  { k: 'status', l: 'Durum', v: status, on: true },
  { k: 'exit', l: 'Ayrılış tarihi', v: (r) => (r.termination_date ? formatDate(r.termination_date) : ''), s: (r) => r.termination_date ?? '' },
  { k: 'exit_reason', l: 'Ayrılış nedeni', v: (r) => r.termination_reason },
  { k: 'role', l: 'Uygulama rolü', v: (r) => roleLabels[r.role] ?? '' },
  { k: 'annual', l: 'Kalan yıllık izin', v: (r) => r.annual_remaining, fmt: fmtDays, num: true },
  // Kişisel bilgiler (özlük). g: 'p' = yalnızca İK, 'm' = müdür de görür (iletişim ve acil durum)
  { k: 'gender', l: 'Cinsiyet', v: (r) => GENDER[r.gender] ?? '', g: 'p' },
  { k: 'nationality', l: 'Uyruk', v: (r) => r.nationality, g: 'p' },
  { k: 'military', l: 'Askerlik durumu', v: (r) => MILITARY[r.military_status] ?? '', g: 'p' },
  { k: 'marital', l: 'Medeni hal', v: (r) => MARITAL[r.marital_status] ?? '', g: 'p' },
  { k: 'children', l: 'Çocuk sayısı', v: (r) => r.children_count ?? '', num: true, g: 'p' },
  { k: 'edu_status', l: 'Eğitim durumu', v: (r) => EDU_STATUS[r.edu_status] ?? '', g: 'p' },
  { k: 'edu_level', l: 'En yüksek eğitim', v: (r) => EDU_LEVEL[r.edu_level] ?? '', s: (r) => (r.edu_level ? Object.keys(EDU_LEVEL).indexOf(r.edu_level) : -1), g: 'p' },
  { k: 'edu_school', l: 'Son eğitim kurumu', v: (r) => r.edu_school, g: 'p' },
  { k: 'edu_department', l: 'Bölüm', v: (r) => r.edu_department, g: 'p' },
  { k: 'address', l: 'Adres', v: (r) => [r.address_line1, r.address_line2].filter(Boolean).join(' '), g: 'p' },
  { k: 'city', l: 'Şehir', v: (r) => r.city, g: 'p' },
  { k: 'country', l: 'Ülke', v: (r) => r.country, g: 'p' },
  { k: 'postal', l: 'Posta kodu', v: (r) => r.postal_code, g: 'p' },
  { k: 'home_phone', l: 'Ev telefonu', v: (r) => r.home_phone, g: 'p' },
  { k: 'personal_email', l: 'E-posta (kişisel)', v: (r) => r.personal_email, g: 'm' },
  { k: 'personal_phone', l: 'Telefon (kişisel)', v: (r) => r.personal_phone, g: 'm' },
  { k: 'emergency_name', l: 'Acil durum kişisi', v: (r) => r.emergency_name, g: 'm' },
  { k: 'emergency_phone', l: 'Acil durum telefonu', v: (r) => r.emergency_phone, g: 'm' },
  { k: 'emergency_relation', l: 'Yakınlık derecesi', v: (r) => r.emergency_relation, g: 'm' },
  { k: 'bank', l: 'Banka', v: (r) => r.bank_name, g: 'p' },
  { k: 'account_type', l: 'Hesap tipi', v: (r) => ACCOUNT[r.account_type] ?? '', g: 'p' },
  { k: 'completion', l: 'Özlük doluluk', v: (r) => r.completion ?? '', fmt: (n) => `%${n}`, num: true, g: 'p' },
  // Hassas: seçilince sunucudan ayrıca istenir, denetim kaydına yazılır, seçim hatırlanmaz
  { k: 'national_id', l: 'Kimlik numarası', v: (r) => r.national_id, g: 's' },
  { k: 'disability', l: 'Engel derecesi', v: (r) => DISABILITY[r.disability] ?? '', g: 's' },
  { k: 'account_no', l: 'Hesap numarası', v: (r) => r.account_no, g: 's' },
  { k: 'iban', l: 'IBAN', v: (r) => (r.iban ? fmtIban(r.iban) : ''), g: 's' },
];
const SENSITIVE = COLUMNS.filter((c) => c.g === 's').map((c) => c.k);
const COL_GROUPS = [[undefined, 'Künye'], ['p', 'Kişisel bilgiler'], ['m', 'İletişim ve acil durum'], ['s', 'Hassas (yalnızca İK)']];
const GROUPS = [['department', 'Birim'], ['manager', 'Yönetici'], ['mode', 'Çalışma şekli'], ['type', 'Sözleşme türü'], ['workplace', 'İşyeri'], ['status', 'Durum'],
  ['gender', 'Cinsiyet', 'p'], ['marital', 'Medeni hal', 'p'], ['edu_level', 'Eğitim seviyesi', 'p'], ['city', 'Şehir', 'p']];
const KEY = 'rita.report.employees.cols';

export default function EmployeeReport() {
  const nav = useNavigate();
  const { me } = useAuth();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [cols, setCols] = useState(() => {
    try { const v = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(v)) return v.filter((k) => !SENSITIVE.includes(k)); } catch { /* yok */ }
    return COLUMNS.filter((c) => c.on).map((c) => c.k);
  });
  const [f, setF] = useState({ q: '', status: 'active', department: '', mode: '', type: '', from: '', to: '' });
  const [sort, setSort] = useState({ k: 'name', dir: 1 });
  const [group, setGroup] = useState('department');

  const sensitive = cols.some((k) => SENSITIVE.includes(k));
  useEffect(() => { setErr(''); fetchEmployeeReportFull(sensitive).then(setData, (x) => setErr(x.message)); }, [sensitive]);
  // Hassas sütun seçimi tarayıcıda saklanmaz: rapor her açılışta maskesiz veri istemeden başlar
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(cols.filter((k) => !SENSITIVE.includes(k)))); }, [cols]);
  const full = data?.personal_access === 'full';
  const allowed = (c) => !c.g || c.g === 'm' || full;

  const today = data?.today ?? new Date().toISOString().slice(0, 10);
  const all = data?.rows ?? [];
  const opts = (k) => [...new Set(all.map((r) => COLUMNS.find((c) => c.k === k).v(r, today)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const rows = useMemo(() => {
    const out = all.filter((r) => (f.status === 'all' || (f.status === 'active' ? r.status !== 'passive' : r.status === 'passive'))
      && (!f.department || r.department_name === f.department)
      && (!f.mode || (WORK_MODE[r.work_mode] ?? r.work_mode) === f.mode)
      && (!f.type || (WORK[r.employment_type] ?? r.employment_type) === f.type)
      && (!f.from || (r.hire_date && r.hire_date >= f.from)) && (!f.to || (r.hire_date && r.hire_date <= f.to))
      && (!f.q || matches(f.q, [r.first_name, r.last_name, r.email, r.title, r.department_name, r.manager_name])));
    const c = COLUMNS.find((x) => x.k === sort.k);
    const key = (r) => (c.s ? c.s(r) : c.v(r, today) ?? '');
    return out.sort((a, b) => {
      const x = key(a), y = key(b);
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'tr')) * sort.dir;
    });
  }, [all, f, sort, today]);
  const shown = COLUMNS.filter((c) => cols.includes(c.k) && (!data || allowed(c)));
  const dist = useMemo(() => {
    const c = COLUMNS.find((x) => x.k === group);
    const m = new Map();
    for (const r of rows) { const v = c.v(r, today) || 'Belirtilmemiş'; m.set(v, (m.get(v) ?? 0) + 1); }
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [rows, group, today]);

  const toggle = (k) => {
    if (SENSITIVE.includes(k) && !cols.includes(k) && !sensitive
      && !window.confirm('Kimlik numarası, engel derecesi, hesap numarası ve IBAN gibi hassas bilgiler açık olarak rapora eklenecek. Bu işlem denetim kaydına yazılır. Devam edilsin mi?')) return;
    setCols((x) => (x.includes(k) ? x.filter((y) => y !== k) : COLUMNS.map((c) => c.k).filter((y) => x.includes(y) || y === k)));
  };
  const excel = () => downloadCsv(`calisan-raporu-${today}.csv`, shown.map((c) => c.l), rows.map((r) => shown.map((c) => c.v(r, today))));
  const sortBy = (k) => setSort((s) => ({ k, dir: s.k === k ? -s.dir : 1 }));

  return (
    <section className="card ts">
      <div className="print-only ts__printhead">
        <b>{me?.company_name ?? 'Rita'}</b>
        <h1>Çalışan Raporu</h1>
        <div>{rows.length} çalışan · {new Date().toLocaleDateString('tr-TR')}</div>
      </div>
      <div className="daily__head no-print">
        <div>
          <h2 className="card__title">Çalışan listesi</h2>
          <div className="muted small">{data ? `${rows.length} / ${all.length} çalışan` : ' '}</div>
        </div>
        <div className="daily__nav">
          <details className="colpick">
            <summary className="btn">Sütunlar ({shown.length})</summary>
            <div className="colpick__menu">
              {COL_GROUPS.map(([g, title]) => {
                const list = COLUMNS.filter((c) => c.g === g && (!data || allowed(c)));
                if (!list.length) return null;
                return [
                  <div key={`h-${title}`} className="colpick__group">{title}</div>,
                  ...list.map((c) => (
                    <label key={c.k} className="check small"><input type="checkbox" disabled={c.fixed} checked={cols.includes(c.k)} onChange={() => toggle(c.k)} /> {c.l}</label>
                  )),
                ];
              })}
              <button type="button" className="linkbtn small" onClick={() => setCols(COLUMNS.filter((c) => c.on).map((c) => c.k))}>Varsayılana dön</button>
            </div>
          </details>
          <button type="button" className="btn" onClick={() => window.print()} disabled={!data}>Yazdır / PDF</button>
          <button type="button" className="btn btn--primary" onClick={excel} disabled={!rows.length}>Excel</button>
        </div>
      </div>

      <div className="rep__filters no-print">
        <select className="input" aria-label="Durum" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
          <option value="active">Çalışanlar</option><option value="passive">Ayrılanlar</option><option value="all">Tümü</option>
        </select>
        <select className="input" aria-label="Birim" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })}>
          <option value="">Tüm birimler</option>{opts('department').map((x) => <option key={x}>{x}</option>)}
        </select>
        <select className="input" aria-label="Çalışma şekli" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>
          <option value="">Tüm çalışma şekilleri</option>{opts('mode').map((x) => <option key={x}>{x}</option>)}
        </select>
        <select className="input" aria-label="Sözleşme türü" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
          <option value="">Tüm sözleşmeler</option>{opts('type').map((x) => <option key={x}>{x}</option>)}
        </select>
        <label className="small rep__range">İşe giriş <input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="İşe giriş başlangıç" /> – <input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="İşe giriş bitiş" /></label>
        <input type="search" className="input" placeholder="Ara" aria-label="Ara" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
      </div>

      {data && (
        <div className="rep__dist no-print">
          <span className="muted small">Dağılım:</span>
          <select className="input" aria-label="Dağılım" value={group} onChange={(e) => setGroup(e.target.value)}>
            {GROUPS.filter(([, , g]) => !g || full).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          {dist.map(([k, n]) => <span key={k} className="rep__chip">{k} <b>{n}</b></span>)}
        </div>
      )}

      {err && <div className="warn-text" role="alert">{err}</div>}
      {sensitive && data && <div className="rep__sensitive no-print" role="status">Raporda hassas kişisel bilgiler açık görünüyor. Excel'i paylaşırken dikkatli olun; bu görüntüleme denetim kaydına yazıldı.</div>}
      <div className="daily__scroll">
        <table className="table rep__table">
          <thead>
            <tr>
              {shown.map((c) => (
                <th key={c.k} className={c.num ? 'num' : ''} aria-sort={sort.k === c.k ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>
                  <button type="button" className="th-sort" onClick={() => sortBy(c.k)}>{c.l}{sort.k === c.k ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!data && !err && <tr><td colSpan={shown.length} className="muted">Yükleniyor…</td></tr>}
            {data && !rows.length && <tr><td colSpan={shown.length} className="muted">Bu filtreye uyan çalışan yok.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} tabIndex={0} onClick={() => nav(`/calisanlar/${r.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/calisanlar/${r.id}`)}>
                {shown.map((c) => {
                  const v = c.v(r, today);
                  return (
                    <td key={c.k} data-l={c.l} className={(c.num ? 'num tnum ' : '') + (c.k === 'name' ? 'row__name' : '')}>
                      {c.k === 'status' ? <Tag tone={v === 'Aktif' ? 'ok' : v === 'Ayrıldı' ? 'muted' : 'warn'}>{v}</Tag>
                        : c.fmt && v !== '' && v !== null ? <span className={v < 0 ? 'late' : ''}>{c.fmt(v)}</span> : v || <span className="muted">—</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small no-print rep__foot">Sütun seçiminiz bu tarayıcıda hatırlanır (hassas sütunlar hariç). Başlıklara tıklayarak sıralayabilirsiniz; Excel'e görünen sütunlar ve satırlar aktarılır.</p>
    </section>
  );
}
