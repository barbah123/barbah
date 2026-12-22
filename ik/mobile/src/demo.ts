// Demo API: sunucu olmadan, telefonda/tarayıcıda örnek verilerle gezilebilen önizleme.
// Gerçek API ile aynı imzaya sahiptir (bkz. api.ts → `api`). Veriler bellekte tutulur.
import { matchesQuery } from './text';
import type {
  AttendanceEvent, Daily, MonthSheet, LeaveRequest, LeaveStatus, LeaveType, NewLeave, LeaveBalance, Signoff, SignoffStatus, EmployeeDocument, DocumentUpload, PickedFile, SickReportInput, DailyRow, Day, Department, Device, Employee, EmployeeDetail, Highlights, Invite, Me,
  PunchInput, PunchSkipped, Correction, NewCorrection, Role, TenantSettings, Today, Workplace, PersonalProfile, EducationInput, Education,
} from './api';
import { completion, eduSummary, isEmail, isPhone, mask, normIban, SECRET, validIban, validTCKN } from './personal';
import { defaultDemoKvkk } from './demoText';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (date: string, h: number, m: number) => {
  const [y, mo, d] = date.split('-').map(Number);
  return Math.floor(new Date(y, mo - 1, d, h, m).getTime() / 1000);
};
const nowS = () => Math.floor(Date.now() / 1000);
const fail = (status: number, message: string) => Object.assign(new Error(message), { status });
const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 180));
let seq = 1000;
const id = () => `d${++seq}`;

const DEPTS: Department[] = [
  { id: 'dep-urun', name: 'Ürün', employee_count: 0 },
  { id: 'dep-yaz', name: 'Yazılım', employee_count: 0 },
  { id: 'dep-sat', name: 'Satış', employee_count: 0 },
  { id: 'dep-ik', name: 'İK', employee_count: 0 },
];

type Emp = EmployeeDetail & { arrive: number; leave: number };
const mk = (eid: string, first: string, last: string, title: string, dep: string, role: Role | null, arrive: number, leave: number): Emp => ({
  id: eid, first_name: first, last_name: last, title, department_id: dep,
  department_name: DEPTS.find((d) => d.id === dep)!.name, status: 'active', role,
  email: `${first.toLocaleLowerCase('tr').replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[c]!)}@arita.com.tr`,
  phone: '+90 5xx xxx xx xx', hire_date: '2024-03-14', manager_name: role === 'admin' ? null : 'Barbah Yönetici',
  workplace_name: 'Merkez Ofis', login_email: role ? 'x' : null, termination_date: null,
  has_account: role ? 1 : 0, invite_pending: role ? 0 : 1, arrive, leave,
});

const emps: Emp[] = [
  mk('e-barbah', 'Barbah', 'Yönetici', 'Genel Müdür', 'dep-ik', 'admin', 8 * 60 + 40, 18 * 60 + 30),
  mk('e-ayse', 'Ayşe', 'Çelik', 'Ürün Yöneticisi', 'dep-urun', 'manager', 8 * 60 + 52, 18 * 60 + 5),
  mk('e-can', 'Can', 'Öztürk', 'Yazılım Geliştirici', 'dep-yaz', 'employee', 9 * 60 + 3, 18 * 60 + 15),
  mk('e-elif', 'Elif', 'Kaya', 'Yazılım Geliştirici', 'dep-yaz', 'employee', 9 * 60 + 25, 18 * 60 + 40),
  mk('e-mert', 'Mert', 'Demir', 'Satış Uzmanı', 'dep-sat', 'employee', 8 * 60 + 47, 17 * 60 + 58),
  mk('e-zeynep', 'Zeynep', 'Tekin', 'Satış Uzmanı', 'dep-sat', null, 8 * 60 + 58, 18 * 60 + 2),
  mk('e-selin', 'Selin', 'Arslan', 'İK Uzmanı', 'dep-ik', 'hr', 8 * 60 + 55, 18 * 60),
];
emps[0].hire_date = '2019-02-01';
for (const d of DEPTS) d.employee_count = emps.filter((e) => e.department_id === d.id).length;

const tenant: TenantSettings = {
  id: 't-arita', name: 'Arita', timezone: 'Europe/Istanbul', workdays: [1, 2, 3, 4, 5],
  work_start: '09:00', work_end: '18:00', late_tolerance_min: 10,
  morning_reminder_enabled: true, morning_reminder_time: '08:45',
  evening_reminder_enabled: true, evening_reminder_time: '18:00', auto_attendance_enabled: true,
  kvkk_version: 1, kvkk_custom: false, plan: 'trial', plan_name: 'Deneme (30 gün)',
  subscription_status: 'trialing', seat_limit: 25, active_employees: emps.length,
  trial_ends_at: nowS() + 24 * 86400, current_period_end: null,
};

const workplace: Workplace = {
  id: 'wp-1', name: 'Merkez Ofis', address: 'Kadıköy, İstanbul', lat: 40.990321, lng: 29.028812,
  radius_m: 150, allowed_ips: ['85.105.12.34'], wifi_bssids: ['a4:2b:b0:11:22:33', 'a4:2b:b0:11:22:34'],
  require_device_binding: true,
};

const okSignals = { ip_match: true, bssid_match: true, gps: { distance_m: 22, accuracy_m: 12, within: true }, device: 'approved', mocked: false };
const ev = (employee_id: string, type: 'in' | 'out', ts: number, extra: Partial<AttendanceEvent> = {}): AttendanceEvent => ({
  id: id(), employee_id, type, ts, status: 'accepted', source: 'app', reasons: [], reason_labels: [],
  signals: okSignals, note: null, ...extra,
});

