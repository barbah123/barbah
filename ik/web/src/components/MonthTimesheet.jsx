// Çalışan kartındaki "Giriş-Çıkış" sekmesi: ay seçimi, günlük kayıtlar, toplamlar, çalışanın ay sonu onayı
// (zaman, IP, cihaz, parmak izi), itiraz yanıtlama ve yazdırılabilir aylık rapor.
import { useCallback, useEffect, useState } from 'react';
import { Tag } from './ui';
import DayEditor from './DayEditor';
import { fetchCorrections } from '../data/attendance';
import { LIVE, useAuth } from '../data/api';
import { reportLink } from '../data/attendance';
import { STATUS, deviceOf, fetchSheet, monthName, resolveDispute, shiftMonth, thisMonth } from '../data/timesheet';

// Saatler şirketin saat diliminde gösterilir (yönetici başka bir ülkeden baksa da)
let TZ;
const hhmm = (ts) => (ts ? new Date(ts * 1000).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—');
const dur = (s) => (s > 0 ? `${Math.floor(s / 3600)} sa ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} dk` : '—');
const stamp = (ts) => new Date(ts * 1000).toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: TZ });
const dayLabel = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', weekday: 'short' });

export default function MonthTimesheet({ employee, month, onMonth }) {
  const { me } = useAuth();
  const [sheet, setSheet] = useState(null);
  const [err, setErr] = useState('');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [fixDay, setFixDay] = useState(null);
  const [reqs, setReqs] = useState({}); // gün → çalışanın açık düzeltme talebi
  useEffect(() => {
    fetchCorrections({ employeeId: employee.id }).then((l) => setReqs(Object.fromEntries(l.map((c) => [c.date, c]))), () => {});
  }, [employee.id, sheet]);

  const load = useCallback(async () => {
    try { setSheet(await fetchSheet(employee.id, month)); setErr(''); } catch (x) { setErr(x.message); }
  }, [employee.id, month]);
  useEffect(() => { setSheet(null); load(); }, [load]);

  const excel = async () => {
    if (!LIVE) return setErr('Önizlemede Excel indirilemez; canlı panelde tüm çalışanların puantajı iner.');
    try { window.open(await reportLink(month), '_blank', 'noopener'); } catch (x) { setErr(x.message); }
  };

  TZ = sheet?.timezone;
  const t = sheet?.totals;
  const issue = (d) => d.flagged > 0 || d.missing_out || d.late_minutes > 0 || ((d.kind === 'workday' || d.kind === 'half_day') && !d.first_in && !d.future && !d.leave);
  const days = (sheet?.days ?? []).filter((d) => !onlyIssues || issue(d));

  return (
    <section className="card ts" aria-labelledby="ts-t">
      {/* Yalnızca çıktıda görünür */}
      <div className="print-only ts__printhead">
        <b>{me?.company_name ?? 'Rita'}</b>
        <h1>Aylık Giriş-Çıkış Raporu · {monthName(month)}</h1>
        <div>{employee.name}{employee.sicil && employee.sicil !== '—' ? ` · Sicil ${employee.sicil}` : ''}{employee.title && employee.title !== '—' ? ` · ${employee.title}` : ''}</div>
      </div>

      <div className="daily__head no-print">
        <div>
          <h2 id="ts-t" className="card__title">Giriş-Çıkış · {monthName(month)}</h2>
          <div className="muted small">{sheet ? `${sheet.from.slice(8)}–${sheet.to.slice(8)} ${monthName(month)} · mesai ${sheet.work_start}–${sheet.work_end}` : ' '}</div>
        </div>
        <div className="daily__nav">
          <button type="button" className="btn" aria-label="Önceki ay" onClick={() => onMonth(shiftMonth(month, -1))}>‹</button>
          <input type="month" className="input" aria-label="Ay" value={month} max={thisMonth()} onChange={(e) => e.target.value && onMonth(e.target.value)} />
          <button type="button" className="btn" aria-label="Sonraki ay" disabled={month >= thisMonth()} onClick={() => onMonth(shiftMonth(month, 1))}>›</button>
          <button type="button" className="btn" onClick={() => window.print()} disabled={!sheet}>Yazdır / PDF</button>
          <button type="button" className="btn" onClick={excel}>Excel</button>
        </div>
      </div>

      {err && <div className="warn-text" role="alert">{err}</div>}
      {!sheet && !err && <div className="muted">Yükleniyor…</div>}

      {sheet && (
        <>
          <div className="ts__stats">
            <Num k="Toplam çalışma" v={dur(t.worked_seconds)} />
            <Num k="Gelinen gün" v={`${t.days_present}/${t.workdays}`} />
            <Num k="Gelinmeyen" v={t.days_absent} tone={t.days_absent ? 'warn' : ''} />
            {t.days_leave > 0 && <Num k="İzinli gün" v={t.days_leave} />}
            <Num k="Geç kalma" v={t.late_days ? `${t.late_days} gün · ${t.late_minutes} dk` : 0} tone={t.late_days ? 'warn' : ''} />
            <Num k="Çıkış eksik" v={t.missing_out} tone={t.missing_out ? 'warn' : ''} />
            <Num k="Onay bekleyen" v={t.flagged} tone={t.flagged ? 'danger' : ''} />
          </div>

          <Signoff sheet={sheet} employee={employee} onChange={setSheet} />

          <div className="daily__tools no-print">
            <h3 className="ts__h">Günler</h3>
            <label className="check small"><input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} /> Yalnızca dikkat gerekenler</label>
          </div>

          <div className="daily__scroll">
            <table className="table ts__table">
              <thead>
                <tr><th>Gün</th><th>Giriş</th><th>Çıkış</th><th>Süre</th><th>Not</th><th className="no-print" aria-label="İşlem" /></tr>
              </thead>
              <tbody>
                {!days.length && <tr><td colSpan={6} className="muted">Bu ayda dikkat gerektiren gün yok.</td></tr>}
                {days.map((d) => {
                  const off = d.kind !== 'workday' && d.kind !== 'half_day';
                  return (
                    <tr key={d.date} className={off || d.future ? 'is-off' : ''}>
                      <td className="nowrap">{dayLabel(d.date)}</td>
                      <td className="nowrap tnum">{hhmm(d.first_in)}{d.late_minutes > 0 && <small className="late"> +{d.late_minutes} dk</small>}</td>
                      <td className="nowrap tnum">{hhmm(d.last_out)}</td>
                      <td className="nowrap tnum">{dur(d.worked_seconds)}</td>
                      <td><DayNote d={d} off={off} />{reqs[d.date] && <span className="ts__tags"><Tag tone="warn">Düzeltme talebi</Tag> <span className="small">{reqs[d.date].message}</span></span>}</td>
                      <td className="no-print">{!d.future && <button type="button" className="linkbtn" onClick={() => setFixDay(d.date)}>Düzenle</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr><td colSpan={3}><b>Toplam</b></td><td className="nowrap tnum"><b>{dur(t.worked_seconds)}</b></td><td colSpan={2} className="small muted">{t.days_present} gün geldi · {t.days_absent} gün gelmedi{t.days_leave ? ` · ${t.days_leave} gün izinli` : ''}</td></tr>
              </tfoot>
            </table>
          </div>

          <PrintSignature sheet={sheet} employee={employee} />
        </>
      )}
      {fixDay && (
        <DayEditor employeeId={employee.id} name={employee.name} date={fixDay} correction={reqs[fixDay] ?? null}
          onClose={() => setFixDay(null)} onChanged={load} />
      )}
    </section>
  );
}

function Num({ k, v, tone = '' }) {
  return <div className={`dstat ts__num ${tone ? `dstat--${tone}` : ''}`}><b>{v}</b><span>{k}</span></div>;
}

function DayNote({ d, off }) {
  if (d.future) return <span className="muted small">—</span>;
  const tags = [];
  if (d.holiday_name) tags.push(<span key="h" className="muted small">{d.holiday_name}</span>);
  else if (off) tags.push(<span key="w" className="muted small">Hafta sonu</span>);
  if (d.kind === 'half_day') tags.push(<span key="hd" className="muted small">Yarım gün</span>);
  if (d.leave) tags.push(<Tag key="l" tone="ok">{d.leave.name}{d.leave.half ? ' (yarım gün)' : ''}</Tag>);
  else if (!off && !d.first_in && !d.flagged) tags.push(<Tag key="a" tone="danger">Gelmedi</Tag>);
  if (d.missing_out) tags.push(<Tag key="m" tone="warn">Çıkış eksik</Tag>);
  if (d.flagged) tags.push(<Tag key="f" tone="warn">{d.flagged} kayıt onay bekliyor</Tag>);
  if (d.events?.some((e) => e.source === 'manual' || e.original_ts)) tags.push(<Tag key="man" tone="muted">Yönetici düzeltti</Tag>);
  return tags.length ? <span className="ts__tags">{tags}</span> : null;
}

// Çalışanın onayı: durum, ne zaman/nereden onaylandığı, itiraz ve yanıtı, geçmiş
function Signoff({ sheet, employee, onChange }) {
  const [label, tone] = STATUS[sheet.status] ?? [sheet.status, 'muted'];
  const s = sheet.signoff;
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const first = employee.name.split(' ')[0];

  const resolve = async (e) => {
    e.preventDefault();
    if (note.trim().length < 3) return setErr('Çalışana kısa bir yanıt yazın.');
    setBusy(true); setErr('');
    try { onChange(await resolveDispute(employee.id, sheet.month, note.trim())); setNote(''); } catch (x) { setErr(x.message); }
    setBusy(false);
  };

  return (
    <div className={`ts__sign ts__sign--${tone}`}>
      <div className="ts__signhead">
        <b>Çalışan onayı</b>
        <Tag tone={tone}>{label}</Tag>
      </div>

      {sheet.status === 'not_due' && <p className="small">{sheet.month_name} henüz bitmedi. Ayın son günü {first}'e puantajını incelemesi için bildirim gider.</p>}
      {sheet.status === 'pending' && <p className="small">{first} bu ayın kayıtlarını henüz onaylamadı. Ayın 3'ünde hatırlatma gider.</p>}
      {sheet.status === 'approved' && (
        <p className="small">
          {first}, kayıtların doğru olduğunu <b>{stamp(s.created_at)}</b> tarihinde mobil uygulamadan elektronik olarak onayladı.
        </p>
      )}
      {sheet.status === 'changed' && (
        <p className="small">{first} bu ayı {stamp(s.created_at)} tarihinde onaylamıştı; ancak sonradan kayıtlar değişti. Onay geçersiz sayılır, çalışanın yeniden incelemesi gerekiyor.</p>
      )}
      {(sheet.status === 'disputed' || sheet.status === 'answered') && (
        <div className="small">
          <p><b>{stamp(s.created_at)}</b> tarihinde itiraz etti:</p>
          <blockquote className="ts__quote">{s.note}</blockquote>
          {s.resolved_at && <p>Yanıt ({s.resolved_by_name ?? 'İK'}, {stamp(s.resolved_at)}): {s.resolution_note}<br /><span className="muted">Çalışanın puantajı yeniden incelemesi bekleniyor.</span></p>}
        </div>
      )}

      {s && (sheet.status === 'approved' || sheet.status === 'changed' || sheet.status === 'disputed' || sheet.status === 'answered') && (
        <dl className="ts__proof">
          <div><dt>Zaman</dt><dd>{stamp(s.created_at)}</dd></div>
          <div><dt>IP adresi</dt><dd className="tnum">{s.ip ?? '—'}</dd></div>
          <div><dt>Cihaz</dt><dd title={s.user_agent ?? ''}>{deviceOf(s.user_agent)}</dd></div>
          <div><dt>Belge izi</dt><dd className="mono" title={`SHA-256: ${s.hash}`}>{s.hash?.slice(0, 16)}…{sheet.status === 'changed' ? ' (güncel kayıtlarla uyuşmuyor)' : ''}</dd></div>
        </dl>
      )}

      {sheet.status === 'disputed' && (
        <form className="ts__resolve no-print" onSubmit={resolve}>
          <label className="small" htmlFor="ts-note">Gerekirse önce yukarıdaki günlerden "Düzenle" ile eksik kaydı düzeltin, sonra çalışana yanıt yazın:</label>
          <textarea id="ts-note" className="input" rows={2} maxLength={1000} placeholder="Ör. 12 Kasım girişiniz 08:50 olarak eklendi." value={note} onChange={(e) => setNote(e.target.value)} />
          {err && <div className="warn-text" role="alert">{err}</div>}
          <div><button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Gönderiliyor…' : 'Yanıtla ve yeniden onaya gönder'}</button></div>
        </form>
      )}

      {sheet.history?.length > 1 && (
        <details className="ts__hist no-print">
          <summary className="small">Onay geçmişi ({sheet.history.length})</summary>
          <ol>
            {sheet.history.map((h) => (
              <li key={h.id} className="small">
                <b>{stamp(h.created_at)}</b> · {h.decision === 'approved' ? 'Onayladı' : `İtiraz etti: “${h.note}”`}
                {h.resolved_at ? ` · yanıtlandı: ${h.resolution_note}` : ''} <span className="muted">· {h.ip ?? '—'} · {deviceOf(h.user_agent)}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

// Çıktının altındaki onay beyanı: ıslak imza yerine geçen elektronik onay bilgileri
function PrintSignature({ sheet, employee }) {
  const s = sheet.signoff;
  const ok = sheet.status === 'approved';
  return (
    <div className="print-only ts__printsign">
      {ok ? (
        <p>
          Bu rapordaki giriş-çıkış kayıtları, çalışan <b>{employee.name}</b> tarafından {stamp(s.created_at)} tarihinde Rita mobil uygulaması
          üzerinden incelenmiş ve doğruluğu elektronik olarak onaylanmıştır. IP: {s.ip ?? '—'} · Cihaz: {deviceOf(s.user_agent)} ·
          Belge izi (SHA-256): <span className="mono">{s.hash}</span>
        </p>
      ) : (
        <p>Çalışan onayı: <b>{(STATUS[sheet.status] ?? [sheet.status])[0]}</b>. Bu rapor çalışan tarafından henüz onaylanmamıştır.</p>
      )}
      <p className="muted">Oluşturma: {new Date().toLocaleString('tr-TR')} · Belge izi: {sheet.hash}</p>
    </div>
  );
}
