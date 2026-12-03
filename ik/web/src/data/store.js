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

// --- Vize belgeleri (önizleme: yalnızca bilgiler tutulur, dosya içeriği saklanmaz)
const iso = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ago = (days) => Date.now() - days * 86400000;
let docs = [
  { id: 'd1', employeeId: 1, title: 'Schengen vizesi', country: 'Almanya', validUntil: iso(210), fileName: 'schengen.pdf', type: 'PDF', size: 655000, createdAt: ago(2), openedAt: null, uploadedBy: 'Selin Arslan' },
  { id: 'd2', employeeId: 1, title: 'ABD B1/B2 vizesi', country: 'ABD', validUntil: iso(17), fileName: 'abd-vize.pdf', type: 'PDF', size: 412000, createdAt: ago(40), openedAt: ago(39), uploadedBy: 'Selin Arslan' },
  { id: 'd3', employeeId: 2, title: 'Schengen vizesi', country: 'Hollanda', validUntil: iso(95), fileName: 'schengen-nl.jpg', type: 'Fotoğraf', size: 1830000, createdAt: ago(12), openedAt: ago(11), uploadedBy: 'Barbah Yönetici' },
  { id: 'd4', employeeId: 3, title: 'İngiltere vizesi', country: 'Birleşik Krallık', validUntil: iso(-20), fileName: 'uk-vize.pdf', type: 'PDF', size: 380000, createdAt: ago(200), openedAt: null, uploadedBy: 'Selin Arslan' },
];
const docListeners = new Set();
const docEmit = () => docListeners.forEach((l) => l());
export const useDocs = (employeeId) => {
  const all = useSyncExternalStore((l) => { docListeners.add(l); return () => docListeners.delete(l); }, () => docs);
  return all.filter((d) => d.employeeId === employeeId).sort((a, b) => b.createdAt - a.createdAt);
};
export function addDoc(employeeId, file, meta) {
  docs = [...docs, {
    id: 'd' + Date.now(), employeeId, title: meta.title || 'Vize belgesi', country: meta.country || '', validUntil: meta.validUntil || '',
    fileName: file.name, type: file.type === 'application/pdf' ? 'PDF' : 'Fotoğraf', size: file.size, createdAt: Date.now(), openedAt: null, uploadedBy: 'Barbah Yönetici',
  }];
  docEmit();
}
export function removeDoc(id) { docs = docs.filter((d) => d.id !== id); docEmit(); }