// Son 30 günün kayıtları (hafta içi), bugün dahil — bugün bazıları içeride, biri gelmedi, biri geç.
const events: AttendanceEvent[] = [];
const today = iso(new Date());
const missedDay = (() => { let n = 0; for (let i = 1; i < 10; i++) { const d = new Date(); d.setDate(d.getDate() - i); if (d.getDay() % 6 !== 0 && ++n === 2) return i; } return 2; })();
const minNow = new Date().getHours() * 60 + new Date().getMinutes();
for (let i = 45; i >= 0; i--) {
  const d = new Date();
  d.setDate(d.getDate() - i);
  if (d.getDay() === 0 || d.getDay() === 6) continue;
  const date = iso(d);
  emps.forEach((e, k) => {
    if (e.id === 'e-barbah' && i === 0) return; // kullanıcının kendisi bugün henüz giriş yapmadı
    if (i === 0 && e.id === 'e-mert') return; // bugün gelmedi
    if ((i + k) % 11 === 0) return; // ara sıra izin/devamsızlık
    const jitter = ((i * 7 + k * 13) % 15) - 6;
    const arrive = e.arrive + jitter + (i === 0 && e.id === 'e-elif' ? 20 : 0);
    if (i === 0 && arrive > minNow) return;
    const auto = (i + k) % 3 !== 0; // önizleme: kayıtların çoğu otomatik (bölge izleme) alınmış
    events.push(ev(e.id, 'in', at(date, Math.floor(arrive / 60), arrive % 60), { auto }));
    // Öğle arası: bazı günler işyerinden çıkıp dönmüş (ara çıkış kaydedilir, süre ilk giriş → son çıkış)
    if (auto && (i + k) % 4 === 0 && (i > 0 || minNow > 13 * 60 + 40)) {
      events.push(ev(e.id, 'out', at(date, 12, 35), { auto }), ev(e.id, 'in', at(date, 13, 30), { auto }));
    }
    const leave = e.leave - jitter;
    // Barbah ve Can'ın 2 iş günü önceki çıkışı eksik: ana sayfada "düzeltme iste" uyarısı görünsün
    if ((e.id === 'e-barbah' || e.id === 'e-can') && i === missedDay) return;
    if (i > 0 || leave < minNow) events.push(ev(e.id, 'out', at(date, Math.floor(leave / 60), leave % 60), { auto }));
  });
}
// Onay bekleyen iki kayıt
const can = events.filter((x) => x.employee_id === 'e-can').pop();
if (can) Object.assign(can, {
  status: 'flagged', reasons: ['konum_dogrulanamadi'], reason_labels: ['Şirket ağı / konumu doğrulanamadı'],
  signals: { ip_match: false, bssid_match: false, gps: { distance_m: 2350, accuracy_m: 18, within: false }, device: 'approved', mocked: false },
});
const elif = events.filter((x) => x.employee_id === 'e-elif').pop();
if (elif) Object.assign(elif, {
  status: 'flagged', reasons: ['cihaz_onaysiz'], reason_labels: ['Cihaz onaylı değil'],
  signals: { ...okSignals, device: 'pending' },
});

const devices: Device[] = [
  { id: 'dev-1', employee_id: 'e-mert', employee_name: 'Mert Demir', platform: 'ios', model: 'Apple iPhone 16', status: 'pending', created_at: nowS() - 3 * 3600 },
];

const valid = (x: AttendanceEvent) => x.status === 'accepted' || x.status === 'approved';

function buildDay(eid: string, date: string, withEvents: boolean): Day {
  const s = at(date, 0, 0), e = s + 86400;
  const mine = events.filter((x) => x.employee_id === eid && x.ts >= s && x.ts < e).sort((a, b) => a.ts - b.ts);
  // Sunucuyla aynı kural: süre = günün ilk girişi → son çıkışı (ara çıkışlar düşülmez)
  const v = mine.filter(valid);
  const first = v.find((x) => x.type === 'in')?.ts ?? null;
  const last = first === null ? null : [...v].reverse().find((x) => x.type === 'out' && x.ts > first)?.ts ?? null;
  const inside = first !== null && v[v.length - 1].type === 'in';
  const ongoing = inside && date === today;
  const worked = first === null ? 0 : ongoing ? nowS() - first : last ? last - first : 0;
  const open = inside ? first : null;
  const dow = new Date(s * 1000).getDay();
  const weekend = dow === 0 || dow === 6;
  const firstMin = first ? new Date(first * 1000).getHours() * 60 + new Date(first * 1000).getMinutes() : 0;
  return {
    date, kind: weekend ? 'weekend' : 'workday', holiday_name: null,
    late_minutes: first && !weekend && firstMin > 9 * 60 + tenant.late_tolerance_min ? firstMin - 9 * 60 : 0,
    first_in: first, last_out: last, worked_seconds: worked, open: ongoing,
    missing_out: open !== null && !ongoing, flagged: mine.filter((x) => x.status === 'flagged').length,
    events: withEvents ? mine : [],
  };
}

