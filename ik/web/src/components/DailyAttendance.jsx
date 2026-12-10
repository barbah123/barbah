// Ana sayfadaki "Günlük Giriş-Çıkış" bölümü: tarih seçimi, özet, filtre, saat çizelgesi ve satır açılınca hareketler.
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Face, Tag } from './ui';
import DayEditor, { EventTags } from './DayEditor';
import { LIVE } from '../data/api';
import { fetchDaily, isoDate, reportLink, shiftDate } from '../data/attendance';
import { matches } from '../data/store';

const hhmm = (ts) => (ts ? new Date(ts * 1000).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '—');
const dur = (s) => (s > 0 ? `${Math.floor(s / 3600)} sa ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} dk` : '—');
const minOf = (ts) => { const d = new Date(ts * 1000); return d.getHours() * 60 + d.getMinutes(); };
const toMin = (t) => { const [h, m] = (t || '09:00').split(':').map(Number); return h * 60 + m; };

// Çizelge 07:00–21:00 arasını gösterir
const T0 = 7 * 60, T1 = 21 * 60;
const pct = (min) => `${(Math.min(Math.max(min, T0), T1) - T0) / (T1 - T0) * 100}%`;

const FILTERS = [
  ['', 'Tümü'],
  ['iceride', 'İçeride'],
  ['cikti', 'Çıktı'],
  ['gelmedi', 'Gelmedi'],
  ['izinli', 'İzinli'],
  ['gec', 'Geç kalan'],
  ['onay', 'Onay bekleyen'],
];
// Onay bekleyen girişi olan kişi işe gelmiştir: "Gelmedi" sayılmaz
const pass = (f, r) => !f || (f === 'gec' ? r.late_minutes > 0 : f === 'onay' ? r.flagged > 0 : f === 'gelmedi' ? r.state === 'gelmedi' && !r.flagged : f === 'izinli' ? r.state === 'izinli' : r.state === f);

