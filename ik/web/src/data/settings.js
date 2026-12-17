// Ayarlar deposu. Canlıda (LIVE) /tenant, /workplaces, /tenant/holidays, /tenant/kvkk ve /tenant/audit
// uçlarından yüklenir ve oraya kaydedilir; önizlemede bellekteki örnek veriyle çalışır.
// Henüz sunucuda karşılığı olmayan alanlar (mola, günlük özet, profil alanları, özel alanlar) tarayıcıda tutulur.
import { useSyncExternalStore } from 'react';
import { LIVE, request } from './api';
import { findEmployee } from './store';
import { monthName } from './timesheet';

const ts = (daysAgo, h = 10, m = 0) => { const d = new Date(); d.setDate(d.getDate() - daysAgo); d.setHours(h, m, 0, 0); return d.getTime(); };

let state = {
  company: {
    name: 'Arita', legal_name: '', tax_office: '', tax_no: '', phone: '', website: '', address: '',
    timezone: 'Europe/Istanbul', country: 'TR',
  },
  work: {
    workdays: [1, 2, 3, 4, 5], work_start: '09:00', work_end: '18:00', late_tolerance_min: 10,
    break_min: 60, deduct_break: true, half_day_end: '13:00',
  },
  attendance: {
    workplaces: [
      { id: 'w1', name: 'Merkez Ofis', address: 'İstanbul', radius_m: 150, lat: 41.0082, lng: 28.9784,
        allowed_ips: ['85.105.12.0/24'], wifi_bssids: ['a4:2b:b0:11:22:33', 'a4:2b:b0:11:22:34'] },
    ],
    device_binding: true,
    unverified: 'review',          // review: onaya düşer · reject: reddedilir
    auto: true,                    // otomatik giriş-çıkış (bölge izleme)
    min_signals: 1,                // kaç doğrulama işaretinden biri yeterli
  },
  notifications: {
    morning_enabled: true, morning_time: '08:45',
    evening_enabled: true, evening_time: '18:00',
    manager_flagged: true, manager_devices: true,
    daily_summary: true, daily_summary_time: '10:00',
    visa_expiry: true, visa_expiry_days: 30,
  },
  roles: {
    'manager.review': true, 'manager.devices': true, 'manager.report': false, 'manager.employees': false,
    'manager.visa': false, 'manager.leaves': true, 'hr.settings': true,
  },
  profileFields: {
    phone: 'self', personal_email: 'self', address: 'approval', emergency: 'self', iban: 'approval',
    birth_date: 'approval', photo: 'self', title: 'hr', department: 'hr', hire_date: 'hr',
  },
  holidays: [
    { id: 'h1', date: '2026-12-31', name: 'Yılbaşı arifesi', half_day: true },
  ],
  customFields: [
    { id: 'f1', label: 'Tişört bedeni', type: 'select', options: ['S', 'M', 'L', 'XL'], visibility: 'all', required: false },
    { id: 'f2', label: 'Ehliyet sınıfı', type: 'text', options: [], visibility: 'hr', required: false },
  ],
  kvkk: {
    version: 1, updated_at: ts(30),
    text: 'Bu aydınlatma metni, işe giriş-çıkış kayıtlarınızın 6698 sayılı KVKK kapsamında nasıl işlendiğini açıklar.\n\n' +
      'Konumunuz yalnızca "İşe giriş yap" veya "Çıkış yap" butonuna bastığınız anda bir kez okunur; arka planda takip edilmez. ' +
      'Kayıtlarınız puantaj ve yasal saklama yükümlülükleri için kullanılır.',
  },
  subscription: { plan: 'trial', seat_limit: 25, trial_ends_at: ts(-24) },
};

