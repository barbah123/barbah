// Bellekteki örnek veri deposu. API bağlanınca bu modül fetch çağrılarıyla değişecek;
// sayfalar yalnızca buradaki fonksiyonları kullandığı için başka yer değişmez.
import { useSyncExternalStore } from 'react';
import { employees as seed } from './mock';

let employees = seed;
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };

export const useEmployees = () => useSyncExternalStore(subscribe, () => employees);
export const findEmployee = (id) => employees.find((e) => String(e.id) === String(id));

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
export const formatDate = (iso) => {
  const [y, m, d] = (iso || '').split('-').map(Number);
  return y ? `${d} ${MONTHS[m - 1]} ${y}` : '—';
};

// Aktivasyon kodu: sunucudaki gibi karışması kolay harfler (0/O, 1/I) olmadan 10 karakter.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const inviteCode = () => Array.from({ length: 10 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');

export function addEmployee(f) {
  const id = Math.max(...employees.map((e) => e.id)) + 1;
  const name = `${f.firstName.trim()} ${f.lastName.trim()}`;
  const e = {
    id, name, title: f.title.trim() || '—', department: f.department || '—', office: f.office || 'İstanbul Ofis',
    sicil: String(id).padStart(5, '0'), manager: f.manager || '—', email: f.email.trim() || '—', phone: f.phone.trim() || '—',
    role: f.role, status: 'invited', startISO: f.start,
    birthDate: '—', address: '—', emergency: { name: '—', relation: '—', phone: '—' },
    job: { startDate: formatDate(f.start), tenure: 'Yeni', workType: 'Tam zamanlı', contract: 'Belirsiz süreli' },
    history: [], leaves: [], documents: [], assets: [], notes: [], team: [],
    leaveBalance: { annual: { used: 0, total: 14 }, excuse: { used: 0, total: 3 } },
  };
  employees = [...employees, e];
  emit();
  const code = inviteCode();
  return {
    employee: e,
    code,
    share: `Merhaba ${f.firstName.trim()}, Arita adına Rita uygulamasına davet edildin.\n` +
      `1) Rita'yı App Store / Google Play'den indir\n2) "Aktivasyon kodum var" seçeneğine dokun\n3) Kodun: ${code} (7 gün geçerli)`,
  };
}

/** Türkçe duyarlı arama: "ayse" → Ayşe, "celik urun" → Ayşe Çelik / Ürün. */
export function fold(s) {
  return (s ?? '').toLocaleLowerCase('tr')
    .replace(/ş/g, 's').replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
}
export const matches = (q, fields) => {
  const hay = fold(fields.filter(Boolean).join(' '));
  return fold(q).split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
};