// ── İzinler (önizleme: bellekte) ──────────────────────────────────────────
const LEAVE_TYPES: LeaveType[] = ([
  ['annual', 'Yıllık izin', 1, 'workdays', 1, null], ['excuse', 'Mazeret izni', 1, 'workdays', 0, null],
  ['sick', 'Hastalık (rapor)', 0, 'calendar', 0, null], ['unpaid', 'Ücretsiz izin', 0, 'calendar', 0, null],
  ['marriage', 'Evlilik izni', 1, 'workdays', 0, 3], ['bereavement', 'Ölüm izni', 1, 'workdays', 0, 3],
  ['paternity', 'Babalık izni', 1, 'workdays', 0, 5], ['maternity', 'Doğum izni', 0, 'calendar', 0, 112],
] as const).map(([code, name, paid, counting, uses_balance, max_days], i) => ({
  id: 'lt-' + code, code, name, paid, counting, uses_balance, max_days, active: 1, sort: i,
}));
const TEAM: Record<string, string[]> = { 'e-ayse': ['e-can', 'e-elif'] };
const addD = (date: string, n: number) => { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); };
/** Hafta içi bir güne denk getir (ileri doğru) */
const weekday = (date: string) => { let d = date; while ([0, 6].includes(new Date(`${d}T12:00:00`).getDay())) d = addD(d, 1); return d; };
function countLeaveDays(from: string, to: string, counting: string, half: boolean) {
  let n = 0;
  for (let d = from; d <= to; d = addD(d, 1)) n += counting === 'calendar' || ![0, 6].includes(new Date(`${d}T12:00:00`).getDay()) ? 1 : 0;
  return half && from === to ? Math.min(n, 0.5) : n;
}
const leaves: (LeaveRequest & { counting: string; uses_balance: number })[] = [];
function addLeave(eid: string, code: string, from: string, to: string, status: LeaveStatus, extra: Partial<LeaveRequest> = {}) {
  const t = LEAVE_TYPES.find((x) => x.code === code)!;
  const e = emps.find((x) => x.id === eid)!;
  const r = {
    id: id(), employee_id: eid, type_id: t.id, type_code: t.code, type_name: t.name, start_date: from, end_date: to,
    half_day: extra.half_day ?? 0, days: countLeaveDays(from, to, t.counting, !!extra.half_day), note: null, status,
    decision_note: null, decided_by_name: status === 'approved' || status === 'rejected' ? 'Barbah Yönetici' : null,
    created_at: nowS() - 5 * 86400, first_name: e.first_name, last_name: e.last_name, title: e.title,
    department_name: e.department_name, counting: t.counting, uses_balance: t.uses_balance, ...extra,
  };
  leaves.push(r);
  return r;
}
{
  const p1 = weekday(addD(today, -40));
  addLeave('e-barbah', 'annual', p1, addD(p1, 2), 'approved', { note: 'Aile ziyareti' });
  const f1 = weekday(addD(today, 30));
  addLeave('e-barbah', 'annual', f1, addD(f1, 1), 'approved');
  addLeave('e-barbah', 'excuse', weekday(addD(today, -12)), weekday(addD(today, -12)), 'rejected', { decision_note: 'O gün müşteri toplantısı var', decided_by_name: 'Selin Arslan' });
  const c1 = weekday(addD(today, -25));
  addLeave('e-can', 'annual', c1, c1, 'approved');
  const c2 = weekday(addD(today, 14));
  addLeave('e-can', 'annual', c2, addD(c2, 2), 'pending', { note: 'Memlekete gideceğim' });
  const el = weekday(addD(today, 7));
  addLeave('e-elif', 'excuse', el, el, 'pending', { half_day: 1, days: 0.5, note: 'Öğleden sonra doktor randevusu' });
  addLeave('e-mert', 'sick', weekday(addD(today, -9)), addD(weekday(addD(today, -9)), 1), 'approved', {
    note: 'Doktor raporu', report_id: 'rf-1', report_name: 'rapor.pdf', report_type: 'application/pdf', report_size: 184_000,
    report_institution: 'Aile sağlığı merkezi', report_uploaded_at: nowS() - 9 * 86400,
  });
  const sk = addD(today, -1);
  addLeave('e-elif', 'sick', sk, addD(sk, 1), 'pending', {
    report_id: 'rf-2', report_name: 'rapor.jpg', report_type: 'image/jpeg', report_size: 912_000,
    report_institution: 'Devlet hastanesi', report_uploaded_at: nowS() - 3600, created_at: nowS() - 3600,
  });
}
const ageAt = (birth: string | null | undefined, date: string) => {
  if (!birth) return null;
  let y = Number(date.slice(0, 4)) - Number(birth.slice(0, 4));
  if (date.slice(5) < birth.slice(5)) y--;
  return y;
};
const annualFor = (n: number, age: number | null) => {
  let d = n <= 5 ? 14 : n < 15 ? 20 : 26;
  if (age !== null && (age <= 18 || age >= 50)) d = Math.max(d, 20);
  return d;
};
function balanceFor(eid: string): LeaveBalance {
  const e = emps.find((x) => x.id === eid)!;
  const hire = e.hire_date ?? null, birth = (e as any).birth_date ?? null;
  let earned = 0, n = 1, service = 0, next: LeaveBalance['next'] = null;
  if (hire) {
    for (; ; n++) {
      const date = `${Number(hire.slice(0, 4)) + n}${hire.slice(4)}`;
      if (date > today) { next = { year: n, date, days: annualFor(n, ageAt(birth, date)) }; break; }
      earned += annualFor(n, ageAt(birth, date)); service = n;
    }
  }
  const mine = leaves.filter((l) => l.employee_id === eid && l.uses_balance);
  const used = mine.filter((l) => l.status === 'approved').reduce((a, l) => a + l.days, 0);
  const pending = mine.filter((l) => l.status === 'pending').reduce((a, l) => a + l.days, 0);
  return { hire_date: hire, birth_date: birth, service_years: service, earned, adjustments: 0, used, pending,
    remaining: earned - used, available: earned - used - pending, next };
}
function leaveOn(eid: string, date: string) {
  const dow = new Date(`${date}T12:00:00`).getDay();
  const l = leaves.find((x) => x.employee_id === eid && x.status === 'approved' && x.start_date <= date && x.end_date >= date
    && (x.counting === 'calendar' || (dow !== 0 && dow !== 6)));
  return l ? { code: l.type_code, name: l.type_name, paid: !!LEAVE_TYPES.find((t) => t.id === l.type_id)?.paid, half: !!l.half_day } : null;
}
const reportOf = (file: PickedFile, institution?: string) => ({
  report_id: id(), report_name: file.name, report_type: file.mimeType ?? 'application/pdf', report_size: (file.file as any)?.size ?? 250_000,
  report_institution: institution?.trim() || null, report_uploaded_at: nowS(),
});
const publicLeave = ({ counting: _c, uses_balance: _u, ...r }: (typeof leaves)[number]) => r as LeaveRequest;
function canDecideLeave(eid: string) {
  const r = emps.find((x) => x.id === me())?.role;
  if (eid === me()) return false;
  if (r === 'admin' || r === 'hr') return true;
  return r === 'manager' && (TEAM[me()] ?? []).includes(eid);
}
function validateLeave(eid: string, b: NewLeave) {
  const t = LEAVE_TYPES.find((x) => x.id === b.type_id);
  if (!t) throw fail(400, 'İzin türünü seçin');
  const from = b.start_date, to = b.end_date || b.start_date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw fail(400, 'Başlangıç ve bitiş tarihi YYYY-AA-GG olmalı');
  if (to < from) throw fail(400, 'Bitiş tarihi başlangıçtan önce olamaz');
  const half = !!b.half_day && from === to;
  const days = countLeaveDays(from, to, t.counting, half);
  if (days <= 0) throw fail(400, 'Seçilen günler çalışma günü değil (hafta sonu veya resmi tatil)');
  if (t.max_days && days > t.max_days) throw fail(400, `${t.name} en fazla ${t.max_days} gün olabilir`);
  const clash = leaves.find((x) => x.employee_id === eid && (x.status === 'pending' || x.status === 'approved') && x.start_date <= to && x.end_date >= from);
  if (clash) throw fail(409, 'Bu tarihlerde zaten bir izin var');
  return { t, from, to, half, days };
}

