// İzin modülü istemcisi. Canlıda /leaves, /employees/:id/leaves ve /reports/*; önizlemede bellekteki örnek veriyle
// aynı biçimde çalışır. Yıllık izin hakkı sunucudaki kuralın aynısıyla hesaplanır (4857 s. Kanun md. 53).
import { useSyncExternalStore } from 'react';
import { LIVE, request } from './api';
import { isoDate, shiftDate } from './dates';
import { employees as mockEmployees } from './mock';

export const STATUS = {
  pending: ['Onay bekliyor', 'warn'],
  approved: ['Onaylandı', 'ok'],
  rejected: ['Reddedildi', 'danger'],
  cancelled: ['İptal edildi', 'muted'],
};
export const fmtDays = (n) => `${String(Math.round(n * 10) / 10).replace('.', ',')} gün`;
const M = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const short = (d) => `${Number(d.slice(8))} ${M[Number(d.slice(5, 7)) - 1]}`;
/** "21 Ara – 25 Ara 2026" */
export const rangeText = (a, b) => (a === b ? `${short(a)} ${a.slice(0, 4)}` : `${short(a)}${a.slice(0, 4) !== b.slice(0, 4) ? ` ${a.slice(0, 4)}` : ''} – ${short(b)} ${b.slice(0, 4)}`);

// ------------------------------------------------------------------ Yasal hesap (sunucudakiyle aynı)
export function annualDaysFor(years, age) {
  if (years < 1) return 0;
  let d = years <= 5 ? 14 : years < 15 ? 20 : 26;
  if (age !== null && (age <= 18 || age >= 50)) d = Math.max(d, 20);
  return d;
}
const yearsBetween = (a, b) => Number(b.slice(0, 4)) - Number(a.slice(0, 4)) - (b.slice(5) < a.slice(5) ? 1 : 0);
const anniversary = (d, n) => {
  const y = Number(d.slice(0, 4)) + n;
  let md = d.slice(5);
  if (md === '02-29' && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0))) md = '02-28';
  return `${y}-${md}`;
};
export function entitlements(hire, birth, today) {
  if (!hire || hire > today) return [];
  const out = [];
  for (let n = 1; ; n++) {
    const date = anniversary(hire, n);
    if (date > today) break;
    out.push({ year: n, date, days: annualDaysFor(n, birth ? yearsBetween(birth, date) : null) });
  }
  return out;
}
function balanceOf(hire, birth, today, sums) {
  const earned = entitlements(hire, birth, today).reduce((a, e) => a + e.days, 0);
  const remaining = earned + sums.adjustments - sums.used;
  let next = null;
  if (hire) {
    const n = Math.max(1, yearsBetween(hire, today) + 1);
    const date = anniversary(hire, n);
    next = { year: n, date, days: annualDaysFor(n, birth ? yearsBetween(birth, date) : null) };
  }
  return {
    hire_date: hire || null, birth_date: birth || null,
    service_years: hire && hire <= today ? yearsBetween(hire, today) : 0,
    earned, adjustments: sums.adjustments, used: sums.used, pending: sums.pending, remaining, available: remaining - sums.pending, next,
  };
}

// Formda "kaç gün düşer" tahmini: hafta sonu ve tarihi sabit resmi tatiller (dini bayramlar sunucuda hesaplanır)
const FIXED = { '01-01': 1, '04-23': 1, '05-01': 1, '05-19': 1, '07-15': 1, '08-30': 1, '10-28': 0.5, '10-29': 1 };
export function estimateDays(from, to, counting = 'workdays', half = false) {
  if (!from || !to || to < from) return 0;
  let n = 0;
  for (let d = from; d <= to; d = shiftDate(d, 1)) {
    if (counting === 'calendar') { n++; continue; }
    const dow = new Date(`${d}T12:00:00`).getDay();
    if (dow === 0 || dow === 6) continue;
    const h = FIXED[d.slice(5)];
    n += h === 1 ? 0 : h === 0.5 ? 0.5 : 1;
  }
  return half && from === to ? Math.min(n, 0.5) : n;
}

// ------------------------------------------------------------------ API
export async function fetchTypes(all = false) {
  if (LIVE) return request(`/leaves/types${all ? '?all=1' : ''}`);
  return all ? P.types : P.types.filter((t) => t.active);
}
export async function updateType(id, patch) {
  if (LIVE) return request(`/leaves/types/${id}`, { method: 'PUT', body: patch });
  const t = P.types.find((x) => x.id === id);
  if (t.code === 'annual' && patch.active === false) throw new Error('Yıllık izin kapatılamaz (yasal hak)');
  Object.assign(t, patch, patch.active !== undefined && { active: patch.active ? 1 : 0 });
  bump();
  return t;
}