let audit = [
  { id: 'a1', at: ts(0, 9, 12), user: 'Selin Arslan', action: 'Vize belgesi yükledi', target: 'Barbah Yönetici · Schengen vizesi', kind: 'document' },
  { id: 'a2', at: ts(0, 8, 54), user: 'Ayşe Çelik', action: 'Giriş kaydını onayladı', target: 'Can Öztürk · 09:08', kind: 'attendance' },
  { id: 'a3', at: ts(1, 17, 30), user: 'Barbah Yönetici', action: 'Cihaz onayladı', target: 'Elif Kaya · iPhone 15', kind: 'device' },
  { id: 'a4', at: ts(2, 11, 5), user: 'Selin Arslan', action: 'Çalışan ekledi', target: 'Zeynep Tekin', kind: 'employee' },
  { id: 'a5', at: ts(3, 14, 40), user: 'Barbah Yönetici', action: 'Hatırlatma saatini değiştirdi', target: 'Sabah 08:30 → 08:45', kind: 'settings' },
  { id: 'a6', at: ts(5, 10, 2), user: 'Selin Arslan', action: 'Aktivasyon kodu üretti', target: 'Mert Demir (parola sıfırlama)', kind: 'employee' },
  { id: 'a7', at: ts(8, 16, 20), user: 'Barbah Yönetici', action: 'İşyeri Wi-Fi ağı ekledi', target: 'Merkez Ofis', kind: 'settings' },
];

const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const useSettings = () => useSyncExternalStore(subscribe, () => state);
export const useAudit = () => useSyncExternalStore(subscribe, () => audit);

export async function saveSection(key, value, what) {
  if (LIVE) {
    await saveLive(key, value, state[key]);
    state = { ...state, [key]: value };
    await Promise.all([loadSettings(), loadAudit()]);
    return;
  }
  state = { ...state, [key]: value };
  audit = [{ id: 'a' + Date.now(), at: Date.now(), user: 'Barbah Yönetici', action: what, target: 'Ayarlar', kind: 'settings' }, ...audit];
  emit();
}

// ---------------------------------------------------------------- Canlı (sunucu)
// Yalnızca tarayıcıda tutulan alanlar (sunucuda henüz yok)
const LOCAL_KEY = 'rita.localSettings';
const LOCAL = ['profileFields', 'customFields'];
const LOCAL_FIELDS = { work: ['break_min', 'deduct_break', 'half_day_end'], notifications: ['manager_flagged', 'manager_devices', 'daily_summary', 'daily_summary_time'], attendance: ['min_signals'] };
function readLocal() { try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}'); } catch { return {}; } }
function writeLocal(key, value) {
  const all = readLocal();
  if (LOCAL.includes(key)) all[key] = value;
  else if (LOCAL_FIELDS[key]) all[key] = Object.fromEntries(LOCAL_FIELDS[key].map((f) => [f, value[f]]));
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(all)); } catch { /* gizli sekme */ }
}
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

let tenantRaw = null;
export async function loadSettings() {
  const years = HOLIDAY_YEARS;
  const [t, wps, kv, ...hol] = await Promise.all([
    request('/tenant'),
    request('/workplaces'),
    request('/tenant/kvkk'),
    ...years.map((y) => request(`/tenant/holidays?year=${y}`)),
  ]);
  tenantRaw = t;
  const local = readLocal();
  state = {
    ...state,
    company: { name: t.name, legal_name: t.legal_name ?? '', tax_office: t.tax_office ?? '', tax_no: t.tax_no ?? '', phone: t.phone ?? '',
      website: t.website ?? '', address: t.address ?? '', timezone: t.timezone, country: t.country },
    work: { ...state.work, ...local.work, workdays: t.workdays, work_start: t.work_start, work_end: t.work_end, late_tolerance_min: t.late_tolerance_min },
    attendance: { ...state.attendance, ...local.attendance,
      workplaces: wps.map((w) => ({ id: w.id, name: w.name, address: w.address ?? '', radius_m: w.radius_m, lat: w.lat, lng: w.lng,
        allowed_ips: w.allowed_ips, wifi_bssids: w.wifi_bssids, require_device_binding: w.require_device_binding })),
      device_binding: wps.length ? wps.every((w) => w.require_device_binding) : true,
      unverified: t.unverified_policy, auto: !!t.auto_attendance_enabled },
    notifications: { ...state.notifications, ...local.notifications,
      morning_enabled: t.morning_reminder_enabled, morning_time: t.morning_reminder_time,
      evening_enabled: t.evening_reminder_enabled, evening_time: t.evening_reminder_time,
      visa_expiry: t.visa_expiry_enabled, visa_expiry_days: t.visa_expiry_days },
    roles: t.permissions,
    holidays: hol.flat().filter((h) => h.custom).map((h) => pick(h, ['id', 'date', 'name', 'half_day'])),
    kvkk: { version: kv.version, text: kv.text, updated_at: null },
    subscription: { plan: t.plan, status: t.subscription_status, seat_limit: t.seat_limit,
      trial_ends_at: t.trial_ends_at ? t.trial_ends_at * 1000 : null, current_period_end: t.current_period_end ? t.current_period_end * 1000 : null },
    profileFields: local.profileFields ?? state.profileFields,
    customFields: local.customFields ?? state.customFields,
  };
  emit();
}

