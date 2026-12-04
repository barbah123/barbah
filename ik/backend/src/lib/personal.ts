// Özlük bilgileri: alan tanımları, doğrulama (TC kimlik, IBAN), maskeleme, alan şifreleme ve doluluk oranı. Test edilir.
import { HttpError } from './http.ts';

export const GENDERS = ['erkek', 'kadin', 'belirtilmemis'] as const;
export const MILITARY = ['tamamlandi', 'muaf', 'tecilli', 'yapilmadi'] as const;
export const MARITAL = ['bekar', 'evli', 'bosanmis', 'dul'] as const;
export const ACCOUNT_TYPES = ['vadesiz', 'maas', 'diger'] as const;
export const DISABILITY = ['yok', '1', '2', '3'] as const;
export const EDU_LEVELS = ['ilkokul', 'ortaokul', 'lise', 'onlisans', 'lisans', 'yuksek_lisans', 'doktora'] as const;
export const EDU_STATUS = ['mezun', 'devam', 'terk'] as const;

// Raporlar için Türkçe etiketler
export const GENDER_LABEL: Record<string, string> = { erkek: 'Erkek', kadin: 'Kadın', belirtilmemis: 'Belirtmek istemiyor' };
export const MILITARY_LABEL: Record<string, string> = { tamamlandi: 'Yapıldı', muaf: 'Muaf', tecilli: 'Tecilli', yapilmadi: 'Yapılmadı' };
export const MARITAL_LABEL: Record<string, string> = { bekar: 'Bekâr', evli: 'Evli', bosanmis: 'Boşanmış', dul: 'Dul' };
export const ACCOUNT_LABEL: Record<string, string> = { vadesiz: 'Vadesiz hesap', maas: 'Maaş hesabı', diger: 'Diğer' };
export const DISABILITY_LABEL: Record<string, string> = { yok: 'Yok', 1: '1. derece (%40–59)', 2: '2. derece (%60–79)', 3: '3. derece (%80 ve üzeri)' };
export const EDU_LEVEL_LABEL: Record<string, string> = { ilkokul: 'İlkokul', ortaokul: 'Ortaokul', lise: 'Lise', onlisans: 'Önlisans', lisans: 'Lisans', yuksek_lisans: 'Yüksek lisans', doktora: 'Doktora' };
export const EDU_STATUS_LABEL: Record<string, string> = { mezun: 'Mezun', devam: 'Devam ediyor', terk: 'Terk' };

/** Düz metin alanlar (sütun = alan adı). */
export const PLAIN_FIELDS = [
  'gender', 'nationality', 'military_status', 'marital_status', 'children_count',
  'address_line1', 'address_line2', 'city', 'country', 'postal_code', 'home_phone',
  'personal_email', 'personal_phone', 'emergency_name', 'emergency_phone', 'emergency_relation',
  'bank_name', 'account_type',
] as const;
/** Şifreli alanlar: istekteki ad → sütun. */
export const SECRET_FIELDS = { national_id: 'national_id_enc', disability: 'disability_enc', account_no: 'account_no_enc', iban: 'iban_enc' } as const;
export type SecretField = keyof typeof SECRET_FIELDS;

/** Müdürün (ekibi için) görebildiği alanlar: iletişim ve acil durum. */
export const MANAGER_FIELDS = ['personal_email', 'personal_phone', 'emergency_name', 'emergency_phone', 'emergency_relation'];