export async function fetchLeaves(q = {}) {
  if (LIVE) return request(`/leaves?${new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString()}`);
  return P.rows()
    .filter((r) => (!q.status || r.status === q.status) && (!q.employee_id || String(r.employee_id) === String(q.employee_id))
      && (!q.from || r.end_date >= q.from) && (!q.to || r.start_date <= q.to))
    .sort((a, b) => (b.status === 'pending') - (a.status === 'pending') || b.start_date.localeCompare(a.start_date));
}

/** İK çalışan adına izin girer (onaylı kaydedilir). */
export async function createLeave(body) {
  if (LIVE) { const r = await request('/leaves', { method: 'POST', body }); bump(); return r; }
  const type = P.types.find((t) => t.id === body.type_id);
  if (!type) throw new Error('İzin türünü seçin');
  const to = body.end_date || body.start_date;
  if (!body.start_date || to < body.start_date) throw new Error('Tarihleri kontrol edin');
  const days = estimateDays(body.start_date, to, type.counting, body.half_day);
  if (days <= 0) throw new Error('Seçilen günler çalışma günü değil (hafta sonu veya resmi tatil)');
  if (type.max_days && days > type.max_days) throw new Error(`${type.name} en fazla ${type.max_days} gün olabilir`);
  if (P.list.some((r) => String(r.employee_id) === String(body.employee_id) && ['pending', 'approved'].includes(r.status) && r.start_date <= to && r.end_date >= body.start_date)) {
    throw new Error('Bu tarihlerde zaten bir izin var');
  }
  const r = P.add({ employee_id: body.employee_id, type: type.code, from: body.start_date, to, half: !!body.half_day, note: body.note, status: 'approved', by: 'Barbah Yönetici' });
  bump();
  const b = previewBalance(body.employee_id);
  return { ...P.row(r), warning: type.uses_balance && b.remaining < 0 ? `Yıllık izin bakiyesi ${fmtDays(b.remaining)}e düştü (avans).` : undefined };
}

export async function decideLeave(id, decision, note) {
  if (LIVE) { const r = await request(`/leaves/${id}/decide`, { method: 'POST', body: { decision, note } }); bump(); return r; }
  const r = P.list.find((x) => x.id === id);
  if (decision === 'reject' && !note?.trim()) throw new Error('Reddetme nedenini yazın');
  if (r.status !== 'pending') throw new Error('Bu talep zaten sonuçlandı');
  Object.assign(r, { status: decision === 'approve' ? 'approved' : 'rejected', decision_note: note || null, decided_by_name: 'Barbah Yönetici', decided_at: Math.floor(Date.now() / 1000) });
  bump();
  return P.row(r);
}

export async function cancelLeave(id, note) {
  if (LIVE) { const r = await request(`/leaves/${id}/cancel`, { method: 'POST', body: { note } }); bump(); return r; }
  if (!note || note.trim().length < 3) throw new Error('İptal nedenini yazın');
  const r = P.list.find((x) => x.id === id);
  Object.assign(r, { status: 'cancelled', decision_note: note, decided_by_name: 'Barbah Yönetici' });
  bump();
  return P.row(r);
}

export async function fetchEmployeeLeaves(eid) {
  if (LIVE) return request(`/employees/${eid}/leaves`);
  return {
    today: isoDate(), balance: previewBalance(eid), can_manage: true,
    requests: (await fetchLeaves({ employee_id: eid })),
    adjustments: P.adj.filter((a) => String(a.employee_id) === String(eid)).sort((a, b) => b.created_at - a.created_at),
  };
}

export async function addAdjustment(eid, days, note) {
  if (LIVE) { const r = await request(`/employees/${eid}/leave-adjustments`, { method: 'POST', body: { days, note } }); bump(); return r; }
  if (!Number.isFinite(days) || days === 0 || Math.round(days * 2) !== days * 2) throw new Error('Gün sayısı yarım gün katı olmalı (ör. 3 veya -1,5)');
  if (!note || note.trim().length < 3) throw new Error('Açıklama yazın');
  P.adj.push({ id: 'adj' + Date.now(), employee_id: eid, days, note, created_at: Math.floor(Date.now() / 1000), created_by_name: 'Barbah Yönetici' });
  bump();
  return { balance: previewBalance(eid) };
}