// Aylık puantaj onayları (önizleme: bellekte)
const signoffs: (Signoff & { eid: string; month: string })[] = [];
const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
function monthSheet(eid: string, month: string): MonthSheet {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  const days = Array.from({ length: last }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    const { open: _o, events: evs, ...d } = buildDay(eid, date, true);
    return { ...d, future: date > today, leave: leaveOn(eid, date), events: evs.map((e) => ({ id: e.id, type: e.type, ts: e.ts, status: e.status, source: e.source, reason_labels: e.reason_labels })) };
  });
  const past = days.filter((d) => !d.future);
  const working = past.filter((d) => d.kind === 'workday' || d.kind === 'half_day');
  const hash = String(days.reduce((h, d) => (h * 31 + (d.first_in ?? 0) + (d.last_out ?? 0) + d.flagged) % 1e12, 7));
  const mine = signoffs.filter((x) => x.eid === eid && x.month === month).reverse();
  const latest = mine[0] ?? null;
  const due = today >= `${month}-${String(last).padStart(2, '0')}`;
  const status: SignoffStatus = !latest ? (due ? 'pending' : 'not_due')
    : latest.decision === 'approved' ? (latest.hash === hash ? 'approved' : 'changed')
    : latest.hash !== hash || latest.resolved_at ? 'answered' : 'disputed';
  return {
    month, month_name: `${MONTHS_TR[m - 1]} ${y}`, from: `${month}-01`, to: `${month}-${last}`, today, due, hash, status,
    signoff: latest, history: mine,
    totals: {
      workdays: working.length, days_present: past.filter((d) => d.first_in).length,
      days_absent: working.filter((d) => !d.first_in && !d.flagged && !d.leave).length,
      days_leave: working.filter((d) => d.leave && !d.first_in).length,
      worked_seconds: past.reduce((a, d) => a + d.worked_seconds, 0),
      late_days: past.filter((d) => d.late_minutes > 0).length, late_minutes: past.reduce((a, d) => a + d.late_minutes, 0),
      missing_out: past.filter((d) => d.missing_out).length, flagged: past.reduce((a, d) => a + d.flagged, 0),
    },
    days,
  };
}

// Yalnızca bugünün kayıtları: dün çıkışsız kalan giriş bugüne taşınmaz
const lastValid = (eid: string) => events.filter((x) => x.employee_id === eid && valid(x) && x.ts >= at(today, 0, 0)).sort((a, b) => b.ts - a.ts)[0];
const corrections: Correction[] = [];
/** Sunucudaki kuralın aynısı: çalışan düzeltemez, müdür kendi kaydını düzeltemez */
function requireFixer(eid: string) {
  const u = emps.find((x) => x.id === me())!;
  const role = u.role ?? 'employee';
  if (role === 'employee' || (eid === u.id && role !== 'admin')) throw fail(403, 'Bu kaydı düzeltme yetkiniz yok');
}
const name = (eid: string) => { const e = emps.find((x) => x.id === eid)!; return `${e.first_name} ${e.last_name}`; };

let session: string | null = null;  // employee id

