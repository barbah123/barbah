// Örnek veri — API bağlanınca bu dosya servis katmanıyla değişecek.

export const currentUser = { name: 'Barbah', role: 'Yönetici' };

// Profil sayfasında henüz girilmemiş alanlar için boş değerler.
const blank = {
  office: 'İstanbul Ofis', birthDate: '—', phone: '—', address: '—',
  emergency: { name: '—', relation: '—', phone: '—' },
  history: [], leaves: [], documents: [], assets: [], notes: [], team: [],
  leaveBalance: { annual: { used: 0, total: 14 }, excuse: { used: 0, total: 3 } },
};
const person = (p) => ({
  ...blank, ...p,
  job: { workType: 'Tam zamanlı', contract: 'Belirsiz süreli', ...p.job },
});

export const departments = ['Yönetim', 'Ürün', 'Yazılım', 'Satış', 'İK'];
export const roleLabels = { admin: 'Yönetici', hr: 'İK', manager: 'Müdür', employee: 'Çalışan' };

export const employees = [
  person({
    id: 0, name: 'Barbah Yönetici', title: 'Genel Müdür', department: 'Yönetim', sicil: '00001', manager: '—',
    email: 'barbah@arita.com.tr', role: 'admin', status: 'active', startISO: '2019-02-01',
    job: { startDate: '1 Şubat 2019', tenure: '7 yıl 10 ay' }, team: ['Ayşe Çelik', 'Selin Arslan'],
  }),
  { role: 'manager', status: 'active', startISO: '2022-03-14', ...{
    id: 1, name: 'Ayşe Çelik', title: 'Ürün Yöneticisi', department: 'Ürün', office: 'İstanbul Ofis',
    sicil: '00123', manager: 'Barbah Yönetici', birthDate: '6 Aralık 1994', email: 'ayse.celik@arita.com.tr',
    phone: '+90 5xx xxx xx xx', address: 'Kadıköy, İstanbul',
    emergency: { name: 'Murat Çelik', relation: 'Eş', phone: '+90 5xx xxx xx xx' },
    job: { startDate: '14 Mart 2022', tenure: '4 yıl 8 ay', workType: 'Tam zamanlı · Hibrit', contract: 'Belirsiz süreli' },
    history: [
      { range: 'Mar 2025 →', title: 'Ürün Yöneticisi' },
      { range: 'Mar 2022 – Mar 2025', title: 'Ürün Uzmanı' },
    ],
    leaveBalance: { annual: { used: 5, total: 14 }, excuse: { used: 1, total: 3 } },
    leaves: [
      { range: '22–26 Ara 2026', type: 'Yıllık izin', days: '5 gün', status: 'pending' },
      { range: '3 Eki 2026', type: 'Mazeret', days: 'yarım gün', status: 'approved' },
      { range: '11–22 Ağu 2026', type: 'Yıllık izin', days: '10 gün', status: 'approved' },
    ],
    documents: [
      { name: 'İş Sözleşmesi', meta: 'PDF · 14 Mar 2022' },
      { name: 'Kimlik Fotokopisi', meta: 'PDF · 14 Mar 2022' },
      { name: 'SGK İşe Giriş', meta: 'PDF · 14 Mar 2022' },
      { name: 'KVKK Onayı', meta: 'PDF · imzalı' },
    ],
    assets: [
      { name: 'Dizüstü', meta: 'MacBook Pro 14" · ARTA-NB-031' },
      { name: 'Telefon', meta: 'iPhone 15 · ARTA-TEL-012' },
      { name: 'Kart', meta: 'Ofis giriş kartı #0123' },
    ],
    notes: [
      { who: 'Barbah · 2 Ara', text: "Q1'de terfi değerlendirmesi planlandı." },
      { who: 'İK · 15 Eki', text: 'Yıllık performans görüşmesi tamamlandı.' },
    ],
    team: ['Can Öztürk', 'Elif Kaya', 'Mert Demir'],
  } },
  person({
    id: 2, name: 'Can Öztürk', title: 'Yazılım Geliştirici', department: 'Yazılım', sicil: '00141', manager: 'Ayşe Çelik',
    email: 'can@arita.com.tr', role: 'employee', status: 'active', startISO: '2026-10-01',
    job: { startDate: '1 Ekim 2026', tenure: '2 ay' }, notes: [{ who: 'İK · 1 Eki', text: 'Deneme süresi 8 Aralık\'ta bitiyor.' }],
  }),
  person({
    id: 3, name: 'Elif Kaya', title: 'Yazılım Geliştirici', department: 'Yazılım', sicil: '00117', manager: 'Ayşe Çelik',
    email: 'elif@arita.com.tr', role: 'employee', status: 'active', startISO: '2023-06-05',
    job: { startDate: '5 Haziran 2023', tenure: '3 yıl 6 ay' }, leaveBalance: { annual: { used: 9, total: 14 }, excuse: { used: 0, total: 3 } },
  }),
  person({
    id: 4, name: 'Mert Demir', title: 'Satış Uzmanı', department: 'Satış', sicil: '00128', manager: 'Ayşe Çelik',
    email: 'mert@arita.com.tr', role: 'employee', status: 'active', startISO: '2024-01-15',
    job: { startDate: '15 Ocak 2024', tenure: '2 yıl 10 ay' },
  }),
  person({
    id: 5, name: 'Zeynep Tekin', title: 'Satış Uzmanı', department: 'Satış', sicil: '00145', manager: 'Mert Demir',
    email: 'zeynep@arita.com.tr', role: 'employee', status: 'invited', startISO: '2026-11-10',
    job: { startDate: '10 Kasım 2026', tenure: '3 hafta' },
  }),
  person({
    id: 6, name: 'Selin Arslan', title: 'İK Uzmanı', department: 'İK', sicil: '00098', manager: 'Barbah Yönetici',
    email: 'selin@arita.com.tr', role: 'hr', status: 'active', startISO: '2021-09-01',
    job: { startDate: '1 Eylül 2021', tenure: '5 yıl 3 ay' },
  }),
  person({
    id: 7, name: 'Burak Yıldız', title: 'Saha Satış Temsilcisi', department: 'Satış', sicil: '00133', manager: 'Mert Demir',
    office: 'Ankara Şube', email: 'burak@arita.com.tr', role: 'employee', status: 'active', startISO: '2025-04-07',
    job: { startDate: '7 Nisan 2025', tenure: '1 yıl 8 ay' },
  }),
];