// ------------------------------------------------------------------ Hastalık raporu belgeleri
const PREVIEW_FILE = 'Önizlemede dosya açılmaz. Canlıda rapor 5 dakika geçerli, yalnızca yetkili kişiye özel bir bağlantıyla açılır.';

/** Kısa ömürlü bağlantıyı yeni sekmede açar. Sekme tıklama anında açılır (açılır pencere engeline takılmasın). */
async function openLink(getUrl) {
  if (!LIVE) throw new Error(PREVIEW_FILE);
  const w = window.open('about:blank', '_blank');
  try {
    const { url } = await getUrl();
    if (w) w.location.href = url; else window.location.href = url;
  } catch (x) { w?.close(); throw x; }
}
export const openReport = (id) => openLink(() => request(`/leaves/${id}/report/link`));

/** İK / onaylayan: izne rapor belgesi ekler ya da değiştirir. */
export async function attachReport(id, file, institution) {
  if (file.size > 10 * 1024 * 1024) throw new Error('Dosya en fazla 10 MB olabilir.');
  if (LIVE) {
    const form = new FormData();
    form.append('file', file, file.name);
    if (institution) form.append('institution', institution);
    const r = await request(`/leaves/${id}/report`, { method: 'POST', form });
    bump();
    return r;
  }
  const r = P.list.find((x) => x.id === id);
  Object.assign(r, { report_id: 'rf' + Date.now(), report_name: file.name, report_type: file.type, report_size: file.size, report_institution: institution || r.report_institution || null, report_uploaded_at: Math.floor(Date.now() / 1000) });
  bump();
  return P.row(r);
}

/** Raporlar → Hastalık raporları (yalnızca İK / yönetici) */
export async function fetchSickReport(month) {
  if (LIVE) return request(`/reports/sick?month=${month}`);
  const [y, m] = month.split('-').map(Number);
  const from = `${month}-01`, to = isoDate(new Date(y, m, 0));
  const rows = P.rows().filter((r) => ['approved', 'pending', 'rejected'].includes(r.status) && r.start_date <= to && r.end_date >= from && (r.type_code === 'sick' || r.report_id))
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  return {
    month, from, to, rows,
    totals: {
      reports: rows.length, approved: rows.filter((r) => r.status === 'approved').length, pending: rows.filter((r) => r.status === 'pending').length,
      missing_file: rows.filter((r) => !r.report_id && r.status !== 'rejected').length,
      days: rows.filter((r) => r.status === 'approved').reduce((a, r) => a + r.days, 0),
    },
  };
}
/** Ayın onaylı raporları tek ZIP (+ liste.csv) */
export const downloadSickZip = (month) => openLink(() => request('/reports/sick/link', { method: 'POST', body: { month } }));

// Raporlar
export async function fetchEmployeeReport() {
  if (LIVE) return request('/reports/employees');
  const today = isoDate();
  return {
    today,
    rows: mockEmployees.map((e) => {
      const [first_name, ...rest] = e.name.split(' ');
      const p = PEOPLE[e.id] ?? {};
      return {
        id: e.id, first_name, last_name: rest.join(' '), email: e.email, phone: e.phone, title: e.title, status: e.status === 'passive' ? 'passive' : 'active',
        hire_date: e.startISO || null, birth_date: p.birth ?? null, employment_type: p.type ?? 'belirsiz_sureli', contract_end_date: p.end ?? null,
        work_mode: p.mode ?? 'ofis', termination_date: null, termination_reason: null, department_name: e.department, workplace_name: e.office,
        manager_name: e.manager !== '—' ? e.manager : null, role: e.role, has_account: e.status !== 'invited',
        annual_remaining: previewBalance(e.id).remaining,
      };
    }),
  };
}
export async function fetchLeaveReport(from, to) {
  if (LIVE) return request(`/reports/leaves?from=${from}&to=${to}`);
  const rows = (await fetchLeaves({ from, to })).filter((r) => r.status === 'approved' || r.status === 'pending').map((r) => {
    const a = r.start_date < from ? from : r.start_date, b = r.end_date > to ? to : r.end_date;
    const t = P.types.find((x) => x.id === r.type_id);
    return { ...r, counting: t.counting, days_in_range: a === r.start_date && b === r.end_date ? r.days : estimateDays(a, b, t.counting, !!r.half_day) };
  }).sort((x, y) => x.start_date.localeCompare(y.start_date));
  return { from, to, types: P.types, rows };
}
export async function fetchBalanceReport() {
  if (LIVE) return request('/reports/leave-balances');
  return {
    today: isoDate(),
    rows: mockEmployees.filter((e) => e.status !== 'passive').map((e) => {
      const [first_name, ...rest] = e.name.split(' ');
      return { id: e.id, first_name, last_name: rest.join(' '), title: e.title, department_name: e.department, ...previewBalance(e.id) };
    }),
  };
}

