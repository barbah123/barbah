// Özlük (kişisel) bilgileri istemcisi. Canlıda /employees/:id/profile; önizlemede bellekte, kurgusal örnek veriyle.
// Doğrulama ve doluluk hesabı sunucudakiyle aynıdır (backend/src/lib/personal.ts).
import { LIVE, request } from './api';
import { findEmployee } from './store';

export const GENDER = { erkek: 'Erkek', kadin: 'Kadın', belirtilmemis: 'Belirtmek istemiyor' };
export const MILITARY = { tamamlandi: 'Yapıldı', muaf: 'Muaf', tecilli: 'Tecilli', yapilmadi: 'Yapılmadı' };
export const MARITAL = { bekar: 'Bekâr', evli: 'Evli', bosanmis: 'Boşanmış', dul: 'Dul' };
export const ACCOUNT = { vadesiz: 'Vadesiz hesap', maas: 'Maaş hesabı', diger: 'Diğer' };
export const DISABILITY = { yok: 'Yok', 1: '1. derece (%40–59)', 2: '2. derece (%60–79)', 3: '3. derece (%80 ve üzeri)' };
export const EDU_LEVEL = { ilkokul: 'İlkokul', ortaokul: 'Ortaokul', lise: 'Lise', onlisans: 'Önlisans', lisans: 'Lisans', yuksek_lisans: 'Yüksek lisans', doktora: 'Doktora' };
export const EDU_STATUS = { mezun: 'Mezun', devam: 'Devam ediyor', terk: 'Terk' };
export const SECRET = ['national_id', 'disability', 'account_no', 'iban'];

