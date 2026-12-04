// Günlük giriş-çıkış verisi. Canlıda /attendance/daily, önizlemede örnek çalışanlardan üretilir.
// Her iki durumda da aynı biçim döner: { date, kind, holiday_name, work_start, work_end, totals, rows[] }.
import { LIVE, request } from './api';
import { employees as mockEmployees } from './mock';
import { isoDate, shiftDate } from './dates';
import { previewLeaveOn } from './leaves';

export { isoDate, shiftDate };

export async function fetchDaily(date) {
  if (LIVE) return request(`/attendance/daily?date=${date}`);
  return previewDaily(date);
}

/** Aylık puantaj (Excel/CSV) için 10 dk geçerli bağlantı. */
export async function reportLink(month) {
  const { url } = await request('/reports/link', { method: 'POST', body: { month } });
  return url;
}

// ------------------------------------------------------------------ Önizleme
// İsim + tarihten türeyen sabit "rastgele" sayı: sayfa yenilense de aynı gün aynı saatler görünür.
function seed(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) % 10000) / 10000;
}
const REASONS = ['Konum işyeri dışında', 'Şirket ağına bağlı değil', 'Konum hassasiyeti düşük'];

/** Önizleme: bir çalışanın bir günü (günlük ekran ve aylık puantaj aynı veriyi görür). */
export function previewRow(e, date) {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y, m - 1, d);
  const at = (min) => Math.floor(new Date(y, m - 1, d, 0, min).getTime() / 1000);
  const now = Math.floor(Date.now() / 1000);
  const today = isoDate();
  const weekend = [0, 6].includes(day.getDay());
  const future = date > today;
  const START = 9 * 60, TOL = 10;
  const [first_name, ...rest] = e.name.split(' ');
  const base = { id: e.id, first_name, last_name: rest.join(' '), title: e.title, department_name: e.department };
  const r = seed(e.name + date);
  const events = [];
  const leave = previewLeaveOn(e.id, date);
  if (!weekend && !future && !leave && r() > 0.12) {
    const arrive = 8 * 60 + 25 + Math.floor(r() * 75);           // 08:25–09:40
    const leave = 17 * 60 + 40 + Math.floor(r() * 80);           // 17:40–19:00
    const flagged = r() < 0.12;
    const lunch = r() < 0.35;                                    // öğlen dışarı çıkıp dönenler
    const push = (type, min, status = 'accepted', reasons = []) => {
      const ts = at(min);
      if (ts <= now) events.push({ id: `${e.id}-${type}-${date}-${min}`, type, ts, status, source: 'app', reason_labels: reasons });
    };
    push('in', arrive, flagged ? 'flagged' : 'accepted', flagged ? [REASONS[Math.floor(r() * REASONS.length)]] : []);
    if (lunch) { push('out', 12 * 60 + 30); push('in', 13 * 60 + 20); }
    push('out', leave);
  }
  const valid = events.filter((x) => x.status !== 'flagged');
  let worked = 0, open = null, first_in = null, last_out = null;
  for (const x of valid) {
    if (x.type === 'in') { first_in ??= x.ts; open ??= x.ts; }
    else { last_out = x.ts; if (open) { worked += x.ts - open; open = null; } }
  }
  const isOpen = open !== null && date === today;
  if (isOpen) worked += now - open;
  const inMin = first_in ? new Date(first_in * 1000).getHours() * 60 + new Date(first_in * 1000).getMinutes() : null;
  const late = inMin !== null && inMin > START + TOL ? inMin - START : 0;
  return {
    ...base, date, kind: weekend ? 'weekend' : 'workday', holiday_name: null,
    first_in, last_out, worked_seconds: worked, open: isOpen, missing_out: open !== null && date < today,
    late_minutes: late, flagged: events.length - valid.length, future,
    leave: leave && (!weekend || leave.counting === 'calendar') ? leave : null,
    state: isOpen ? 'iceride' : first_in ? 'cikti' : leave ? 'izinli' : 'gelmedi', events,
  };
}

function previewDaily(date) {
  const weekend = [0, 6].includes(new Date(`${date}T12:00:00`).getDay());
  const future = date > isoDate();
  const rows = mockEmployees.filter((e) => e.status === 'active').map((e) => previewRow(e, date));
  const workday = !weekend;
  return Promise.resolve({
    date, kind: weekend ? 'weekend' : 'workday', holiday_name: null, work_start: '09:00', work_end: '18:00',
    totals: {
      employees: rows.length,
      present: rows.filter((r) => r.first_in).length,
      inside: rows.filter((r) => r.open).length,
      absent: workday && !future ? rows.filter((r) => !r.first_in && !r.flagged && !r.leave).length : 0,
      leave: rows.filter((r) => r.leave && !r.first_in).length,
      late: rows.filter((r) => r.late_minutes > 0).length,
      flagged: rows.reduce((a, r) => a + r.flagged, 0),
    },
    rows,
  });
}