// Değişiklikleri dinleyen ekranlar (bekleyen sayısı, profil bakiyesi) yeniden yüklensin
let version = 0;
const subs = new Set();
const bump = () => { version++; subs.forEach((l) => l()); };
export const useLeavesVersion = () => useSyncExternalStore((l) => { subs.add(l); return () => subs.delete(l); }, () => version);

// ------------------------------------------------------------------ Önizleme verisi
const PEOPLE = {
  0: { birth: '1975-06-01', mode: 'hibrit' },
  1: { birth: '1994-12-06', mode: 'hibrit' },
  2: { birth: '2001-03-22', type: 'belirli_sureli', end: '2027-09-30' },
  3: { birth: '1996-07-14', mode: 'uzaktan' },
  4: { birth: '1990-02-02', mode: 'saha' },
  5: { birth: '1999-11-30' },
  6: { birth: '1972-04-18' },
  7: { birth: '1998-08-08', mode: 'saha', type: 'belirli_sureli', end: '2027-04-06' },
};
const DEFAULT_TYPES = [
  ['annual', 'Yıllık izin', 1, 'workdays', 1, null], ['excuse', 'Mazeret izni', 1, 'workdays', 0, null],
  ['sick', 'Hastalık (rapor)', 0, 'calendar', 0, null], ['unpaid', 'Ücretsiz izin', 0, 'calendar', 0, null],
  ['marriage', 'Evlilik izni', 1, 'workdays', 0, 3], ['bereavement', 'Ölüm izni', 1, 'workdays', 0, 3],
  ['paternity', 'Babalık izni', 1, 'workdays', 0, 5], ['maternity', 'Doğum izni', 0, 'calendar', 0, 112],
];
const P = {
  types: DEFAULT_TYPES.map(([code, name, paid, counting, uses_balance, max_days], i) => ({ id: `t-${code}`, code, name, paid, counting, uses_balance, max_days, active: 1, sort: i })),
  list: [],
  adj: [],
  n: 0,
  add({ employee_id, type, from, to, half = false, note = null, status, by = null, decisionNote = null }) {
    const t = this.types.find((x) => x.code === type);
    const r = {
      id: `lv${++this.n}`, employee_id, type_id: t.id, start_date: from, end_date: to, half_day: half ? 1 : 0,
      days: estimateDays(from, to, t.counting, half), note, status, decision_note: decisionNote,
      created_at: Math.floor(new Date(`${from}T09:00:00`).getTime() / 1000) - 86400 * 9,
      decided_at: status === 'pending' ? null : Math.floor(new Date(`${from}T09:00:00`).getTime() / 1000) - 86400 * 7,
      decided_by_name: status === 'pending' ? null : by,
    };
    this.list.push(r);
    return r;
  },
  row(r) {
    const t = this.types.find((x) => x.id === r.type_id);
    const e = mockEmployees.find((x) => String(x.id) === String(r.employee_id));
    const [first_name, ...rest] = e.name.split(' ');
    return {
      ...r, type_code: t.code, type_name: t.name, paid: t.paid, uses_balance: t.uses_balance,
      first_name, last_name: rest.join(' '), title: e.title, department_name: e.department,
      can_decide: r.status === 'pending',
    };
  },
  rows() { return this.list.map((r) => this.row(r)); },
};
function previewBalance(eid) {
  const e = mockEmployees.find((x) => String(x.id) === String(eid));
  const sums = { used: 0, pending: 0, adjustments: 0 };
  for (const r of P.list) {
    if (String(r.employee_id) !== String(eid) || r.type_id !== 't-annual') continue;
    if (r.status === 'approved') sums.used += r.days;
    if (r.status === 'pending') sums.pending += r.days;
  }
  for (const a of P.adj) if (String(a.employee_id) === String(eid)) sums.adjustments += a.days;
  return balanceOf(e?.startISO, e?.birthISO || PEOPLE[e?.id]?.birth, isoDate(), sums);
}

