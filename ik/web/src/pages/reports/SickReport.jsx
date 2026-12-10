// Raporlar → Hastalık raporları: ay seçilir; çalışanların yüklediği raporlar, onay durumu ve
// onaylı raporların tek ZIP'te (liste.csv ile) indirilmesi. Sağlık verisi: yalnızca İK / yönetici.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Tag } from '../../components/ui';
import { ReportCell } from '../../components/Leave';
import { LIVE, useAuth } from '../../data/api';
import { downloadCsv } from '../../data/csv';
import { isoDate } from '../../data/dates';
import { STATUS, downloadSickZip, fetchSickReport, fmtDays, rangeText } from '../../data/leaves';
import { formatDate, matches } from '../../data/store';

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const shiftMonth = (m, n) => { const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1); return isoDate(d).slice(0, 7); };
const monthName = (m) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const size = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default function SickReport() {
  const nav = useNavigate();
  const { me } = useAuth();
  const allowed = !LIVE || me?.role === 'admin' || me?.role === 'hr';
  const [month, setMonth] = useState(isoDate().slice(0, 7));
  const [f, setF] = useState({ status: '', q: '' });
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!allowed) return;
    let off = false;
    setData(null); setErr('');
    fetchSickReport(month).then((d) => !off && setData(d), (x) => !off && setErr(x.message));
    return () => { off = true; };
  }, [month, tick, allowed]);

  const rows = useMemo(() => (data?.rows ?? []).filter((r) => (!f.status || (f.status === 'missing' ? !r.report_id : r.status === f.status))
    && (!f.q || matches(f.q, [r.first_name, r.last_name, r.department_name, r.report_institution]))), [data, f]);
  const t = data?.totals;
  const zipCount = (data?.rows ?? []).filter((r) => r.status === 'approved' && r.report_id).length;

  if (!allowed) {
    return <section className="card ts"><h2 className="card__title">Hastalık raporları</h2><p className="muted">Sağlık verisi içerdiği için bu raporu yalnızca İK ve şirket yöneticisi görebilir. Ekibinizin raporlarını İzinler sayfasındaki taleplerden açabilirsiniz.</p></section>;
  }

  const zip = async () => { setBusy(true); setErr(''); try { await downloadSickZip(month); } catch (x) { setErr(x.message); } setBusy(false); };
  const excel = () => downloadCsv(`hastalik-raporlari-${month}.csv`,
    ['Ad', 'Soyad', 'Birim', 'Başlangıç', 'Bitiş', 'Gün', 'Kurum', 'Durum', 'Onaylayan', 'Belge'],
    rows.map((r) => [r.first_name, r.last_name, r.department_name, r.start_date, r.end_date, r.days, r.report_institution, STATUS[r.status]?.[0], r.decided_by_name, r.report_id ? 'Var' : 'Yok']));

  return (
    <section className="card ts">
      <div className="print-only ts__printhead">
        <b>{me?.company_name ?? 'Rita'}</b>
        <h1>Hastalık Raporları</h1>
        <div>{monthName(month)}</div>
      </div>
      <div className="daily__head no-print">
        <div>
          <h2 className="card__title">Hastalık raporları</h2>
          <div className="muted small">Çalışanların yüklediği raporlar ve onay durumu</div>
        </div>
        <div className="daily__nav">
          <button type="button" className="btn" onClick={excel} disabled={!rows.length}>Excel</button>
          <button type="button" className="btn btn--primary" onClick={zip} disabled={busy || !zipCount}
            title="Onaylı raporların belgeleri ve liste.csv tek ZIP dosyasında">
            {busy ? 'Hazırlanıyor…' : `Tümünü indir (ZIP${zipCount ? ` · ${zipCount}` : ''})`}
          </button>
        </div>
      </div>

      <div className="rep__filters no-print">
        <div className="dseg" role="group" aria-label="Ay">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Önceki ay">‹</button>
          <button type="button" className="on" aria-live="polite">{monthName(month)}</button>
          <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Sonraki ay" disabled={month >= isoDate().slice(0, 7)}>›</button>
        </div>
        <select className="input" aria-label="Durum" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
          <option value="">Tüm durumlar</option><option value="approved">Onaylı</option><option value="pending">Onay bekleyen</option>
          <option value="rejected">Reddedilen</option><option value="missing">Belgesi eksik</option>
        </select>
        <input type="search" className="input" placeholder="Çalışan ya da kurum ara" aria-label="Ara" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
      </div>

      {t && (
        <div className="rep__stats" role="group" aria-label="Özet">
          <div className="dstat ts__num"><b>{t.reports}</b><span>Rapor</span></div>
          <div className="dstat ts__num"><b>{t.approved}</b><span>Onaylı</span></div>
          <div className={'dstat ts__num' + (t.pending ? ' is-warn' : '')}><b>{t.pending}</b><span>Onay bekleyen</span></div>
          <div className={'dstat ts__num' + (t.missing_file ? ' is-warn' : '')}><b>{t.missing_file}</b><span>Belgesi eksik</span></div>
          <div className="dstat ts__num"><b>{fmtDays(t.days)}</b><span>Onaylı raporlu gün</span></div>
        </div>
      )}
      {err && <div className="warn-text" role="alert">{err}</div>}

      <div className="daily__scroll">
        <table className="table rep__table">
          <thead><tr><th>Çalışan</th><th>İstirahat</th><th className="num">Gün</th><th>Kurum</th><th>Durum</th><th>Belge</th></tr></thead>
          <tbody>
            {!data && !err && <tr><td colSpan={6} className="muted">Yükleniyor…</td></tr>}
            {data && !rows.length && <tr><td colSpan={6} className="muted">{monthName(month)} için rapor yok.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td data-l="Çalışan" className="row__name">
                  <button type="button" className="linkbtn" onClick={() => nav(`/calisanlar/${r.employee_id}?sekme=izin`)}>{r.first_name} {r.last_name}</button>
                  <div className="row__meta">{r.department_name || r.title || ''}</div>
                </td>
                <td data-l="İstirahat" className="nowrap">{rangeText(r.start_date, r.end_date)}</td>
                <td data-l="Gün" className="num tnum">{String(r.days).replace('.', ',')}</td>
                <td data-l="Kurum">{r.report_institution || <span className="muted">—</span>}</td>
                <td data-l="Durum">
                  <Tag tone={STATUS[r.status]?.[1]}>{STATUS[r.status]?.[0]}</Tag>
                  {r.decided_by_name && r.status !== 'pending' && <div className="row__meta">{r.decided_by_name}</div>}
                </td>
                <td data-l="Belge">
                  <ReportCell bare r={{ ...r, can_decide: r.status === 'pending' }} onChange={() => setTick((n) => n + 1)} onError={setErr} />
                  {r.report_id && r.report_size ? <div className="row__meta">{r.report_name} · {size(r.report_size)}</div> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small no-print rep__foot">
        Raporlar sağlık verisidir (KVKK md. 6): şifreli saklanır; her açılış ve toplu indirme denetim kaydına yazılır. ZIP yalnızca onaylı raporları
        ve tüm listeyi (liste.csv) içerir; indirme bağlantısı 5 dakika geçerlidir. Hastalık izni takvim günüyle sayılır. Bugün: {formatDate(isoDate())}.
      </p>
    </section>
  );
}