/** T.C. kimlik numarası: 11 hane, ilk hane 0 değil, 10. ve 11. haneler sağlama. */
export function validTCKN(s: string): boolean {
  if (!/^[1-9]\d{10}$/.test(s)) return false;
  const d = [...s].map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  if ((((odd * 7 - even) % 10) + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

export const normalizeIban = (s: string) => s.replace(/\s+/g, '').toUpperCase();
/** IBAN: ISO 13616 mod-97; TR için 26 karakter. */
export function validIban(raw: string): boolean {
  const s = normalizeIban(raw);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  if (s.startsWith('TR') && s.length !== 26) return false;
  const moved = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of moved) {
    const v = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const c of v) rem = (rem * 10 + Number(c)) % 97;
  }
  return rem === 1;
}

/** "TR12 0006 …" gibi okunur IBAN. */
export const formatIban = (s: string) => normalizeIban(s).replace(/(.{4})/g, '$1 ').trim();

/** Son 4 karakter görünür; engel derecesi tamamen gizli. */
export function mask(field: SecretField, value: string | null): string | null {
  if (!value) return null;
  if (field === 'disability') return '••••';
  const v = field === 'iban' ? normalizeIban(value) : value;
  return `${'•'.repeat(Math.max(4, v.length - 4))}${v.slice(-4)}`;
}

const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
const isPhone = (s: string) => /^\+?[\d\s()-]{7,20}$/.test(s);

/** İstek gövdesini doğrular; yalnızca gönderilen alanlar döner (null = temizle). */
export function cleanProfile(b: Record<string, unknown>) {
  const plain: Record<string, string | number | null> = {};
  const secret: Partial<Record<SecretField, string | null>> = {};
  const str = (k: string, max = 200) => {
    const v = b[k];
    if (v === null || v === '') return null;
    if (typeof v !== 'string') throw new HttpError(400, `${k} metin olmalı`);
    return v.trim().slice(0, max) || null;
  };
  const oneOf = (k: string, list: readonly string[]) => {
    const v = str(k, 40);
    if (v !== null && !list.includes(v)) throw new HttpError(400, `${k}: ${list.join(' | ')}`);
    return v;
  };
  for (const k of PLAIN_FIELDS) {
    if (b[k] === undefined) continue;
    if (k === 'gender') plain[k] = oneOf(k, GENDERS);
    else if (k === 'military_status') plain[k] = oneOf(k, MILITARY);
    else if (k === 'marital_status') plain[k] = oneOf(k, MARITAL);
    else if (k === 'account_type') plain[k] = oneOf(k, ACCOUNT_TYPES);
    else if (k === 'children_count') {
      const v = b[k];
      if (v === null || v === '') plain[k] = null;
      else {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 0 || n > 20) throw new HttpError(400, 'Çocuk sayısı 0–20 arasında olmalı');
        plain[k] = n;
      }
    } else {
      const v = str(k, k.startsWith('address') ? 300 : 120);
      if (v && k === 'personal_email' && !isEmail(v)) throw new HttpError(400, 'Kişisel e-posta geçerli değil');
      if (v && /phone/.test(k) && !isPhone(v)) throw new HttpError(400, 'Telefon numarası geçerli değil');
      plain[k] = k === 'personal_email' && v ? v.toLowerCase() : v;
    }
  }
  if (b.national_id !== undefined) {
    const v = str('national_id', 20);
    const foreign = typeof b.nationality === 'string' && b.nationality.trim() && b.nationality.trim() !== 'Türkiye';
    if (v && !foreign && !validTCKN(v)) throw new HttpError(400, 'T.C. kimlik numarası geçerli değil');
    if (v && foreign && !/^[A-Z0-9-]{5,20}$/i.test(v)) throw new HttpError(400, 'Kimlik numarası geçerli değil');
    secret.national_id = v;
  }
  if (b.disability !== undefined) secret.disability = oneOf('disability', DISABILITY);
  if (b.account_no !== undefined) {
    const v = str('account_no', 40);
    if (v && !/^[\d\s-]{4,34}$/.test(v)) throw new HttpError(400, 'Hesap numarası yalnızca rakam içermeli');
    secret.account_no = v;
  }
  if (b.iban !== undefined) {
    const v = str('iban', 40);
    if (v && !validIban(v)) throw new HttpError(400, 'IBAN geçerli değil (TR ile başlayan 26 karakter)');
    secret.iban = v ? normalizeIban(v) : null;
  }
  return { plain, secret };
}

// ── Şifreleme: belge anahtarından alan şifreleme için ayrı, şirkete özel anahtar türetilir
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function piiKey(master: string, tid: string) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(master), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode(tid), info: new TextEncoder().encode('rita-pii-v1') },
    raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}
/** "v1.<iv>.<şifreli>"; çalışan + alan adı ek veri olarak bağlanır (başka kayda taşınamaz). */
export async function sealField(master: string, tid: string, employeeId: string, field: string, value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(`${employeeId}:${field}`) }, await piiKey(master, tid), new TextEncoder().encode(value));
  return `v1.${b64(iv)}.${b64(new Uint8Array(ct))}`;
}
export async function openField(master: string, tid: string, employeeId: string, field: string, sealed: string | null): Promise<string | null> {
  if (!sealed) return null;
  const [, iv, ct] = sealed.split('.');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: new TextEncoder().encode(`${employeeId}:${field}`) }, await piiKey(master, tid), unb64(ct));
  return new TextDecoder().decode(pt);
}

/** Özlük doluluk oranı: hangi alanlar dolu, hangileri eksik (askerlik yalnızca T.C. vatandaşı erkekler için sayılır). */
export const COMPLETION_FIELDS: [string, string][] = [
  ['birth_date', 'Doğum tarihi'], ['gender', 'Cinsiyet'], ['nationality', 'Uyruk'], ['national_id', 'Kimlik numarası'],
  ['disability', 'Engel durumu'], ['military_status', 'Askerlik durumu'], ['education', 'Eğitim'],
  ['marital_status', 'Medeni hal'], ['children_count', 'Çocuk sayısı'],
  ['address_line1', 'Adres'], ['city', 'Şehir'], ['country', 'Ülke'], ['postal_code', 'Posta kodu'],
  ['personal_email', 'Kişisel e-posta'], ['personal_phone', 'Kişisel telefon'],
  ['emergency_name', 'Acil durum kişisi'], ['emergency_phone', 'Acil durum telefonu'], ['emergency_relation', 'Yakınlık derecesi'],
  ['bank_name', 'Banka adı'], ['account_type', 'Hesap tipi'], ['iban', 'IBAN'],
  ['hire_date', 'İşe giriş tarihi'], ['phone', 'İş telefonu'], ['department', 'Birim'],
];
export function completion(filled: Record<string, unknown>) {
  const applies = (k: string) => k !== 'military_status' || (filled.gender === 'erkek' && (!filled.nationality || filled.nationality === 'Türkiye'));
  const list = COMPLETION_FIELDS.filter(([k]) => applies(k));
  const has = (v: unknown) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length);
  const missing = list.filter(([k]) => !has(filled[k])).map(([k, l]) => ({ key: k, label: l }));
  return { total: list.length, done: list.length - missing.length, percent: Math.round(((list.length - missing.length) / list.length) * 100), missing };
}