// Bugüne göre örnek kayıtlar: geçmişte kullanılmış izinler, şu an izinde olan biri, onay bekleyen talepler
if (!LIVE) {
  const t = isoDate();
  const d = (n) => shiftDate(t, n);
  const nextMon = (n) => { const x = new Date(`${t}T12:00:00`); x.setDate(x.getDate() + ((8 - x.getDay()) % 7 || 7) + n); return isoDate(x); };
  P.add({ employee_id: 0, type: 'annual', from: '2026-07-13', to: '2026-07-24', status: 'approved', by: 'Selin Arslan' });
  P.add({ employee_id: 1, type: 'annual', from: '2026-08-11', to: '2026-08-21', status: 'approved', by: 'Barbah Yönetici' });
  P.add({ employee_id: 1, type: 'excuse', from: '2026-10-02', to: '2026-10-02', half: true, status: 'approved', by: 'Barbah Yönetici', note: 'Veli toplantısı' });
  P.add({ employee_id: 1, type: 'annual', from: nextMon(14), to: nextMon(18), status: 'pending', note: 'Yılbaşı tatili' });
  P.add({ employee_id: 3, type: 'annual', from: '2026-09-07', to: '2026-09-11', status: 'approved', by: 'Ayşe Çelik' });
  P.add({ employee_id: 3, type: 'excuse', from: nextMon(2), to: nextMon(2), status: 'pending', note: 'Taşınma' });
  Object.assign(P.add({ employee_id: 4, type: 'sick', from: d(-9), to: d(-7), status: 'approved', by: 'Selin Arslan', note: 'Doktor raporu' }),
    { report_id: 'rf1', report_name: 'rapor.pdf', report_type: 'application/pdf', report_size: 184000, report_institution: 'Aile sağlığı merkezi' });
  Object.assign(P.add({ employee_id: 5, type: 'sick', from: d(-1), to: d(0), status: 'pending', note: 'Grip' }),
    { report_id: 'rf2', report_name: 'rapor.jpg', report_type: 'image/jpeg', report_size: 912000, report_institution: 'Devlet hastanesi' });
  P.add({ employee_id: 3, type: 'sick', from: d(-20), to: d(-20), status: 'approved', by: 'Ayşe Çelik' });
  P.add({ employee_id: 4, type: 'annual', from: '2026-06-01', to: '2026-06-05', status: 'approved', by: 'Barbah Yönetici' });
  P.add({ employee_id: 6, type: 'annual', from: d(-1), to: d(3), status: 'approved', by: 'Barbah Yönetici' });
  P.add({ employee_id: 6, type: 'annual', from: '2026-04-20', to: '2026-04-24', status: 'approved', by: 'Barbah Yönetici' });
  P.add({ employee_id: 7, type: 'unpaid', from: '2026-11-16', to: '2026-11-18', status: 'approved', by: 'Selin Arslan' });
  P.add({ employee_id: 7, type: 'annual', from: '2026-10-19', to: '2026-10-23', status: 'rejected', by: 'Barbah Yönetici', decisionNote: 'Saha dönemi; Kasım sonu uygun' });
  P.add({ employee_id: 2, type: 'excuse', from: nextMon(7), to: nextMon(7), status: 'pending', note: 'Sınav' });
  P.adj.push({ id: 'adj1', employee_id: 0, days: 4, note: "2025'ten devreden yıllık izin", created_at: Math.floor(new Date('2026-01-05T10:00:00').getTime() / 1000), created_by_name: 'Selin Arslan' });
  P.adj.push({ id: 'adj2', employee_id: 7, days: 3, note: 'Avans izin (ilk yıl)', created_at: Math.floor(new Date('2026-10-01T10:00:00').getTime() / 1000), created_by_name: 'Selin Arslan' });
}

/** Önizlemede günlük ekran ve puantaj için: o gün onaylı izni var mı? */
export function previewLeaveOn(eid, date) {
  const r = P.list.find((x) => String(x.employee_id) === String(eid) && x.status === 'approved' && x.start_date <= date && x.end_date >= date);
  if (!r) return null;
  const t = P.types.find((x) => x.id === r.type_id);
  return { code: t.code, name: t.name, paid: !!t.paid, half: !!r.half_day, counting: t.counting };
}