export function validTCKN(s) {
  if (!/^[1-9]\d{10}$/.test(s)) return false;
  const d = [...s].map(Number);
  if ((((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10 + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}
export const normIban = (s) => s.replace(/\s+/g, '').toUpperCase();
export function validIban(raw) {
  const s = normIban(raw);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s) || (s.startsWith('TR') && s.length !== 26)) return false;
  let rem = 0;
  for (const ch of s.slice(4) + s.slice(0, 4)) for (const c of ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch) rem = (rem * 10 + Number(c)) % 97;
  return rem === 1;
}
export const fmtIban = (s) => (s ? normIban(s).replace(/(.{4})/g, '$1 ').trim() : s);
const mask = (f, v) => (!v ? null : f === 'disability' ? '••••' : '•'.repeat(Math.max(4, v.length - 4)) + v.slice(-4));

const COMPLETION = [
  ['birth_date', 'Doğum tarihi'], ['gender', 'Cinsiyet'], ['nationality', 'Uyruk'], ['national_id', 'Kimlik numarası'],
  ['disability', 'Engel durumu'], ['military_status', 'Askerlik durumu'], ['education', 'Eğitim'],
  ['marital_status', 'Medeni hal'], ['children_count', 'Çocuk sayısı'],
  ['address_line1', 'Adres'], ['city', 'Şehir'], ['country', 'Ülke'], ['postal_code', 'Posta kodu'],
  ['personal_email', 'Kişisel e-posta'], ['personal_phone', 'Kişisel telefon'],
  ['emergency_name', 'Acil durum kişisi'], ['emergency_phone', 'Acil durum telefonu'], ['emergency_relation', 'Yakınlık derecesi'],
  ['bank_name', 'Banka adı'], ['account_type', 'Hesap tipi'], ['iban', 'IBAN'],
  ['hire_date', 'İşe giriş tarihi'], ['phone', 'İş telefonu'], ['department', 'Birim'],
];
function completion(f) {
  const list = COMPLETION.filter(([k]) => k !== 'military_status' || (f.gender === 'erkek' && (!f.nationality || f.nationality === 'Türkiye')));
  const has = (v) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length);
  const missing = list.filter(([k]) => !has(f[k])).map(([key, label]) => ({ key, label }));
  return { total: list.length, done: list.length - missing.length, percent: Math.round(((list.length - missing.length) / list.length) * 100), missing };
}

// ------------------------------------------------------------------ Önizleme: kurgusal örnek kayıtlar
const P = new Map();
const blank = () => ({ profile: {}, secret: {}, education: [] });
P.set('1', {
  profile: {
    gender: 'kadin', nationality: 'Türkiye', military_status: null, marital_status: 'evli', children_count: 1,
    address_line1: 'Örnek Mah. Deneme Sok. No: 1', address_line2: 'Daire 2', city: 'İstanbul', country: 'Türkiye', postal_code: '34000',
    home_phone: null, personal_email: 'ayse@ornek.test', personal_phone: '+90 500 000 00 01',
    emergency_name: 'Murat Çelik', emergency_phone: '+90 500 000 00 02', emergency_relation: 'Eş',
    bank_name: 'Örnek Bank', account_type: 'maas',
  },
  secret: { national_id: '12345678950', disability: 'yok', iban: 'TR330006100519786457841326' },
  education: [{ id: 'e1', level: 'lisans', status: 'mezun', school: 'Örnek Üniversitesi', department: 'İşletme', start_year: 2008, end_year: 2012 }],
});
P.set('2', { profile: { gender: 'erkek', nationality: 'Türkiye', military_status: 'tamamlandi', marital_status: 'bekar', city: 'İzmir', country: 'Türkiye' }, secret: {}, education: [{ id: 'e2', level: 'lisans', status: 'mezun', school: 'Deneme Teknik Üniversitesi', department: 'Bilgisayar Mühendisliği', end_year: 2019 }] });
const rec = (id) => P.get(String(id)) ?? P.set(String(id), blank()).get(String(id));

function eduSummary(edu) {
  const order = Object.keys(EDU_LEVEL);
  const done = edu.filter((e) => e.status === 'mezun').sort((a, b) => order.indexOf(b.level) - order.indexOf(a.level));
  const last = [...edu].sort((a, b) => (b.end_year ?? 9999) - (a.end_year ?? 9999))[0];
  return {
    status: edu.some((e) => e.status === 'devam') ? 'devam' : done.length ? 'mezun' : edu.length ? 'terk' : null,
    highest_level: done[0]?.level ?? null, last_school: last?.school ?? null, last_department: last?.department ?? null,
  };
}
function previewView(id) {
  const r = rec(id);
  const e = findEmployee(id) ?? {};
  const secrets = Object.fromEntries(SECRET.map((f) => [f, mask(f, r.secret[f])]));
  const profile = { ...r.profile, ...secrets };
  const filled = { ...profile, birth_date: e.birthISO || null, hire_date: e.startISO || e.job?.startDate, phone: e.phone !== '—' ? e.phone : null, department: e.department !== '—' ? e.department : null, education: r.education };
  return { access: 'full', profile, education: r.education, summary: eduSummary(r.education), completion: completion(filled), editable: ['*'] };
}
const later = (fn) => new Promise((res, rej) => setTimeout(() => { try { res(fn()); } catch (x) { rej(x); } }, 120));
function previewValidate(b, cur) {
  if (b.national_id && (b.nationality ?? cur.nationality ?? 'Türkiye') === 'Türkiye' && !validTCKN(b.national_id)) throw new Error('T.C. kimlik numarası geçerli değil');
  if (b.iban && !validIban(b.iban)) throw new Error('IBAN geçerli değil (TR ile başlayan 26 karakter)');
  if (b.personal_email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(b.personal_email)) throw new Error('Kişisel e-posta geçerli değil');
  for (const k of ['home_phone', 'personal_phone', 'emergency_phone']) if (b[k] && !/^\+?[\d\s()-]{7,20}$/.test(b[k])) throw new Error('Telefon numarası geçerli değil');
}

// ------------------------------------------------------------------ API
export const fetchProfile = (id) => (LIVE ? request(`/employees/${id}/profile`) : later(() => previewView(id)));
export function saveProfile(id, patch) {
  if (LIVE) return request(`/employees/${id}/profile`, { method: 'PUT', body: patch });
  return later(() => {
    const r = rec(id);
    previewValidate(patch, r.profile);
    for (const [k, v] of Object.entries(patch)) {
      const val = v === '' ? null : k === 'iban' && v ? normIban(v) : k === 'children_count' && v !== null ? Number(v) : v;
      if (SECRET.includes(k)) r.secret[k] = val; else r.profile[k] = val;
    }
    return previewView(id);
  });
}
export const revealField = (id, field) => (LIVE
  ? request(`/employees/${id}/profile/reveal`, { method: 'POST', body: { field } }).then((r) => r.value)
  : later(() => rec(id).secret[field] ?? null));
export function addEducation(id, e) {
  if (LIVE) return request(`/employees/${id}/education`, { method: 'POST', body: e });
  return later(() => { rec(id).education.unshift({ ...e, id: `e${Date.now()}` }); return previewView(id); });
}
export function updateEducation(id, eid, e) {
  if (LIVE) return request(`/employees/${id}/education/${eid}`, { method: 'PUT', body: e });
  return later(() => { const r = rec(id); r.education = r.education.map((x) => (x.id === eid ? { ...x, ...e } : x)); return previewView(id); });
}
export function deleteEducation(id, eid) {
  if (LIVE) return request(`/employees/${id}/education/${eid}`, { method: 'DELETE' });
  return later(() => { const r = rec(id); r.education = r.education.filter((x) => x.id !== eid); return previewView(id); });
}

// ------------------------------------------------------------------ Çalışan raporu: künye + özlük alanları
/** sensitive: kimlik no, engel derecesi, hesap no ve IBAN da gelir (yalnızca İK; canlıda denetim kaydına yazılır). */
export async function fetchEmployeeReportFull(sensitive = false) {
  if (LIVE) return request(`/reports/employees${sensitive ? '?sensitive=1' : ''}`);
  const { fetchEmployeeReport } = await import('./leaves');
  const d = await fetchEmployeeReport();
  return {
    ...d,
    personal_access: 'full',
    rows: d.rows.map((row) => {
      const r = rec(row.id);
      const v = previewView(row.id);
      return {
        ...row, ...r.profile,
        edu_status: v.summary.status, edu_level: v.summary.highest_level, edu_school: v.summary.last_school, edu_department: v.summary.last_department,
        completion: v.completion.percent,
        ...(sensitive ? Object.fromEntries(SECRET.map((f) => [f, r.secret[f] ?? null])) : {}),
      };
    }),
  };
}
