// Raporlar → Aylık Giriş-Çıkış: çalışan başına toplamlar ve ay sonu onay durumu; Excel ve yazdırma.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Face, Tag } from '../components/ui';
import { LIVE, useAuth } from '../data/api';
import { reportLink } from '../data/attendance';
import { STATUS, defaultMonth, fetchMonthReport, monthName, shiftMonth, thisMonth } from '../data/timesheet';
import { matches } from '../data/store';

const dur = (s) => (s > 0 ? `${Math.floor(s / 3600)} sa ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} dk` : '—');
const day = (ts) => new Date(ts * 1000).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// "İtiraz yanıtlandı" ve "yeniden onay gerekli" de çalışanı bekleyen işlerdir
const FILTERS = [
  ['', 'Tümü', () => true],
  ['bekleyen', 'Onay bekleyen', (s) => s === 'pending' || s === 'changed' || s === 'answered'],
  ['onayli', 'Onaylayan', (s) => s === 'approved'],
  ['itiraz', 'İtiraz eden', (s) => s === 'disputed'],
];

export default function Reports() {
  const nav = useNavigate();
  const { me } = useAuth();
  const [month, setMonth] = useState(defaultMonth);
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    let off = false;
    setData(null); setErr('');
    fetchMonthReport(month).then((d) => !off && setData(d), (x) => !off && setErr(x.message));
    return () => { off = true; };
  }, [month]);

  const test = (k) => FILTERS.find((f) => f[0] === k)[2];
  const all = data?.rows ?? [];
  const rows = useMemo(() => all
    .filter((r) => test(filter)(r.signoff?.status))
    .filter((r) => !q || matches(q, [r.first_name, r.last_name, r.title, r.department_name])),
  [all, filter, q]);
  const count = (k) => all.filter((r) => test(k)(r.signoff?.status)).length;
  const sum = (f) => rows.reduce((a, r) => a + r[f], 0);

  const excel = async () => {
    if (!LIVE) return setErr('Önizlemede Excel indirilemez; canlı panelde gün gün puantaj ve onay sütunları iner.');
    try { window.open(await reportLink(month), '_blank', 'noopener'); } catch (x) { setErr(x.message); }
  };

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1 className="page-title">Raporlar</h1>
          <div className="subtitle">Aylık giriş-çıkış özeti ve çalışanların ay sonu onayları</div>
        </div>
      </div>

      <section className="card ts" aria-labelledby="rep-t">
        <div className="print-only ts__printhead">
          <b>{me?.company_name ?? 'Rita'}</b>
          <h1>Aylık Giriş-Çıkış Raporu · {monthName(month)}</h1>
          <div>{rows.length} çalışan{filter ? ` · ${FILTERS.find((f) => f[0] === filter)[1]}` : ''}</div>
        </div>

        <div className="daily__head no-print">
          <div>
            <h2 id="rep-t" className="card__title">Aylık Giriş-Çıkış · {monthName(month)}</h2>
            <div className="muted small">
              {data && (data.due ? 'Ay kapandı: çalışanlar kayıtlarını inceleyip onaylıyor.' : 'Ay sürüyor: toplamlar bugüne kadardır, onaylar ayın son günü açılır.')}
            </div>
          </div>
          <div className="daily__nav">
            <button type="button" className="btn" aria-label="Önceki ay" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
            <input type="month" className="input" aria-label="Ay" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} />
            <button type="button" className="btn" aria-label="Sonraki ay" disabled={month >= thisMonth()} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
            <button type="button" className="btn" onClick={() => window.print()} disabled={!data}>Yazdır / PDF</button>
            <button type="button" className="btn btn--primary" onClick={excel}>Excel puantaj</button>
          </div>
        </div>

        {data && (
          <div className="rep__stats no-print" role="group" aria-label="Onay durumu">
            {FILTERS.map(([k, l]) => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
                className={`dstat ${filter === k ? 'on' : ''} ${k === 'itiraz' && count(k) ? 'dstat--danger' : k === 'bekleyen' && count(k) && data.due ? 'dstat--warn' : k === 'onayli' ? 'dstat--ok' : ''}`}>
                <b>{k === '' ? all.length : count(k)}</b><span>{k === '' ? 'Çalışan' : l}</span>
              </button>
            ))}
          </div>
        )}

        <div className="daily__tools no-print">
          <span className="muted small">{filter ? `${FILTERS.find((f) => f[0] === filter)[1]} · ${rows.length} çalışan` : 'Durum kartlarına tıklayarak süzebilirsiniz'}</span>
          <input type="search" className="input daily__search" placeholder="Çalışan ara" aria-label="Çalışan ara" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>

        {err && <div className="warn-text" role="alert">{err}</div>}

        <div className="daily__scroll">
          <table className="table rep__table">
            <thead>
              <tr>
                <th>Çalışan</th><th className="num">Gelinen gün</th><th className="num">Gelinmeyen</th><th className="num">Çalışma</th>
                <th className="num">Geç kalma</th><th className="num">Çıkış eksik</th><th>Çalışan onayı</th>
              </tr>
            </thead>
            <tbody>
              {!data && !err && <tr><td colSpan={7} className="muted">Yükleniyor…</td></tr>}
              {data && !rows.length && <tr><td colSpan={7} className="muted">Bu filtreye uyan çalışan yok.</td></tr>}
              {rows.map((r) => {
                const name = `${r.first_name} ${r.last_name}`;
                const [label, tone] = STATUS[r.signoff?.status] ?? ['—', 'muted'];
                const open = () => nav(`/calisanlar/${r.id}?sekme=giris-cikis&ay=${month}`);
                return (
                  <tr key={r.id} tabIndex={0} onClick={open} onKeyDown={(e) => e.key === 'Enter' && open()}>
                    <td data-l="Çalışan">
                      <div className="person">
                        <Face name={name} size={34} />
                        <div><div className="row__name">{name}</div><div className="row__meta">{r.title || r.department_name || ''}</div></div>
                      </div>
                    </td>
                    <td data-l="Gelinen gün" className="num tnum">{r.days_present}/{r.workdays}</td>
                    <td data-l="Gelinmeyen" className={`num tnum ${r.days_absent ? 'late' : ''}`}>{r.days_absent}</td>
                    <td data-l="Çalışma" className="num tnum nowrap">{dur(r.worked_seconds)}</td>
                    <td data-l="Geç kalma" className="num tnum nowrap">{r.late_days ? `${r.late_days} gün · ${r.late_minutes} dk` : '—'}</td>
                    <td data-l="Çıkış eksik" className="num tnum">{r.missing_out || '—'}</td>
                    <td data-l="Onay">
                      <Tag tone={tone}>{label}</Tag>
                      {r.signoff?.at && r.signoff.status === 'approved' && <div className="row__meta">{day(r.signoff.at)}</div>}
                      {r.signoff?.status === 'disputed' && r.signoff.note && <div className="row__meta rep__note" title={r.signoff.note}>“{r.signoff.note}”</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr>
                  <td><b>Toplam · {rows.length} çalışan</b></td>
                  <td className="num tnum">{sum('days_present')}</td>
                  <td className="num tnum">{sum('days_absent')}</td>
                  <td className="num tnum nowrap"><b>{dur(sum('worked_seconds'))}</b></td>
                  <td className="num tnum">{sum('late_days')} gün</td>
                  <td className="num tnum">{sum('missing_out')}</td>
                  <td className="small">{count('onayli')}/{all.length} onayladı</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="muted small no-print rep__foot">
          Çalışanlar ayın son günü kayıtlarını mobil uygulamada inceler; “Onaylıyorum” dediklerinde zaman, IP, cihaz ve kayıtların
          parmak izi (SHA-256) saklanır. Onaydan sonra bir kayıt değişirse onay düşer ve yeniden istenir. Satıra tıklayınca çalışanın gün gün dökümü açılır.
        </p>
        <p className="print-only small">Oluşturma: {new Date().toLocaleString('tr-TR')}</p>
      </section>
    </>
  );
}
