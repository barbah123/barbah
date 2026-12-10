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

// ------------------------------------------------------------------ Kayıt düzeltme (yönetici / İK)
// Çalışan kaydını değiştiremez; mobil uygulamadan düzeltme talebi bırakır. Panelden düzeltilir.
const ts0 = (date, time) => { const [y, m, d] = date.split('-').map(Number); const [h, mi] = time.split(':').map(Number); return Math.floor(new Date(y, m - 1, d, h, mi).getTime() / 1000); };

/** Bir çalışanın bir günündeki tüm hareketler (reddedilenler dahil) */
export async function fetchDayEvents(employeeId, date) {
  if (LIVE) return (await request(`/attendance/history?employee_id=${employeeId}&from=${date}&to=${date}`))[0]?.events ?? [];
  return previewRow(mockEmployees.find((x) => String(x.id) === String(employeeId)), date).events;
}

function editPreview(employeeId, date, fn) {
  const key = `${employeeId}:${date}`;
  const list = overlay.get(key) ?? fetchPreviewEvents(employeeId, date);
  fn(list);
  overlay.set(key, list);
}
const fetchPreviewEvents = (eid, date) => previewRow(mockEmployees.find((x) => String(x.id) === String(eid)), date).events.map((x) => ({ ...x }));

export async function addEvent(employeeId, date, type, time, note) {
  if (LIVE) return request('/attendance/manual', { method: 'POST', body: { employee_id: employeeId, type, date, time, note } });
  editPreview(employeeId, date, (l) => l.push({ id: `m-${Date.now()}`, type, ts: ts0(date, time), status: 'approved', source: 'manual', note, reason_labels: [] }));
}

export async function editEvent(employeeId, date, id, { time, type, note }) {
  if (LIVE) return request(`/attendance/${id}`, { method: 'PATCH', body: { time, type, note } });
  editPreview(employeeId, date, (l) => {
    const x = l.find((e) => e.id === id);
    if (time) { x.original_ts ??= x.ts; x.ts = ts0(date, time); }
    if (type) x.type = type;
    x.note = note; x.edited_at = Math.floor(Date.now() / 1000);
    if (x.status === 'rejected' || x.status === 'flagged') x.status = 'approved';
  });
}

export async function removeEvent(employeeId, date, id, note) {
  if (LIVE) return request(`/attendance/${id}`, { method: 'DELETE', body: { note } });
  editPreview(employeeId, date, (l) => { const x = l.find((e) => e.id === id); x.status = 'rejected'; x.note = note; });
}

// Düzeltme talepleri
export async function fetchCorrections({ status = 'open', employeeId } = {}) {
  if (LIVE) return request(`/attendance/corrections?status=${status}${employeeId ? `&employee_id=${employeeId}` : ''}`);
  return previewCorrections().filter((c) => c.status === status && (!employeeId || String(c.employee_id) === String(employeeId)));
}

export async function resolveCorrection(id, decision, response) {
  if (LIVE) return request(`/attendance/corrections/${id}/resolve`, { method: 'POST', body: { decision, response } });
  const c = previewCorrections().find((x) => x.id === id);
  Object.assign(c, { status: decision, response: response || null, resolved_by_name: 'Barbah Yönetici', resolved_at: Math.floor(Date.now() / 1000) });
  return c;
}

let corrections = null;
function previewCorrections() {
  if (corrections) return corrections;
  // Son iş günlerinde çıkışı eksik kalanlardan örnek talepler
  corrections = [];
  const emps = mockEmployees.filter((e) => e.status === 'active');
  for (let i = 1; i <= 10 && corrections.length < 3; i++) {
    const date = shiftDate(isoDate(), -i);
    for (const e of emps) {
      const r = previewRow(e, date);
      if (!r.missing_out || corrections.length >= 3) continue;
      corrections.push({
        id: `c-${e.id}-${date}`, employee_id: e.id, employee_name: e.name, department_name: e.department, date,
        message: corrections.length === 1 ? 'Akşam telefonumun şarjı bitmişti, çıkış alınmadı.' : 'Çıkışta uygulama kayıt almadı, 18:10 gibi çıktım.',
        proposed_in: null, proposed_out: corrections.length === 1 ? null : '18:10', status: 'open', response: null,
        resolved_by_name: null, resolved_at: null, created_at: Math.floor(Date.now() / 1000) - i * 3600,
      });
    }
  }
  return corrections;
}

// ------------------------------------------------------------------ Önizleme
const overlay = new Map();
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
    const auto = r() < 0.75; // önizleme: kayıtların çoğu bölge izlemeyle otomatik alınmış
    const push = (type, min, status = 'accepted', reasons = []) => {
      const ts = at(min);
      if (ts <= now) events.push({ id: `${e.id}-${type}-${date}-${min}`, type, ts, status, source: 'app', auto, reason_labels: reasons });
    };
    push('in', arrive, flagged ? 'flagged' : 'accepted', flagged ? [REASONS[Math.floor(r() * REASONS.length)]] : []);
    if (lunch) { push('out', 12 * 60 + 30); push('in', 13 * 60 + 20); }
    if (r() > 0.06) push('out', leave); // ara sıra çıkış eksik kalır
  }
  // Yönetici düzeltmesi yapılmış gün: üretilen kayıtların yerine düzeltilmiş liste
  const fixed = overlay.get(`${e.id}:${date}`);
  if (fixed) events.splice(0, events.length, ...fixed.map((x) => ({ ...x })));
  events.sort((a, b) => a.ts - b.ts);
  // Sunucuyla aynı kural: süre = günün ilk girişi → son çıkışı (öğle arası gibi ara çıkışlar düşülmez)
  const valid = events.filter((x) => x.status === 'accepted' || x.status === 'approved');
  const first_in = valid.find((x) => x.type === 'in')?.ts ?? null;
  const last_out = first_in === null ? null : [...valid].reverse().find((x) => x.type === 'out' && x.ts > first_in)?.ts ?? null;
  const inside = first_in !== null && valid[valid.length - 1].type === 'in';
  const isOpen = inside && date === today;
  const worked = first_in === null ? 0 : isOpen ? now - first_in : last_out ? last_out - first_in : 0;
  const inMin = first_in ? new Date(first_in * 1000).getHours() * 60 + new Date(first_in * 1000).getMinutes() : null;
  const late = inMin !== null && inMin > START + TOL ? inMin - START : 0;
  return {
    ...base, date, kind: weekend ? 'weekend' : 'workday', holiday_name: null,
    first_in, last_out, worked_seconds: worked, open: isOpen, missing_out: inside && date < today,
    late_minutes: late, flagged: events.filter((x) => x.status === 'flagged').length, future,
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