// Vize belgeleri (yalnızca bilgileri; önizlemede dosya içeriği tutulmaz)
const isoIn = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const docs: (EmployeeDocument & { employee_id: string })[] = [
  { id: 'doc-1', employee_id: 'e-barbah', category: 'visa', title: 'ABD B1/B2 vizesi', country: 'ABD', valid_until: isoIn(17), file_name: 'abd-vize.pdf',
    content_type: 'application/pdf', size: 412_000, created_at: nowS() - 40 * 86400, first_downloaded_at: nowS() - 39 * 86400, download_count: 2, uploaded_by_name: 'Selin Arslan' },
  { id: 'doc-2', employee_id: 'e-barbah', category: 'visa', title: 'Schengen vizesi', country: 'Almanya', valid_until: isoIn(210), file_name: 'schengen.pdf',
    content_type: 'application/pdf', size: 655_000, created_at: nowS() - 2 * 86400, first_downloaded_at: null, download_count: 0, uploaded_by_name: 'Selin Arslan' },
  { id: 'doc-3', employee_id: 'e-can', category: 'visa', title: 'Schengen vizesi', country: 'Hollanda', valid_until: isoIn(95), file_name: 'schengen-nl.jpg',
    content_type: 'image/jpeg', size: 1_830_000, created_at: nowS() - 12 * 86400, first_downloaded_at: nowS() - 11 * 86400, download_count: 1, uploaded_by_name: 'Barbah Yönetici' },
  { id: 'doc-4', employee_id: 'e-elif', category: 'visa', title: 'İngiltere vizesi', country: 'Birleşik Krallık', valid_until: isoIn(-20), file_name: 'uk-vize.pdf',
    content_type: 'application/pdf', size: 380_000, created_at: nowS() - 200 * 86400, first_downloaded_at: null, download_count: 0, uploaded_by_name: 'Selin Arslan' },
];
const strip = ({ employee_id: _e, ...d }: (typeof docs)[number]) => d as EmployeeDocument;
const requireHR = () => { const r = emps.find((x) => x.id === me())?.role; if (r !== 'admin' && r !== 'hr') throw fail(403, 'Bu işlem için yetkiniz yok'); };
let consented = new Set<string>();
const code = () => Array.from({ length: 10 }, () => '23456789ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 31)]).join('').replace(/^(.{4})(.{4})/, '$1-$2-');
const invite = (eid: string): Invite => {
  const c = code();
  return {
    code: c, expires_at: nowS() + 7 * 86400,
    share_text: `Merhaba ${emps.find((e) => e.id === eid)?.first_name}, Arita giriş-çıkış için Rita uygulamasına davet edildin.\n1) Rita'yı App Store / Google Play'den indir\n2) "Aktivasyon kodum var" seçeneğine dokun\n3) Kodun: ${c} (7 gün geçerli)`,
  };
};

function meFor(eid: string): Me {
  const e = emps.find((x) => x.id === eid)!;
  return {
    id: e.id, user_id: 'u-' + e.id, first_name: e.first_name, last_name: e.last_name, email: e.email, title: e.title,
    role: e.role ?? 'employee', company_name: tenant.name, department_name: e.department_name, workplace_id: workplace.id,
    workplace_name: workplace.name, login_email: e.email!, plan: tenant.plan, subscription_status: tenant.subscription_status,
    subscription_ok: true, trial_ends_at: tenant.trial_ends_at, kvkk_required: !consented.has(eid), is_platform_admin: false,
    permissions: e.role === 'admin' || e.role === 'hr' ? ['review', 'devices', 'report', 'employees', 'visa', 'settings', 'leaves']
      : e.role === 'manager' ? ['review', 'devices', 'leaves'] : [],
  };
}
const me = () => { if (!session) throw fail(401, 'Oturum gerekli'); return session; };


// ── Özlük bilgileri (kurgusal örnek değerler)
type Prof = { plain: Record<string, string | number | null>; secret: Record<string, string | null>; education: Education[]; birth_date: string | null };
const profiles: Record<string, Prof> = {
  'e-can': {
    birth_date: '1996-05-12',
    plain: { gender: 'erkek', nationality: 'Türkiye', military_status: 'tamamlandi', marital_status: 'bekar', children_count: 0,
      address_line1: 'Örnek Mah. Deneme Sok. No: 3', city: 'İstanbul', country: 'Türkiye', postal_code: '34000',
      personal_email: 'can@ornek.test', personal_phone: '+90 500 000 00 03', bank_name: 'Örnek Bank', account_type: 'maas' },
    secret: { national_id: '12345678950', disability: 'yok', iban: 'TR330006100519786457841326' },
    education: [{ id: 'ed-1', level: 'lisans', status: 'mezun', school: 'Deneme Teknik Üniversitesi', department: 'Bilgisayar Mühendisliği', start_year: 2014, end_year: 2019 }],
  },
};
const profOf = (eid: string): Prof => (profiles[eid] ??= { plain: {}, secret: {}, education: [], birth_date: null });
function profAccess(eid: string): PersonalProfile['access'] {
  const r = emps.find((x) => x.id === me())?.role;
  if (r === 'admin' || r === 'hr') return 'full';
  if (eid === me()) return 'self';
  if (r === 'manager') return 'limited';
  throw fail(403, 'Bu çalışanın kişisel bilgilerini görme yetkiniz yok');
}
const SELF_EDIT = ['address_line1', 'address_line2', 'city', 'country', 'postal_code', 'home_phone', 'personal_email', 'personal_phone',
  'emergency_name', 'emergency_phone', 'emergency_relation', 'bank_name', 'account_type', 'account_no', 'iban', 'marital_status', 'children_count'];
function profView(eid: string): PersonalProfile {
  const access = profAccess(eid);
  const p = profOf(eid);
  const e = emps.find((x) => x.id === eid)!;
  const secrets = Object.fromEntries(SECRET.map((f) => [f, mask(f, p.secret[f])]));
  if (access === 'limited') {
    const lim = Object.fromEntries(['personal_email', 'personal_phone', 'emergency_name', 'emergency_phone', 'emergency_relation'].map((k) => [k, p.plain[k] ?? null]));
    return { access, profile: lim, education: [], summary: null, completion: null, editable: [] };
  }
  const profile = { ...p.plain, ...secrets, birth_date: ((e as any).birth_date as string | undefined) ?? p.birth_date };
  return {
    access, profile, education: p.education, summary: eduSummary(p.education),
    completion: completion({ ...profile, hire_date: e.hire_date, phone: e.phone, department: e.department_id, education: p.education }),
    editable: access === 'full' ? ['*'] : SELF_EDIT,
  };
}
function profSave(eid: string, b: Record<string, unknown>) {
  const access = profAccess(eid);
  if (access === 'limited') throw fail(403, 'Kişisel bilgileri düzenleme yetkiniz yok');
  const bad = access === 'self' ? Object.keys(b).filter((k) => !SELF_EDIT.includes(k)) : [];
  if (bad.length) throw fail(403, `Bu alanları yalnızca İK değiştirebilir: ${bad.join(', ')}`);
  const p = profOf(eid);
  const nat = (b.nationality ?? p.plain.nationality ?? 'Türkiye') as string;
  if (b.national_id && nat === 'Türkiye' && !validTCKN(String(b.national_id))) throw fail(400, 'T.C. kimlik numarası geçerli değil');
  if (b.iban && !validIban(String(b.iban))) throw fail(400, 'IBAN geçerli değil (TR ile başlayan 26 karakter)');
  if (b.personal_email && !isEmail(String(b.personal_email))) throw fail(400, 'Kişisel e-posta geçerli değil');
  for (const k of ['home_phone', 'personal_phone', 'emergency_phone']) if (b[k] && !isPhone(String(b[k]))) throw fail(400, 'Telefon numarası geçerli değil');
  for (const [k, v] of Object.entries(b)) {
    const val = v === '' || v === undefined ? null : k === 'iban' ? normIban(String(v)) : k === 'children_count' && v !== null ? Number(v) : (v as string | null);
    if (k === 'birth_date') continue;
    if ((SECRET as readonly string[]).includes(k)) p.secret[k] = val as string | null;
    else p.plain[k] = val;
  }
  return profView(eid);
}
const eduEdit = (eid: string) => { if (profAccess(eid) !== 'full') throw fail(403, 'Eğitim bilgisini yalnızca İK düzenleyebilir'); return profOf(eid); };

export function createDemoApi() {
  return {
    auth: {
      async login(email: string, _password: string) {
        const e = emps.find((x) => x.email === email.trim().toLowerCase() && x.role);
        if (!e) throw fail(401, 'Demo: barbah@arita.com.tr (yönetici) veya ayse@arita.com.tr (müdür), can@arita.com.tr (çalışan) ile girin — parola fark etmez.');
        session = e.id;
        await wait(null);
      },
      async setup(_b: { company_name: string; first_name: string; last_name: string; email: string; password: string; accept_terms: boolean }) {
        session = 'e-barbah';
        await wait(null);
      },
      inviteInfo: async (_code: string) => wait({ company: 'Arita', first_name: 'Zeynep', last_name: 'Tekin', email: 'zeynep@arita.com.tr' as string | null, is_reset: false }),
      async acceptInvite(_b: { code: string; password: string; email?: string }) {
        const z = emps.find((x) => x.id === 'e-zeynep')!;
        z.role = 'employee'; z.has_account = 1; z.invite_pending = 0; z.login_email = z.email;
        session = z.id;
        await wait(null);
      },
      logout: async () => { session = null; },
      hasSession: async () => !!session,
    },
    me: async () => wait(meFor(me())),
    highlights: async (): Promise<Highlights> => {
      const p = (i: number) => { const e = emps[i % emps.length]; return { id: e.id, first_name: e.first_name, last_name: e.last_name, title: e.title, department_name: e.department_name }; };
      const md = (n: number) => { const d = new Date(Date.now() + n * 86400_000); return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
      const until = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);
      return wait({
        birthdays: [{ ...p(1), day: md(0), in_days: 0 }, { ...p(2), day: md(5), in_days: 5 }],
        anniversaries: [{ ...p(3), day: md(3), in_days: 3, years: 2 }],
        on_leave: [{ ...p(4), until, half_day: false, leave_name: null }],
      });
    },
    consent: {
      get: async () => wait({ version: 1, text: defaultDemoKvkk }),
      accept: async (_v: number) => { consented.add(me()); return wait({}); },
    },
    account: {
      changePassword: async (_a: string, b: string) => { if (b.length < 8) throw fail(400, 'Parola en az 8 karakter olmalı'); return wait({}); },
      delete: async (_p: string) => { session = null; return wait({}); },
      setPushToken: async (_t: string, _p: string) => wait({}),
      clearPushToken: async (_t?: string) => wait({}),
    },
    tenant: {
      get: async () => wait({ ...tenant }),
      update: async (b: Partial<TenantSettings>) => wait(Object.assign(tenant, b) && { ...tenant }),
      delete: async (_p: string, _n: string) => { throw fail(403, 'Demo şirket silinemez'); },
    },
    reports: {
      link: async (_m: string): Promise<{ url: string }> => { throw fail(400, 'Önizlemede Excel indirme kapalı'); },
      employeesLink: async (_s = false): Promise<{ url: string }> => { throw fail(400, 'Önizlemede Excel indirme kapalı'); },
    },
    timesheet: {
      mine: async (month?: string) => wait(monthSheet(me(), month ?? today.slice(0, 7))),
      async sign(b: { month: string; decision: 'approve' | 'dispute'; hash: string; note?: string }) {
        const sheet = monthSheet(me(), b.month);
        if (!sheet.due) throw fail(409, `${sheet.month_name} henüz bitmedi; ayın son gününden itibaren onaylanabilir`);
        if (b.hash !== sheet.hash) throw fail(409, 'Kayıtlar siz incelerken değişti. Lütfen sayfayı yenileyip tekrar kontrol edin.');
        if (b.decision === 'dispute' && (b.note ?? '').trim().length < 5) throw fail(400, 'İtiraz için neyin yanlış olduğunu kısaca yazın');
        signoffs.push({
          eid: me(), month: b.month, id: id(), decision: b.decision === 'approve' ? 'approved' : 'disputed', note: b.note?.trim() || null,
          hash: sheet.hash, created_at: nowS(), ip: '85.105.12.34', user_agent: 'Rita demo', resolved_at: null, resolution_note: null, resolved_by_name: null,
        });
        return wait(monthSheet(me(), b.month));
      },
    },
    leaves: {
      types: async () => wait(LEAVE_TYPES),
      mine: async () => wait({
        today, balance: balanceFor(me()), types: LEAVE_TYPES,
        requests: leaves.filter((l) => l.employee_id === me()).sort((a, b) => b.start_date.localeCompare(a.start_date)).map(publicLeave),
      }),
      preview: async (b: NewLeave) => {
        const v = validateLeave(me(), b);
        return wait({ days: v.days, available: v.t.uses_balance ? balanceFor(me()).available : null as number | null });
      },
      async create(b: NewLeave) {
        const v = validateLeave(me(), b);
        if (v.t.uses_balance && v.days > balanceFor(me()).available) {
          throw fail(409, `Yıllık izin bakiyeniz yetersiz: kullanılabilir ${balanceFor(me()).available} gün, talep ${v.days} gün. İK ile görüşün.`);
        }
        const r = addLeave(me(), v.t.code, v.from, v.to, 'pending', { half_day: v.half ? 1 : 0, days: v.days, note: b.note?.trim() || null, created_at: nowS() });
        return wait(publicLeave(r));
      },
      async cancel(lid: string) {
        const r = leaves.find((x) => x.id === lid && x.employee_id === me());
        if (!r) throw fail(404, 'İzin talebi bulunamadı');
        if (!(r.status === 'pending' || (r.status === 'approved' && r.start_date > today))) throw fail(409, 'Başlamış bir izin iptal edilemez; İK ile görüşün');
        r.status = 'cancelled';
        return wait(publicLeave(r));
      },
      list: async (status?: LeaveStatus) => {
        const r = emps.find((x) => x.id === me())?.role;
        if (r === 'employee') throw fail(403, 'Bu işlem için yetkiniz yok');
        const visible = (x: LeaveRequest) => r === 'admin' || r === 'hr' || x.employee_id === me() || (TEAM[me()] ?? []).includes(x.employee_id);
        return wait(leaves.filter((x) => visible(x) && (!status || x.status === status))
          .sort((a, b) => a.start_date.localeCompare(b.start_date))
          .map((x) => ({ ...publicLeave(x), can_decide: x.status === 'pending' && canDecideLeave(x.employee_id) })));
      },
      async uploadReport(file: PickedFile, b: SickReportInput) {
        const sick = LEAVE_TYPES.find((x) => x.code === 'sick');
        if (!sick) throw fail(400, 'Şirketinizde hastalık izni türü kapalı; İK ile görüşün');
        const v = validateLeave(me(), { type_id: sick.id, start_date: b.start_date, end_date: b.end_date });
        const r = addLeave(me(), 'sick', v.from, v.to, 'pending', {
          days: v.days, note: b.note?.trim() || null, created_at: nowS(), ...reportOf(file, b.institution),
        });
        return wait(publicLeave(r));
      },
      async attachReport(lid: string, file: PickedFile, institution?: string) {
        const r = leaves.find((x) => x.id === lid);
        if (!r) throw fail(404, 'İzin talebi bulunamadı');
        const own = r.employee_id === me();
        if (!own && !canDecideLeave(r.employee_id)) throw fail(403, 'Bu talebe belge ekleme yetkiniz yok');
        if (r.status === 'rejected' || r.status === 'cancelled') throw fail(409, 'Sonuçlanmış talebe belge eklenemez');
        if (own && r.status === 'approved' && r.report_id) throw fail(409, 'Onaylanmış izindeki rapor değiştirilemez; İK ile görüşün');
        Object.assign(r, reportOf(file, institution ?? r.report_institution ?? undefined));
        return wait(publicLeave(r));
      },
      async reportLink(_lid: string): Promise<{ url: string; expires_in: number }> {
        await wait(null);
        throw fail(400, 'Önizlemede dosya açılmaz. Gerçek uygulamada rapor 5 dakika geçerli, yalnızca yetkili kişiye özel bir bağlantıyla açılır.');
      },
      async decide(lid: string, decision: 'approve' | 'reject', note?: string) {
        const r = leaves.find((x) => x.id === lid);
        if (!r) throw fail(404, 'İzin talebi bulunamadı');
        if (!canDecideLeave(r.employee_id)) throw fail(403, 'Bu izni onaylama yetkiniz yok');
        if (r.status !== 'pending') throw fail(409, 'Bu talep zaten sonuçlandı');
        if (decision === 'reject' && !note?.trim()) throw fail(400, 'Reddetme nedenini yazın');
        r.status = decision === 'approve' ? 'approved' : 'rejected';
        r.decision_note = note?.trim() || null;
        r.decided_by_name = name(me());
        return wait(publicLeave(r));
      },
    },
    profile: {
      get: async (eid?: string) => wait(profView(eid ?? me())),
      save: async (eid: string | undefined, patch: Record<string, unknown>) => wait(profSave(eid ?? me(), patch)),
      reveal: async (eid: string | undefined, field: string) => {
        const t = eid ?? me();
        if (profAccess(t) === 'limited') throw fail(403, 'Yetkiniz yok');
        return wait(profOf(t).secret[field] ?? null);
      },
      addEducation: async (eid: string, e: EducationInput) => { eduEdit(eid).education.unshift({ ...e, id: id() }); return wait(profView(eid)); },
      updateEducation: async (eid: string, eduId: string, e: EducationInput) => {
        const p = eduEdit(eid); p.education = p.education.map((x) => (x.id === eduId ? { ...x, ...e } : x)); return wait(profView(eid));
      },
      removeEducation: async (eid: string, eduId: string) => { const p = eduEdit(eid); p.education = p.education.filter((x) => x.id !== eduId); return wait(profView(eid)); },
    },
    network: async () => wait({ ip: '85.105.12.34' as string | null }),
    devices: {
      register: async (_b: { device_uid: string; platform: string; model: string | null }) => wait({ id: 'dev-me', status: 'approved' as Device['status'] }),
      list: async (status?: string) => wait(devices.filter((d) => !status || d.status === status)),
      approve: async (did: string) => { devices.find((d) => d.id === did)!.status = 'approved'; return wait({}); },
      revoke: async (did: string) => { devices.find((d) => d.id === did)!.status = 'revoked'; return wait({}); },
    },
    attendance: {
      async punch(b: PunchInput): Promise<AttendanceEvent | PunchSkipped> {
        const eid = me();
        const last = lastValid(eid);
        const type = b.type ?? (last?.type === 'in' ? 'out' : 'in');
        if (last && nowS() - last.ts < 60) throw fail(429, 'Çok sık deneme; bir dakika bekleyin');
        if (type === 'in' && last?.type === 'in') throw fail(409, 'Zaten giriş yapılmış; önce çıkış yapın');
        if (type === 'out' && last?.type !== 'in') throw fail(409, 'Bugün açık bir giriş kaydı yok');
        const x = ev(eid, type, nowS(), { auto: b.trigger === 'geofence' });
        events.push(x);
        return wait(x);
      },
      async today(): Promise<Today> {
        const eid = me();
        const last = lastValid(eid);
        const asked = new Set(corrections.filter((c) => c.employee_id === eid && (c.status === 'open' || c.status === 'done')).map((c) => c.date));
        const missing: string[] = [];
        for (let i = 7; i >= 1; i--) { const d = addD(today, -i); if (buildDay(eid, d, false).missing_out && !asked.has(d)) missing.push(d); }
        return wait({
          ...buildDay(eid, today, true), next_action: last?.type === 'in' ? 'out' : 'in', open_since: null,
          missing_out_days: missing, auto_attendance: tenant.auto_attendance_enabled,
        });
      },
      geofences: async () => wait({
        enabled: tenant.auto_attendance_enabled,
        regions: [{ id: workplace.id, name: workplace.name, lat: workplace.lat!, lng: workplace.lng!, radius_m: Math.max(150, workplace.radius_m ?? 150) }],
      }),
      async manual(b: { employee_id: string; type: 'in' | 'out'; date: string; time: string; note: string }) {
        requireFixer(b.employee_id);
        const [h, m] = b.time.split(':').map(Number);
        const x = ev(b.employee_id, b.type, at(b.date, h, m), { source: 'manual', status: 'approved', note: b.note });
        events.push(x);
        return wait({ id: x.id });
      },
      async edit(eid: string, b: { time?: string; type?: 'in' | 'out'; note: string }) {
        const x = events.find((e) => e.id === eid);
        if (!x) throw fail(404, 'Kayıt bulunamadı');
        requireFixer(x.employee_id);
        if (b.time) {
          const [h, m] = b.time.split(':').map(Number);
          const d = new Date(x.ts * 1000);
          x.original_ts ??= x.ts;
          x.ts = at(iso(d), h, m);
        }
        if (b.type) x.type = b.type;
        x.note = b.note; x.edited_at = nowS();
        if (x.status === 'rejected' || x.status === 'flagged') x.status = 'approved';
        return wait(x);
      },
      async remove(eid: string, note: string) {
        const x = events.find((e) => e.id === eid);
        if (!x) throw fail(404, 'Kayıt bulunamadı');
        requireFixer(x.employee_id);
        x.status = 'rejected'; x.note = note;
        return wait({ ok: true as const });
      },
      corrections: {
        mine: async () => wait(corrections.filter((c) => c.employee_id === me()).sort((a, b) => b.created_at - a.created_at)),
        list: async (p: { status?: string; employee_id?: string } = {}) => {
          const u = emps.find((x) => x.id === me())!;
          if ((u.role ?? 'employee') === 'employee') throw fail(403, 'Yetkiniz yok');
          return wait(corrections.filter((c) => c.status === (p.status ?? 'open') && (!p.employee_id || c.employee_id === p.employee_id) && c.employee_id !== me()));
        },
        async create(b: NewCorrection) {
          const eid = me();
          if (corrections.some((c) => c.employee_id === eid && c.date === b.date && c.status === 'open')) throw fail(409, 'Bu gün için bekleyen bir talebiniz var');
          const e = emps.find((x) => x.id === eid)!;
          const c: Correction = {
            id: id(), employee_id: eid, employee_name: name(eid), department_name: e.department_name, date: b.date, message: b.message,
            proposed_in: b.proposed_in ?? null, proposed_out: b.proposed_out ?? null, status: 'open', response: null,
            resolved_by_name: null, resolved_at: null, created_at: nowS(),
          };
          corrections.push(c);
          return wait(c);
        },
        async cancel(cid: string) { const c = corrections.find((x) => x.id === cid)!; c.status = 'cancelled'; return wait(c); },
        async resolve(cid: string, decision: 'done' | 'rejected', response: string) {
          const c = corrections.find((x) => x.id === cid)!;
          Object.assign(c, { status: decision, response: response || null, resolved_by_name: name(me()), resolved_at: nowS() });
          return wait(c);
        },
      },
      async history(p: { employee_id?: string; from?: string; to?: string } = {}): Promise<Day[]> {
        const eid = p.employee_id ?? me();
        const out: Day[] = [];
        if (p.from && p.to) for (let d = p.to; d >= p.from; d = addD(d, -1)) out.push(buildDay(eid, d, true));
        else for (let i = 0; i < 30; i++) { const d = new Date(); d.setDate(d.getDate() - i); out.push(buildDay(eid, iso(d), true)); }
        return wait(out);
      },
      async daily(date = today): Promise<Daily> {
        const u = emps.find((x) => x.id === me())!;
        const scope = u.role === 'manager' ? emps.filter((e) => e.id === u.id || TEAM[u.id]?.includes(e.id)) : emps;
        const rows: DailyRow[] = scope.map((e) => {
          const d = buildDay(e.id, date, false);
          const leave = leaveOn(e.id, date);
          return {
            id: e.id, first_name: e.first_name, last_name: e.last_name, title: e.title, department_name: e.department_name,
            first_in: d.first_in, last_out: d.last_out, worked_seconds: d.worked_seconds, open: d.open,
            missing_out: d.missing_out, flagged: d.flagged, late_minutes: d.late_minutes, kind: d.kind,
            state: d.open ? 'iceride' : d.first_in ? 'cikti' : leave ? 'izinli' : 'gelmedi', leave,
          };
        });
        const work = rows[0]?.kind === 'workday';
        return wait({
          date, kind: rows[0]?.kind ?? null, holiday_name: null, rows,
          totals: {
            employees: rows.length, present: rows.filter((r) => r.first_in).length, inside: rows.filter((r) => r.open).length,
            absent: work ? rows.filter((r) => !r.first_in && !r.leave).length : 0, late: rows.filter((r) => r.late_minutes > 0).length,
            flagged: rows.reduce((a, r) => a + r.flagged, 0), leave: rows.filter((r) => r.leave && !r.first_in).length,
          },
          // Önizleme: ekipten biri bugün, biri 3 gün sonra doğum günü
          birthdays: scope.filter((e) => e.id !== u.id).slice(0, 2).map((e, i) => ({
            id: e.id, first_name: e.first_name, last_name: e.last_name, title: e.title, day: addD(date, i * 3).slice(5), in_days: i * 3,
          })),
        });
      },
      review: async () => wait(events.filter((x) => x.status === 'flagged').map((x) => ({ ...x, employee_name: name(x.employee_id) }))),
      decide: async (eid: string, decision: 'approve' | 'reject') => {
        events.find((x) => x.id === eid)!.status = decision === 'approve' ? 'approved' : 'rejected';
        return wait({});
      },
    },
    documents: {
      mine: async () => wait(docs.filter((d) => d.employee_id === me()).sort((a, b) => b.created_at - a.created_at).map(strip)),
      link: async (id: string): Promise<{ url: string; expires_in: number }> => {
        const d = docs.find((x) => x.id === id && x.employee_id === me());
        if (!d) throw fail(404, 'Belge bulunamadı');
        d.download_count++; d.first_downloaded_at ??= nowS();
        await wait(null);
        throw fail(400, 'Önizlemede dosya açılmaz. Gerçek uygulamada belge 5 dakika geçerli, yalnızca size özel bir bağlantıyla açılır.');
      },
      listFor: async (employeeId: string) => { requireHR(); return wait(docs.filter((d) => d.employee_id === employeeId).sort((a, b) => b.created_at - a.created_at).map(strip)); },
      upload: async (employeeId: string, file: PickedFile, meta: DocumentUpload) => {
        requireHR();
        const u = emps.find((x) => x.id === me())!;
        const d = { id: id(), employee_id: employeeId, category: 'visa' as const, title: meta.title, country: meta.country || null,
          valid_until: meta.valid_until || null, file_name: file.name, content_type: file.mimeType?.startsWith('image/') ? 'image/jpeg' : 'application/pdf',
          size: (file.file as any)?.size ?? 250_000, created_at: nowS(), first_downloaded_at: null, download_count: 0, uploaded_by_name: `${u.first_name} ${u.last_name}` };
        docs.push(d);
        return wait(strip(d));
      },
      remove: async (employeeId: string, docId: string) => {
        requireHR();
        const i = docs.findIndex((d) => d.id === docId && d.employee_id === employeeId);
        if (i < 0) throw fail(404, 'Belge bulunamadı');
        docs.splice(i, 1);
        return wait({ ok: true as const });
      },
    },
    employees: {
      list: async (p: { q?: string; status?: string } = {}) =>
        wait(emps.filter((e) => !p.q || matchesQuery(p.q, [e.first_name, e.last_name, e.email, e.title, e.department_name])) as Employee[]),
      async create(b: Record<string, unknown>) {
        const e = mk(id(), String(b.first_name), String(b.last_name), String(b.title ?? ''), String(b.department_id ?? 'dep-yaz'), null, 9 * 60, 18 * 60);
        e.email = (b.email as string) || null;
        if (b.hire_date) e.hire_date = String(b.hire_date);
        if (b.birth_date) (e as any).birth_date = String(b.birth_date);
        emps.push(e);
        return wait({ id: e.id, invite: invite(e.id) as Invite | null });
      },
      get: async (eid: string) => wait({ ...emps.find((e) => e.id === eid)! } as EmployeeDetail),
      update: async (eid: string, b: Record<string, unknown>) => { Object.assign(emps.find((e) => e.id === eid)!, b); return wait({}); },
      invite: async (eid: string, _r?: Role) => wait(invite(eid)),
      terminate: async (eid: string, date: string, _reason: string) => {
        Object.assign(emps.find((e) => e.id === eid)!, { status: 'passive', termination_date: date });
        return wait({});
      },
    },
    departments: {
      list: async () => wait(DEPTS),
      create: async (n: string) => { const d = { id: id(), name: n, employee_count: 0 }; DEPTS.push(d); return wait({ id: d.id }); },
    },
    workplaces: {
      list: async () => wait([workplace]),
      save: async (w: Partial<Workplace> & { name: string }) => { Object.assign(workplace, w); return wait({ id: workplace.id }); },
    },
  };
}