export const dashboard = {
  kpis: [
    { label: 'Toplam Çalışan', value: 8, hint: '+2 bu ay', hintOk: true },
    { label: 'Bugün İzinli', value: 4, hint: '2 yıllık, 2 rapor' },
    { label: 'Bekleyen Onay', value: 3, hint: 'İzin ve masraf', warn: true },
    { label: 'Bu Ay Doğum Günü', value: 5, hint: 'Sıradaki: 6 Aralık' },
  ],
  approvals: [
    { id: 1, name: 'Ayşe Çelik', what: 'Yıllık izin · 22–26 Aralık (5 gün)' },
    { id: 2, name: 'Can Öztürk', what: 'Masraf talebi · 1.250 ₺ seyahat' },
    { id: 3, name: 'Zeynep Tekin', what: 'Mazeret izni · 9 Aralık (yarım gün)' },
  ],
  outToday: [
    { name: 'Elif Kaya', meta: "Yıllık izin · 5 Aralık'a kadar" },
    { name: 'Mert Demir', meta: 'Yıllık izin · yarın dönüyor' },
    { name: 'Selin Arslan', meta: 'Sağlık raporu' },
    { name: 'Burak Yıldız', meta: 'Sağlık raporu' },
  ],
  upcoming: [
    { date: '6 Ara', text: 'Ayşe Çelik — doğum günü', tone: 'warn' },
    { date: '8 Ara', text: 'Can Öztürk — deneme süresi bitiyor', tone: 'ok' },
    { date: '15 Ara', text: 'Aralık bordrosu hazırlanacak', tone: 'ok' },
    { date: '20 Ara', text: '3 çalışanın iş sözleşmesi yenileniyor', tone: 'warn' },
  ],
  newHires: [
    { name: 'Can Öztürk', meta: 'Yazılım Geliştirici · 2 ay önce', onboarding: 80 },
    { name: 'Zeynep Tekin', meta: 'Satış Uzmanı · 3 hafta önce', onboarding: 35 },
  ],
};

export const leaveTypes = [
  { id: 'annual', label: 'Yıllık İzin' },
  { id: 'excuse', label: 'Mazeret İzni' },
  { id: 'sick', label: 'Sağlık Raporu' },
  { id: 'unpaid', label: 'Ücretsiz İzin' },
];