export default function DailyAttendance() {
  const nav = useNavigate();
  const today = isoDate();
  const [date, setDate] = useState(today);
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const [tick, setTick] = useState(0);
  const [fixing, setFixing] = useState(null); // { id, name }

  const load = useCallback(async () => {
    try { setData(await fetchDaily(date)); setErr(''); } catch (x) { setErr(x.message); }
  }, [date]);
  useEffect(() => { setData(null); setOpen(null); load(); }, [load]);
  // Bugün açıkken dakikada bir yenile (içeridekilerin süresi artar)
  useEffect(() => {
    if (date !== today) return;
    const t = setInterval(() => { load(); setTick((x) => x + 1); }, 60_000);
    return () => clearInterval(t);
  }, [date, today, load]);

  const rows = useMemo(() => (data?.rows ?? [])
    .filter((r) => pass(filter, r))
    .filter((r) => !q || matches(q, [r.first_name, r.last_name, r.title, r.department_name]))
    .sort((a, b) => (a.first_in ?? Infinity) - (b.first_in ?? Infinity) || a.first_name.localeCompare(b.first_name, 'tr')),
  [data, filter, q]);

  const t = data?.totals;
  const offDay = data && data.kind !== 'workday' && data.kind !== 'half_day';
  const count = (f) => (data?.rows ?? []).filter((r) => pass(f, r)).length;
  const label = new Date(`${date}T12:00:00`).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
  const nowMin = date === today ? new Date().getHours() * 60 + new Date().getMinutes() : null;
  const ws = toMin(data?.work_start), we = toMin(data?.work_end);

  const excel = async () => {
    if (!LIVE) return setErr('Önizlemede Excel indirilemez; canlı panelde aylık puantaj iner.');
    try { window.open(await reportLink(date.slice(0, 7)), '_blank', 'noopener'); } catch (x) { setErr(x.message); }
  };

  return (
    <section className="card daily" aria-labelledby="daily-t">
      <div className="daily__head">
        <div>
          <h2 id="daily-t" className="card__title">Günlük Giriş-Çıkış</h2>
          <div className="muted small">{label}{data?.holiday_name ? ` · ${data.holiday_name}` : ''}{date === today ? ' · canlı' : ''}</div>
        </div>
        <div className="daily__nav">
          <button type="button" className="btn" aria-label="Önceki gün" onClick={() => setDate(shiftDate(date, -1))}>‹</button>
          <input type="date" className="input" aria-label="Tarih" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
          <button type="button" className="btn" aria-label="Sonraki gün" disabled={date >= today} onClick={() => setDate(shiftDate(date, 1))}>›</button>
          {date !== today && <button type="button" className="btn" onClick={() => setDate(today)}>Bugün</button>}
          <button type="button" className="btn" onClick={excel} title="Bu ayın puantajı">Excel puantaj</button>
        </div>
      </div>

      {t && (
        <div className="daily__stats" role="group" aria-label="Özet">
          <Stat k="Geldi" v={`${t.present}/${t.employees}`} on={filter === ''} onClick={() => setFilter('')} />
          <Stat k="İçeride" v={t.inside} tone="ok" on={filter === 'iceride'} onClick={() => setFilter('iceride')} />
          <Stat k="Çıktı" v={count('cikti')} on={filter === 'cikti'} onClick={() => setFilter('cikti')} />
          <Stat k="Gelmedi" v={offDay ? '—' : count('gelmedi')} tone={count('gelmedi') && !offDay ? 'warn' : ''} on={filter === 'gelmedi'} onClick={() => setFilter('gelmedi')} />
          <Stat k="İzinli" v={count('izinli')} on={filter === 'izinli'} onClick={() => setFilter('izinli')} />
          <Stat k="Geç kalan" v={t.late} tone={t.late ? 'warn' : ''} on={filter === 'gec'} onClick={() => setFilter('gec')} />
          <Stat k="Onay bekleyen" v={t.flagged} tone={t.flagged ? 'danger' : ''} on={filter === 'onay'} onClick={() => setFilter('onay')} />
        </div>
      )}

      <div className="daily__tools">
        <div className="dseg" role="tablist" aria-label="Filtre">
          {FILTERS.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
              {l}{data ? ` (${count(k)})` : ''}
            </button>
          ))}
        </div>
        <input type="search" className="input daily__search" placeholder="Çalışan ara" aria-label="Çalışan ara" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {err && <div className="warn-text" role="alert">{err}</div>}
      {offDay && <div className="daily__off">{data.holiday_name ?? 'Hafta sonu'} — çalışma günü değil; gelmeyenler “gelmedi” sayılmaz.</div>}

      <div className="daily__scroll">
        <table className="table daily__table">
          <thead>
            <tr>
              <th>Çalışan</th><th>Giriş</th><th>Çıkış</th><th className="daily__dur">Süre</th>
              <th className="daily__tlh" aria-label="Saat çizelgesi">
                <div className="tl-scale">{[8, 10, 12, 14, 16, 18, 20].map((h) => <span key={h} style={{ left: pct(h * 60) }}>{String(h).padStart(2, '0')}</span>)}</div>
              </th>
              <th>Durum</th>
            </tr>
          </thead>
          <tbody>
            {!data && !err && <tr><td colSpan={6} className="muted">Yükleniyor…</td></tr>}
            {data && !rows.length && <tr><td colSpan={6} className="muted">{q || filter ? 'Bu filtreye uyan çalışan yok.' : 'Henüz aktif çalışan yok.'}</td></tr>}
            {rows.map((r) => {
              const name = `${r.first_name} ${r.last_name}`;
              const isOpen = open === r.id;
              return (
                <Fragment key={r.id}>
                  <tr className={isOpen ? 'is-open' : ''} tabIndex={0} aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : r.id)} onKeyDown={(e) => e.key === 'Enter' && setOpen(isOpen ? null : r.id)}>
                    <td data-l="Çalışan">
                      <div className="person">
                        <Face name={name} size={34} />
                        <div><div className="row__name">{name}</div><div className="row__meta">{r.title || r.department_name || ''}</div></div>
                      </div>
                    </td>
                    <td data-l="Giriş" className="nowrap tnum">{r.first_in ? hhmm(r.first_in) : <Pending r={r} />}{r.late_minutes > 0 && <small className="late"> +{r.late_minutes} dk</small>}</td>
                    <td data-l="Çıkış" className="nowrap tnum">{r.open ? <span className="muted">içeride</span> : hhmm(r.last_out)}</td>
                    <td data-l="Süre" className="nowrap tnum daily__dur">{dur(r.worked_seconds)}</td>
                    <td className="daily__tl" aria-hidden="true">
                      <Timeline r={r} ws={ws} we={we} nowMin={nowMin} />
                    </td>
                    <td data-l="Durum"><Status r={r} offDay={offDay} /></td>
                  </tr>
                  {isOpen && (
                    <tr className="daily__detail">
                      <td colSpan={6}>
                        {r.events.length ? (
                          <ol className="moves">
                            {r.events.map((e) => (
                              <li key={e.id}>
                                <b className="tnum">{hhmm(e.ts)}</b>
                                <span>{e.type === 'in' ? '→ Giriş' : '← Çıkış'}</span>
                                <EventTags e={e} />
                                {e.status === 'accepted' && <Tag>Doğrulandı</Tag>}
                                {e.status === 'approved' && <Tag>Onaylandı</Tag>}
                                {e.status === 'flagged' && <Tag tone="warn">Onay bekliyor{e.reason_labels?.length ? ` · ${e.reason_labels.join(', ')}` : ''}</Tag>}
                                {e.status === 'rejected' && <Tag tone="danger">Reddedildi</Tag>}
                              </li>
                            ))}
                          </ol>
                        ) : <span className="muted small">Bu gün hareket yok.</span>}
                        <div style={{ display: 'flex', gap: 16 }}>
                          <button type="button" className="linkbtn" onClick={() => setFixing({ id: r.id, name })}>Kayıtları düzenle</button>
                          <button type="button" className="linkbtn" onClick={() => nav(`/calisanlar/${r.id}`)}>Profili aç →</button>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {fixing && <DayEditor employeeId={fixing.id} name={fixing.name} date={date} onClose={() => setFixing(null)} onChanged={load} />}
    </section>
  );
}

// Doğrulanamayan giriş: saat görünür ama onaylanana kadar süreye sayılmaz
function Pending({ r }) {
  const e = r.events.find((x) => x.type === 'in' && x.status === 'flagged');
  return e ? <span className="pend" title="Onay bekliyor; onaylanınca süreye eklenir">{hhmm(e.ts)}?</span> : '—';
}

function Stat({ k, v, tone = '', on, onClick }) {
  return (
    <button type="button" className={`dstat ${tone ? `dstat--${tone}` : ''} ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on}>
      <b>{v}</b><span>{k}</span>
    </button>
  );
}

function Status({ r, offDay }) {
  if (r.flagged > 0 && !r.first_in) return <Tag tone="warn">Onay bekliyor</Tag>;
  if (r.state === 'iceride') return <Tag>İçeride</Tag>;
  if (r.state === 'izinli') return <Tag tone="muted">İzinli · {r.leave?.name}</Tag>;
  if (r.state === 'cikti') return <>{r.missing_out ? <Tag tone="warn">Çıkış eksik</Tag> : <Tag tone="muted">Çıktı</Tag>}{r.flagged > 0 && <> <Tag tone="warn">{r.flagged} onay</Tag></>}</>;
  return offDay ? <span className="muted small">—</span> : <Tag tone="danger">Gelmedi</Tag>;
}

// Mesai aralığı açık zemin, çalışılan dilimler dolu çubuk, onay bekleyen hareketler turuncu nokta
function Timeline({ r, ws, we, nowMin }) {
  const spans = [];
  let start = null;
  for (const e of r.events) {
    if (e.status === 'flagged' || e.status === 'rejected') continue;
    if (e.type === 'in') start ??= minOf(e.ts);
    else if (start !== null) { spans.push([start, minOf(e.ts)]); start = null; }
  }
  if (start !== null) spans.push([start, nowMin ?? Math.max(start, we), true]);
  return (
    <div className="tl">
      <div className="tl__work" style={{ left: pct(ws), width: `calc(${pct(we)} - ${pct(ws)})` }} />
      {spans.map(([a, b, live], i) => (
        <div key={i} className={'tl__span' + (live ? ' tl__span--live' : '')} style={{ left: pct(a), width: `max(3px, calc(${pct(b)} - ${pct(a)}))` }} />
      ))}
      {r.events.filter((e) => e.status === 'flagged').map((e) => <i key={e.id} className="tl__flag" style={{ left: pct(minOf(e.ts)) }} />)}
      {nowMin !== null && nowMin > T0 && nowMin < T1 && <div className="tl__now" style={{ left: pct(nowMin) }} />}
    </div>
  );
}
