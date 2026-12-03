// Özlük bilgileri: etiketler, bölüm tanımları, doğrulama ve doluluk hesabı (sunucudaki backend/src/lib/personal.ts ile aynı kurallar).
export const GENDER: Record<string, string> = { erkek: 'Erkek', kadin: 'Kadın', belirtilmemis: 'Belirtmek istemiyor' };
export const MILITARY: Record<string, string> = { tamamlandi: 'Yapıldı', muaf: 'Muaf', tecilli: 'Tecilli', yapilmadi: 'Yapılmadı' };
export const MARITAL: Record<string, string> = { bekar: 'Bekâr', evli: 'Evli', bosanmis: 'Boşanmış', dul: 'Dul' };
export const ACCOUNT: Record<string, string> = { vadesiz: 'Vadesiz hesap', maas: 'Maaş hesabı', diger: 'Diğer' };
export const DISABILITY: Record<string, string> = { yok: 'Yok', 1: '1. derece (%40–59)', 2: '2. derece (%60–79)', 3: '3. derece (%80+)' };
export const EDU_LEVEL: Record<string, string> = { ilkokul: 'İlkokul', ortaokul: 'Ortaokul', lise: 'Lise', onlisans: 'Önlisans', lisans: 'Lisans', yuksek_lisans: 'Yüksek lisans', doktora: 'Doktora' };
export const EDU_STATUS: Record<string, string> = { mezun: 'Mezun', devam: 'Devam ediyor', terk: 'Terk' };
export const SECRET = ['national_id', 'disability', 'account_no', 'iban'] as const;
export const isSecret = (k: string) => (SECRET as readonly string[]).includes(k);

export type FieldDef = {
  k: string; l: string; map?: Record<string, string>; kind?: 'date' | 'number' | 'email' | 'phone' | 'digits' | 'country';
  hide?: boolean; copy?: boolean; ph?: string; when?: (v: Record<string, any>) => boolean;
};
export const SECTIONS: { key: string; title: string; fields: FieldDef[] }[] = [
  { key: 'vatandaslik', title: 'Vatandaşlık', fields: [
    { k: 'birth_date', l: 'Doğum tarihi', kind: 'date' },
    { k: 'gender', l: 'Cinsiyet', map: GENDER },
    { k: 'disability', l: 'Engel derecesi', map: DISABILITY },
    { k: 'nationality', l: 'Uyruğu', kind: 'country' },
    { k: 'national_id', l: 'Kimlik numarası', kind: 'digits', ph: '11 haneli T.C. kimlik no' },
    { k: 'military_status', l: 'Askerlik durumu', map: MILITARY, when: (v) => v.gender === 'erkek' },
  ] },
  { key: 'aile', title: 'Aile', fields: [
    { k: 'marital_status', l: 'Medeni hal', map: MARITAL },
    { k: 'children_count', l: 'Çocuk sayısı', kind: 'number' },
  ] },
  { key: 'adres', title: 'Adres', fields: [
    { k: 'address_line1', l: 'Adres', copy: true },
    { k: 'address_line2', l: 'Adres (devam)' },
    { k: 'city', l: 'Şehir' },
    { k: 'country', l: 'Ülke', kind: 'country' },
    { k: 'postal_code', l: 'Posta kodu', kind: 'digits' },
    { k: 'home_phone', l: 'Ev telefonu', kind: 'phone', copy: true },
  ] },
  { key: 'banka', title: 'Banka hesabı', fields: [
    { k: 'bank_name', l: 'Banka adı' },
    { k: 'account_type', l: 'Hesap tipi', map: ACCOUNT },
    { k: 'account_no', l: 'Hesap numarası', kind: 'digits' },
    { k: 'iban', l: 'IBAN', ph: 'TR00 0000 0000 0000 0000 0000 00' },
  ] },
  { key: 'iletisim', title: 'İletişim', fields: [
    { k: 'personal_email', l: 'E-posta (kişisel)', kind: 'email', hide: true },
    { k: 'personal_phone', l: 'Telefon (kişisel)', kind: 'phone', hide: true },
  ] },
  { key: 'acil', title: 'Acil durum', fields: [
    { k: 'emergency_name', l: 'Adı soyadı' },
    { k: 'emergency_phone', l: 'Telefon', kind: 'phone', copy: true },
    { k: 'emergency_relation', l: 'Yakınlık derecesi', ph: 'Ör. Anne, Eş, Kardeş' },
  ] },
];

export function validTCKN(s: string) {
  if (!/^[1-9]\d{10}$/.test(s)) return false;
  const d = [...s].map(Number);
  if (((((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10) + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}
export const normIban = (s: string) => s.replace(/\s+/g, '').toUpperCase();
export function validIban(raw: string) {
  const s = normIban(raw);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s) || (s.startsWith('TR') && s.length !== 26)) return false;
  let rem = 0;
  for (const ch of s.slice(4) + s.slice(0, 4)) for (const c of ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch) rem = (rem * 10 + Number(c)) % 97;
  return rem === 1;
}
export const fmtIban = (s: string) => normIban(s).replace(/(.{4})/g, '$1 ').trim();
export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
export const isPhone = (s: string) => /^\+?[\d\s()-]{7,20}$/.test(s);
export const mask = (f: string, v: string | null | undefined) => (!v ? null : f === 'disability' ? '••••' : '•'.repeat(Math.max(4, v.length - 4)) + v.slice(-4));

const COMPLETION: [string, string][] = [
  ['birth_date', 'Doğum tarihi'], ['gender', 'Cinsiyet'], ['nationality', 'Uyruk'], ['national_id', 'Kimlik numarası'],
  ['disability', 'Engel durumu'], ['military_status', 'Askerlik durumu'], ['education', 'Eğitim'],
  ['marital_status', 'Medeni hal'], ['children_count', 'Çocuk sayısı'],
  ['address_line1', 'Adres'], ['city', 'Şehir'], ['country', 'Ülke'], ['postal_code', 'Posta kodu'],
  ['personal_email', 'Kişisel e-posta'], ['personal_phone', 'Kişisel telefon'],
  ['emergency_name', 'Acil durum kişisi'], ['emergency_phone', 'Acil durum telefonu'], ['emergency_relation', 'Yakınlık derecesi'],
  ['bank_name', 'Banka adı'], ['account_type', 'Hesap tipi'], ['iban', 'IBAN'],
  ['hire_date', 'İşe giriş tarihi'], ['phone', 'İş telefonu'], ['department', 'Birim'],
];
export function completion(f: Record<string, unknown>) {
  const list = COMPLETION.filter(([k]) => k !== 'military_status' || (f.gender === 'erkek' && (!f.nationality || f.nationality === 'Türkiye')));
  const has = (v: unknown) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length);
  const missing = list.filter(([k]) => !has(f[k])).map(([key, label]) => ({ key, label }));
  return { total: list.length, done: list.length - missing.length, percent: Math.round(((list.length - missing.length) / list.length) * 100), missing };
}
export function eduSummary(edu: { level: string; status: string; school: string; department: string | null; end_year: number | null }[]) {
  const order = Object.keys(EDU_LEVEL);
  const done = edu.filter((e) => e.status === 'mezun').sort((a, b) => order.indexOf(b.level) - order.indexOf(a.level));
  const last = [...edu].sort((a, b) => (b.end_year ?? 9999) - (a.end_year ?? 9999))[0];
  return {
    status: edu.some((e) => e.status === 'devam') ? 'devam' : done.length ? 'mezun' : edu.length ? 'terk' : null,
    highest_level: done[0]?.level ?? null, last_school: last?.school ?? null, last_department: last?.department ?? null,
  };
}
