// Ayarlar için bellekteki örnek veri. Alan adları sunucudaki /tenant uçlarıyla aynı tutuldu
// (work_start, morning_reminder_time…); API bağlanınca yalnızca bu modül değişecek.
import { useSyncExternalStore } from 'react';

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
    'manager.visa': false, 'hr.settings': true,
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

export function saveSection(key, value, what) {
  state = { ...state, [key]: value };
  audit = [{ id: 'a' + Date.now(), at: Date.now(), user: 'Barbah Yönetici', action: what, target: 'Ayarlar', kind: 'settings' }, ...audit];
  emit();
}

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
