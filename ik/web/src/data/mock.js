// Örnek veri — API bağlanınca bu dosya servis katmanıyla değişecek.

export const currentUser = { name: 'Barbah', role: 'Yönetici' };

export const employees = [
  {
    id: 1, name: 'Ayşe Çelik', title: 'Ürün Yöneticisi', department: 'Ürün', office: 'İstanbul Ofis',
    sicil: '00123', manager: 'Barbah', birthDate: '6 Aralık 1994', email: 'ayse.celik@arita.com.tr',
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
  },
];

export const dashboard = {
  kpis: [
    { label: 'Toplam Çalışan', value: 48, hint: '+2 bu ay', hintOk: true },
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