const tenantPut = (body) => request('/tenant', { method: 'PUT', body });
async function saveLive(key, v, old) {
  writeLocal(key, v);
  switch (key) {
    case 'company':
      return tenantPut(pick(v, ['name', 'legal_name', 'tax_office', 'tax_no', 'phone', 'website', 'address', 'timezone']));
    case 'work':
      return tenantPut(pick(v, ['workdays', 'work_start', 'work_end', 'late_tolerance_min']));
    case 'notifications':
      return tenantPut({
        morning_reminder_enabled: v.morning_enabled, morning_reminder_time: v.morning_time,
        evening_reminder_enabled: v.evening_enabled, evening_reminder_time: v.evening_time,
        visa_expiry_enabled: v.visa_expiry, visa_expiry_days: v.visa_expiry_days,
      });
    case 'roles':
      return tenantPut({ permissions: v });
    case 'kvkk':
      return request('/tenant/kvkk', { method: 'PUT', body: { text: v.text } });
    case 'holidays': {
      const ids = new Set(v.map((h) => h.id));
      const known = new Set(old.map((h) => h.id));
      for (const h of old) if (!ids.has(h.id)) await request(`/tenant/holidays/${h.id}`, { method: 'DELETE' });
      for (const h of v) if (!known.has(h.id)) await request('/tenant/holidays', { method: 'POST', body: pick(h, ['date', 'name', 'half_day']) });
      return;
    }
    case 'attendance': {
      if (v.unverified !== old.unverified || v.auto !== old.auto) await tenantPut({ unverified_policy: v.unverified, auto_attendance_enabled: v.auto });
      const before = new Map(old.workplaces.map((w) => [w.id, w]));
      const now = new Set(v.workplaces.map((w) => w.id));
      for (const w of v.workplaces) {
        const body = { ...pick(w, ['name', 'address', 'radius_m', 'lat', 'lng', 'allowed_ips', 'wifi_bssids']), require_device_binding: v.device_binding };
        const prev = before.get(w.id);
        if (!prev) await request('/workplaces', { method: 'POST', body });
        else if (JSON.stringify({ ...prev, require_device_binding: old.device_binding }) !== JSON.stringify({ ...w, require_device_binding: v.device_binding })) {
          await request(`/workplaces/${w.id}`, { method: 'PUT', body });
        }
      }
      for (const w of old.workplaces) if (!now.has(w.id)) await request(`/workplaces/${w.id}`, { method: 'DELETE' });
      return;
    }
    default:
      return; // profileFields, customFields: yalnızca tarayıcıda
  }
}

