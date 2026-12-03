// Aylık puantaj: çalışanın ay sonu onayı (elektronik imza yerine geçer) ve yöneticinin aylık raporu.
// Canlıda /employees/:id/timesheet ve /reports/attendance; önizlemede günlük örnek veriden üretilir.
import { LIVE, request } from './api';
import { isoDate, previewRow } from './attendance';
import { employees as mockEmployees } from './mock';

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
export const monthName = (m) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
export const thisMonth = () => isoDate().slice(0, 7);
export const shiftMonth = (m, n) => {
  const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
/** Ayın son günü geldiyse çalışan onaylayabilir; yönetici için de "önceki ay" varsayılanı buna göre seçilir. */
export const lastDay = (m) => isoDate(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0));
export const defaultMonth = () => (isoDate() >= lastDay(thisMonth()) ? thisMonth() : shiftMonth(thisMonth(), -1));

export const STATUS = {
  not_due: ['Ay bitmedi', 'muted'],
  pending: ['Onay bekliyor', 'warn'],
  approved: ['Onaylandı', 'ok'],
  disputed: ['İtiraz var', 'danger'],
  changed: ['Yeniden onay gerekli', 'warn'],
  answered: ['İtiraz yanıtlandı', 'warn'],
};

/** Tarayıcı bilgisinden okunur cihaz adı ("iPhone · Rita uygulaması" gibi). */
export function deviceOf(ua) {
  if (!ua) return 'bilinmiyor';
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  const app = /Expo|okhttp|CFNetwork|Darwin|Rita/i.test(ua) ? 'Rita uygulaması' : /Mozilla/.test(ua) ? 'tarayıcı' : '';
  return [os, app].filter(Boolean).join(' · ') || ua.slice(0, 40);
}

export async function fetchSheet(employeeId, month) {
  if (LIVE) return request(`/employees/${employeeId}/timesheet?month=${month}`);
  return previewSheet(employeeId, month);
}

export async function resolveDispute(employeeId, month, note) {
  if (LIVE) return request(`/employees/${employeeId}/timesheet/resolve`, { method: 'POST', body: { month, note } });
  const key = `${employeeId}:${month}`;
  const h = previewSignoffs.get(key);
  if (!h?.[0] || h[0].decision !== 'disputed' || h[0].resolved_at) throw new Error('Bu ay için açık bir itiraz yok');
  h[0] = { ...h[0], resolved_at: Math.floor(Date.now() / 1000), resolution_note: note, resolved_by_name: 'Barbah Yönetici' };
  return previewSheet(employeeId, month);
}

export async function fetchMonthReport(month) {
  if (LIVE) return request(`/reports/attendance?month=${month}`);
  const sheets = await Promise.all(mockEmployees.filter((e) => e.status === 'active').map((e) => previewSheet(e.id, month)));
  const s0 = sheets[0];
  return {
    month, from: s0.from, to: s0.to, today: s0.today, due: s0.due,
    rows: sheets.map((s) => {
      const e = mockEmployees.find((x) => x.id === s.employee_id);
      const [first_name, ...rest] = e.name.split(' ');
      return {
        id: e.id, first_name, last_name: rest.join(' '), title: e.title, department_name: e.department, ...s.totals,
        signoff: { status: s.status, at: s.signoff?.created_at ?? null, note: s.signoff?.decision === 'disputed' ? s.signoff.note : null },
      };
    }),
  };
}

// ------------------------------------------------------------------ Önizleme
const previewSignoffs = new Map(); // "id:ay" → en yenisi başta onay kayıtları

function totalsOf(days, today) {
  const ds = days.filter((d) => d.date <= today);
  const working = ds.filter((d) => d.kind === 'workday');
  return {
    workdays: working.length,
    days_present: ds.filter((d) => d.first_in).length,
    days_absent: working.filter((d) => !d.first_in && !d.flagged && !d.leave).length,
    worked_seconds: ds.reduce((a, d) => a + d.worked_seconds, 0),
    late_days: ds.filter((d) => d.late_minutes > 0).length,
    late_minutes: ds.reduce((a, d) => a + d.late_minutes, 0),
    missing_out: ds.filter((d) => d.missing_out).length,
    flagged: ds.reduce((a, d) => a + d.flagged, 0),
    days_leave: working.filter((d) => d.leave && !d.first_in).length,
  };
}

// Örnek onay geçmişi: geçmiş aylarda çoğu kişi onaylamış, biri itiraz etmiş, biri henüz bakmamış
function seedSignoffs(e, month, due) {
  const key = `${e.id}:${month}`;
  if (previewSignoffs.has(key)) return previewSignoffs.get(key);
  const list = [];
  if (due) {
    const end = new Date(`${lastDay(month)}T18:00:00`).getTime() / 1000;
    const recent = month === defaultMonth();
    const pick = (e.id * 7 + Number(month.slice(5))) % 6;
    const ids = mockEmployees.filter((x) => x.status === 'active').map((x) => x.id);
    const role = recent ? (e.id === ids[2] ? 'dispute' : e.id === ids[4] || e.id === ids[6] ? 'none' : 'approve') : 'approve';
    const ua = pick % 2 ? 'Rita/1.0 (iPhone; iOS 19.1) Expo' : 'Rita/1.0 (Linux; Android 15) okhttp/4.12';
    const ip = `85.105.${40 + e.id}.${(e.id * 37) % 250}`;
    if (role === 'dispute') {
      list.push({ id: `${key}:d`, decision: 'disputed', note: 'Ayın 12\'sinde sabah girişim kaydedilmemiş, 08:50\'de gelmiştim.', created_at: end + 3600 * 15 + 1200, ip, user_agent: ua, resolved_at: null, resolution_note: null });
    } else if (role === 'approve') {
      list.push({ id: `${key}:a`, decision: 'approved', note: null, created_at: end - 3600 * 2 + pick * 1700 + e.id * 300, ip, user_agent: ua, resolved_at: null, resolution_note: null, hash: null });
    }
  }
  previewSignoffs.set(key, list);
  return list;
}

async function previewSheet(employeeId, month) {
  const e = mockEmployees.find((x) => String(x.id) === String(employeeId));
  if (!e) throw new Error('Çalışan bulunamadı');
  const today = isoDate();
  const from = `${month}-01`, to = lastDay(month);
  const days = [];
  for (let d = new Date(`${from}T12:00:00`); isoDate(d) <= to; d.setDate(d.getDate() + 1)) days.push(previewRow(e, isoDate(d)));
  const due = today >= to;
  const hash = await sha256(JSON.stringify(days.map((d) => [d.date, d.first_in, d.last_out, d.worked_seconds, d.flagged])));
  const history = seedSignoffs(e, month, due).map((s) => ({ ...s, hash: s.hash ?? hash }));
  const latest = history[0] ?? null;
  const status = !latest ? (due ? 'pending' : 'not_due')
    : latest.decision === 'approved' ? 'approved'
    : latest.resolved_at ? 'answered' : 'disputed';
  return {
    employee_id: e.id, month, month_name: monthName(month), from, to, today, due, timezone: 'Europe/Istanbul',
    work_start: '09:00', work_end: '18:00', hash, status, signoff: latest, history,
    totals: totalsOf(days, today), days,
  };
}

async function sha256(text) {
  if (!globalThis.crypto?.subtle) return 'onizleme'.padEnd(64, '0');
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
