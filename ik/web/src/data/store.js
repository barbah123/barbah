// Çalışan ve vize belgesi deposu. Canlıda sunucudan yüklenir (LIVE), önizlemede bellekteki örnek veriyle çalışır;
// sayfalar yalnızca buradaki fonksiyonları kullanır.
import { useEffect, useSyncExternalStore } from 'react';
import { departments as mockDepartments, employees as seed } from './mock';
import { LIVE, request } from './api';

let employees = LIVE ? [] : seed;
let loaded = !LIVE;
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };

export const useEmployees = () => useSyncExternalStore(subscribe, () => employees);
export const useEmployeesLoaded = () => useSyncExternalStore(subscribe, () => loaded);
export const findEmployee = (id) => employees.find((e) => String(e.id) === String(id));

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
export const formatDate = (iso) => {
  const [y, m, d] = (iso || '').split('-').map(Number);
  return y ? `${d} ${MONTHS[m - 1]} ${y}` : '—';
};

// Aktivasyon kodu: sunucudaki gibi karışması kolay harfler (0/O, 1/I) olmadan 10 karakter.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const inviteCode = () => Array.from({ length: 10 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');

function addEmployeePreview(f) {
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
let docs = LIVE ? [] : [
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
function addDocPreview(employeeId, file, meta) {
  docs = [...docs, {
    id: 'd' + Date.now(), employeeId, title: meta.title || 'Vize belgesi', country: meta.country || '', validUntil: meta.validUntil || '',
    fileName: file.name, type: file.type === 'application/pdf' ? 'PDF' : 'Fotoğraf', size: file.size, createdAt: Date.now(), openedAt: null, uploadedBy: 'Barbah Yönetici',
  }];
  docEmit();
}
export async function addDoc(employeeId, file, meta) {
  if (!LIVE) return addDocPreview(employeeId, file, meta);
  const form = new FormData();
  form.append('file', file);
  form.append('title', meta.title || 'Vize belgesi');
  if (meta.country) form.append('country', meta.country);
  if (meta.validUntil) form.append('valid_until', meta.validUntil);
  await request(`/employees/${employeeId}/documents`, { method: 'POST', form });
  await loadDocs(employeeId);
}
export async function removeDoc(id) {
  if (LIVE) {
    const d = docs.find((x) => x.id === id);
    await request(`/employees/${d.employeeId}/documents/${id}`, { method: 'DELETE' });
  }
  docs = docs.filter((d) => d.id !== id);
  docEmit();
}

// ---------------------------------------------------------------- Canlı (sunucu)
const blank = {
  birthDate: '—', address: '—', emergency: { name: '—', relation: '—', phone: '—' },
  history: [], leaves: [], documents: [], assets: [], notes: [],
  leaveBalance: { annual: { used: 0, total: 14 }, excuse: { used: 0, total: 3 } },
};
export const WORK = {
  full_time: 'Tam zamanlı', part_time: 'Yarı zamanlı', intern: 'Stajyer', contractor: 'Sözleşmeli',
  belirsiz_sureli: 'Belirsiz süreli', belirli_sureli: 'Belirli süreli', stajyer: 'Stajyer',
};
export const WORK_MODE = { ofis: 'Ofis', uzaktan: 'Uzaktan', hibrit: 'Hibrit', saha: 'Saha' };
function tenure(iso) {
  if (!iso) return '—';
  const [y, m] = iso.split('-').map(Number);
  const now = new Date();
  const months = (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m);
  if (months < 1) return 'Yeni';
  const yy = Math.floor(months / 12), mm = months % 12;
  return [yy && `${yy} yıl`, mm && `${mm} ay`].filter(Boolean).join(' ');
}
let departments = [];
let workplaces = [];
/** Düzenleme formları için seçenekler (canlıda sunucudan) */
export const departmentList = () => (LIVE ? departments : mockDepartments.map((name) => ({ id: name, name })));
export const workplaceList = () => (LIVE ? workplaces : [{ id: 'İstanbul Ofis', name: 'İstanbul Ofis' }]);
/** Birim adları: canlıda sunucudaki birimler, önizlemede örnek liste. */
export const departmentNames = () => (LIVE ? departments.map((d) => d.name) : mockDepartments);

export async function loadEmployees() {
  const [rows, deps, wps] = await Promise.all([
    request('/employees?status=all'),
    request('/departments').catch(() => []),
    request('/workplaces').catch(() => []),
  ]);
  departments = deps;
  workplaces = wps;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const wpName = new Map(wps.map((w) => [w.id, w.name]));
  const full = (r) => (r ? `${r.first_name} ${r.last_name}` : '—');
  employees = rows.map((r) => ({
    ...blank,
    id: r.id,
    name: full(r),
    firstName: r.first_name,
    lastName: r.last_name,
    title: r.title || '—',
    department: r.department_name || '—',
    office: wpName.get(r.workplace_id) || '—',
    sicil: '—',
    manager: r.manager_id ? full(byId.get(r.manager_id)) : '—',
    managerId: r.manager_id,
    departmentId: r.department_id || '',
    workplaceId: r.workplace_id || '',
    employmentType: r.employment_type || '',
    workMode: r.work_mode || '',
    contractEnd: r.contract_end_date || '',
    email: r.email || '—',
    phone: r.phone || '—',
    role: r.role || 'employee',
    hasAccount: !!r.has_account,
    status: r.status === 'passive' ? 'passive' : r.has_account ? 'active' : 'invited',
    startISO: r.hire_date || '',
    birthISO: r.birth_date || '',
    birthDate: formatDate(r.birth_date),
    job: {
      startDate: formatDate(r.hire_date), tenure: tenure(r.hire_date), workType: WORK[r.employment_type] || '—',
      workMode: WORK_MODE[r.work_mode] || '—', contract: r.contract_end_date ? `${formatDate(r.contract_end_date)} tarihine kadar` : '—',
    },
    team: rows.filter((x) => x.manager_id === r.id && x.status === 'active').map(full),
  }));
  loaded = true;
  emit();
  return employees;
}

async function departmentId(name) {
  if (!name || name === '—') return undefined;
  const hit = departments.find((d) => d.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'));
  if (hit) return hit.id;
  const { id } = await request('/departments', { method: 'POST', body: { name } });
  departments = [...departments, { id, name }];
  return id;
}

async function addEmployeeLive(f) {
  const manager = employees.find((e) => e.name === f.manager);
  const body = {
    first_name: f.firstName.trim(),
    last_name: f.lastName.trim(),
    email: f.email.trim() || undefined,
    phone: f.phone?.trim() || undefined,
    title: f.title?.trim() || undefined,
    hire_date: f.start || undefined,
    birth_date: f.birth || undefined,
    department_id: await departmentId(f.department),
    manager_id: manager?.id,
    role: f.role,
  };
  const r = await request('/employees', { method: 'POST', body });
  await loadEmployees();
  return { employee: findEmployee(r.id), code: r.invite?.code ?? '', share: r.invite?.share_text ?? '' };
}

/** Aktivasyon (ilk giriş) ya da parola sıfırlama kodu üret. Kişinin önceki kullanılmamış kodu geçersiz olur. */
export async function createInvite(employee, role) {
  if (LIVE) {
    const r = await request(`/employees/${employee.id}/invite`, { method: 'POST', body: role ? { role } : {} });
    return { code: r.code, share: r.share_text, expiresAt: r.expires_at };
  }
  const code = inviteCode();
  return {
    code,
    expiresAt: Math.floor(Date.now() / 1000) + 7 * 86400,
    share: `Merhaba ${employee.firstName ?? employee.name.split(' ')[0]}, Arita adına Rita uygulamasına davet edildin.\n` +
      `1) Rita'yı App Store / Google Play'den indir\n2) "Aktivasyon kodum var" seçeneğine dokun\n3) Kodun: ${code} (7 gün geçerli)`,
  };
}

/** WhatsApp bağlantısı: Türkiye numaraları 90 ile başlayacak şekilde düzeltilir; numara yoksa kişi seçilerek gönderilir. */
export function whatsappLink(phone, text) {
  let d = String(phone ?? '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 && d.startsWith('5')) d = '90' + d;
  else if (d.length === 11 && d.startsWith('05')) d = '9' + d;
  const t = encodeURIComponent(text);
  return d.length >= 11 ? `https://wa.me/${d}?text=${t}` : `https://wa.me/?text=${t}`;
}

/** Çalışan bilgisini güncelle (ör. işe giriş / doğum tarihi): izin hakkı bunlardan hesaplanır. */
export async function updateEmployee(id, patch) {
  if (LIVE) {
    await request(`/employees/${id}`, { method: 'PUT', body: patch });
    await loadEmployees();
    return;
  }
  employees = employees.map((e) => (String(e.id) !== String(id) ? e : {
    ...e,
    ...(patch.title !== undefined && { title: patch.title || '—' }),
    ...(patch.phone !== undefined && { phone: patch.phone || '—' }),
    ...(patch.email !== undefined && { email: patch.email || '—' }),
    ...(patch.department_id !== undefined && { department: patch.department_id || '—', departmentId: patch.department_id }),
    ...(patch.workplace_id !== undefined && { office: patch.workplace_id || '—', workplaceId: patch.workplace_id }),
    ...(patch.manager_id !== undefined && { managerId: patch.manager_id, manager: employees.find((x) => String(x.id) === String(patch.manager_id))?.name ?? '—' }),
    ...(patch.employment_type !== undefined && { employmentType: patch.employment_type, job: { ...e.job, workType: WORK[patch.employment_type] || '—' } }),
    ...(patch.role !== undefined && { role: patch.role }),
    ...(patch.hire_date !== undefined && { startISO: patch.hire_date, job: { ...e.job, startDate: formatDate(patch.hire_date), tenure: tenure(patch.hire_date) } }),
    ...(patch.birth_date !== undefined && { birthISO: patch.birth_date, birthDate: formatDate(patch.birth_date) }),
  }));
  emit();
}

/** Önizlemede anında, canlıda sunucu yanıtıyla döner; her iki durumda da Promise. */
export const addEmployee = (f) => (LIVE ? addEmployeeLive(f) : Promise.resolve(addEmployeePreview(f)));

// Vize belgeleri (canlı): çalışan başına önbellek
const docsBy = new Map();
const docMap = (employeeId) => (d) => ({
  id: d.id, employeeId, title: d.title, country: d.country || '', validUntil: d.valid_until || '',
  fileName: d.file_name, type: d.content_type === 'application/pdf' ? 'PDF' : 'Fotoğraf', size: d.size,
  createdAt: d.created_at * 1000, openedAt: d.first_downloaded_at ? d.first_downloaded_at * 1000 : null, uploadedBy: d.uploaded_by_name || '—',
});
async function loadDocs(employeeId) {
  const rows = await request(`/employees/${employeeId}/documents`);
  docsBy.set(employeeId, rows.map(docMap(employeeId)));
  docs = [...docsBy.values()].flat();
  docEmit();
}
export function useDocsLoader(employeeId) {
  useEffect(() => { if (LIVE) loadDocs(employeeId).catch(() => {}); }, [employeeId]);
}