// Denetim kaydı: sunucudaki işlem kodlarını okunur metne çevir
const ACTIONS = {
  'create:employee': ['Çalışan ekledi', 'employee'], 'update:employee': ['Çalışan bilgisini güncelledi', 'employee'],
  'terminate:employee': ['İşten çıkış yaptı', 'employee'], 'invite:employee': ['Aktivasyon kodu üretti', 'employee'], 'invite_email:employee': ['Aktivasyon kodunu e-postayla gönderdi', 'employee'],
  'review_approve:attendance': ['Giriş-çıkış kaydını onayladı', 'attendance'], 'review_reject:attendance': ['Giriş-çıkış kaydını reddetti', 'attendance'],
  'manual_punch:attendance': ['Giriş-çıkış kaydı ekledi', 'attendance'],
  'attendance_edit:attendance': ['Giriş-çıkış kaydını düzeltti', 'attendance'], 'attendance_remove:attendance': ['Giriş-çıkış kaydını geçersiz saydı', 'attendance'],
  'correction_request:attendance': ['Düzeltme talebi bıraktı', 'attendance'], 'correction_done:attendance': ['Düzeltme talebini kapattı', 'attendance'],
  'correction_rejected:attendance': ['Düzeltme talebini reddetti', 'attendance'],
  'timesheet.approve:timesheet': ['Aylık puantajını onayladı', 'attendance'], 'timesheet.dispute:timesheet': ['Aylık puantajına itiraz etti', 'attendance'],
  'timesheet.resolve:timesheet': ['Puantaj itirazını yanıtladı', 'attendance'],
  'leave.request:leave': ['İzin talep etti', 'leave'], 'leave.approve:leave': ['İzni onayladı', 'leave'], 'leave.reject:leave': ['İzni reddetti', 'leave'],
  'leave.report_upload:leave': ['Hastalık raporu yükledi', 'leave'], 'leave.report_view:leave': ['Hastalık raporunu açtı', 'leave'],
  'leave.report_export:leave': ['Hastalık raporlarını toplu indirdi', 'leave'],
  'leave.cancel:leave': ['İzni iptal etti', 'leave'], 'leave.create:leave': ['Çalışan adına izin girdi', 'leave'], 'leave.adjust:leave': ['İzin bakiyesini düzeltti', 'leave'],
  'import.start:import': ["Kolay İK aktarımını başlattı", 'settings'], 'import.finish:import': ["Kolay İK aktarımını tamamladı", 'settings'],
  'import.create:employee': ["Kolay İK'dan çalışan aktardı", 'employee'], 'import.update:employee': ["Kolay İK'dan çalışanı güncelledi", 'employee'],
  'import.archive_view:employee': ['Kolay İK arşivini açtı', 'employee'],
  'leave_type.update:leave_type': ['İzin türünü güncelledi', 'settings'],
  'profile.update:employee': ['Kişisel bilgileri güncelledi', 'employee'], 'profile.education:employee': ['Eğitim bilgisini güncelledi', 'employee'],
  'profile.reveal:employee': ['Hassas kişisel bilgiyi görüntüledi', 'employee'],
  'create:department': ['Birim ekledi', 'settings'], 'update:department': ['Birimi güncelledi', 'settings'], 'delete:department': ['Birimi sildi', 'settings'],
  'delete_account:user': ['Hesabını sildi', 'employee'],
  'create:holiday': ['Şirket tatili ekledi', 'settings'], 'delete:holiday': ['Şirket tatilini kaldırdı', 'settings'],
  'approve:device': ['Cihaz onayladı', 'device'], 'revoke:device': ['Cihaz iptal etti', 'device'],
  'document.upload:employee_document': ['Vize belgesi yükledi', 'document'], 'document.delete:employee_document': ['Vize belgesi sildi', 'document'],
  'document.download:employee_document': ['Vize belgesini açtı', 'document'],
  'update:tenant': ['Şirket ayarlarını değiştirdi', 'settings'], 'update_kvkk:tenant': ['KVKK metnini güncelledi', 'settings'],
  'create:workplace': ['İşyeri ekledi', 'settings'], 'update:workplace': ['İşyerini güncelledi', 'settings'], 'delete:workplace': ['İşyerini sildi', 'settings'],
};
const FIELD_LABELS = {
  name: 'şirket adı', legal_name: 'ticari unvan', tax_office: 'vergi dairesi', tax_no: 'vergi no', workdays: 'çalışma günleri',
  work_start: 'mesai başlangıcı', work_end: 'mesai bitişi', late_tolerance_min: 'geç kalma toleransı', permissions: 'rol yetkileri',
  morning_reminder_time: 'sabah hatırlatması', evening_reminder_time: 'akşam hatırlatması', unverified_policy: 'doğrulama politikası', auto_attendance_enabled: 'otomatik giriş-çıkış',
  visa_expiry_days: 'vize uyarısı', role: 'rol', title: 'unvan', manager_id: 'yönetici', department_id: 'birim',
};
function auditRow(a) {
  const [action, kind] = ACTIONS[`${a.action}:${a.entity}`] ?? [a.action, 'settings'];
  const d = a.data || {};
  const who = findEmployee(a.entity === 'employee' ? a.entity_id : d.employee_id)?.name;
  const target = who && a.entity === 'leave' && d.from ? `${who} · ${d.type ?? 'İzin'} ${d.from}${d.to && d.to !== d.from ? ` – ${d.to}` : ''}`
    : who && a.entity === 'leave' && d.days ? `${who} · ${d.days > 0 ? '+' : ''}${d.days} gün`
    : who && d.month ? `${who} · ${monthName(d.month)}`
    : who && d.title ? `${who} · ${d.title}`
    : who ? who
    : d.month && a.entity === 'timesheet' ? monthName(d.month)
    : a.entity === 'leave' && d.from ? `${d.type ?? 'İzin'} · ${d.from}${d.to && d.to !== d.from ? ` – ${d.to}` : ''}`
    : a.entity === 'leave' && d.days ? `${d.days > 0 ? '+' : ''}${d.days} gün · ${d.note ?? ''}`
    : d.title ? String(d.title)
    : d.first_name ? `${d.first_name} ${d.last_name ?? ''}`.trim()
    : d.name && a.entity === 'holiday' ? `${d.name} (${d.date})`
    : d.name && a.entity === 'workplace' ? d.name
    : Object.keys(d).map((k) => FIELD_LABELS[k]).filter(Boolean).join(', ') || '';
  return { id: a.id, at: a.created_at * 1000, user: a.user_name || 'Sistem', action, target, kind };
}
export async function loadAudit() {
  audit = (await request('/tenant/audit')).map(auditRow);
  emit();
}
if (LIVE) audit = [];

export const PLANS = [
  { id: 'trial', name: 'Deneme', seats: 25, note: '30 gün, tüm özellikler' },
  { id: 'starter', name: 'Başlangıç', seats: 25, note: 'Giriş-çıkış, puantaj, hatırlatmalar' },
  { id: 'business', name: 'İşletme', seats: 150, note: '+ Çoklu işyeri, müdür rolü, vize belgeleri' },
  { id: 'enterprise', name: 'Kurumsal', seats: null, note: '+ Özel KVKK metni, SSO, API ve webhook' },
];

// Türkiye resmi tatilleri: sabit günler + dini bayramlar (sunucudaki takvimle aynı)
const FIXED = [
  ['01-01', 'Yılbaşı'], ['04-23', 'Ulusal Egemenlik ve Çocuk Bayramı'], ['05-01', 'Emek ve Dayanışma Günü'],
  ['05-19', 'Atatürk’ü Anma, Gençlik ve Spor Bayramı'], ['07-15', 'Demokrasi ve Millî Birlik Günü'], ['08-30', 'Zafer Bayramı'],
  ['10-28', 'Cumhuriyet Bayramı Arifesi', true], ['10-29', 'Cumhuriyet Bayramı'],
];
const RELIGIOUS = {
  2026: [['03-19', 'Ramazan Bayramı Arifesi', true], ['03-20', 'Ramazan Bayramı 1. gün'], ['03-21', 'Ramazan Bayramı 2. gün'], ['03-22', 'Ramazan Bayramı 3. gün'],
    ['05-26', 'Kurban Bayramı Arifesi', true], ['05-27', 'Kurban Bayramı 1. gün'], ['05-28', 'Kurban Bayramı 2. gün'], ['05-29', 'Kurban Bayramı 3. gün'], ['05-30', 'Kurban Bayramı 4. gün']],
  2027: [['03-08', 'Ramazan Bayramı Arifesi', true], ['03-09', 'Ramazan Bayramı 1. gün'], ['03-10', 'Ramazan Bayramı 2. gün'], ['03-11', 'Ramazan Bayramı 3. gün'],
    ['05-15', 'Kurban Bayramı Arifesi', true], ['05-16', 'Kurban Bayramı 1. gün'], ['05-17', 'Kurban Bayramı 2. gün'], ['05-18', 'Kurban Bayramı 3. gün'], ['05-19', 'Kurban Bayramı 4. gün']],
};
export const HOLIDAY_YEARS = Object.keys(RELIGIOUS).map(Number);
export function publicHolidays(year) {
  const map = new Map();
  for (const [md, name, half] of [...FIXED, ...(RELIGIOUS[year] ?? [])]) {
    const date = `${year}-${md}`;
    map.set(date, map.has(date) ? { ...map.get(date), name: `${map.get(date).name} · ${name}` } : { date, name, half_day: !!half });
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}
