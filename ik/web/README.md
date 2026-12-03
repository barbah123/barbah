# Rita — Web yönetim paneli (React + Vite)

Yönetici ve İK için web paneli: ana sayfa (bugünkü giriş-çıkış, onaylar), çalışanlar (kart/liste/organizasyon,
toplu ekleme, profil, vize belgeleri) ve 12 bölümlü Ayarlar. Rita sunucusuna (`ik/backend`) bağlanır.

## Çalıştırma

```bash
npm install
VITE_API_URL=http://localhost:8787 npm run dev   # sunucuya bağlı (giriş ekranı açılır)
VITE_PREVIEW=1 npm run dev                       # sunucusuz, örnek veriyle önizleme
```

Çalışan rolündeki hesaplar panele giremez (mobil uygulamaya yönlendirilir). Görünen işlemler `/me` içindeki
`permissions` listesine ve şirketin Roller ve yetkiler ayarına göre sunucuda da denetlenir.

## Yapı

```
src/
  styles/tokens.css      # Renk, tipografi, boşluk — arita logo paleti (lacivert #2B5A82, turkuaz #37A0BC)
  styles/global.css      # Sidebar, card, button, tag, form, tabs sınıfları
  components/Layout.jsx  # Sol menü + içerik alanı (React Router Outlet)
  components/ui.jsx      # Card, Button, Avatar, Tag, KpiCard, Progress, KV
  pages/Dashboard.jsx    # Ana ekran (KPI, onay kuyruğu, bugün kim yok, yaklaşan tarihler)
  pages/EmployeeProfile.jsx  # Çalışan profili; sekme ve ay adreste (?sekme=giris-cikis&ay=2026-11)
  pages/Reports.jsx      # Aylık giriş-çıkış raporu + çalışan onay durumu, Excel, yazdır
  components/MonthTimesheet.jsx  # Profildeki Giriş-Çıkış sekmesi: günler, onay kanıtı, itiraz yanıtı, yazdırılabilir rapor
  data/timesheet.js      # Aylık puantaj / rapor istemcisi (önizlemede örnek onaylar)
  pages/LeaveRequest.jsx # İzin talebi formu + gönderildi durumu
  data/api.js            # Sunucu istemcisi, oturum (localStorage), LIVE / önizleme anahtarı
  data/store.js          # Çalışanlar + vize belgeleri (canlıda sunucudan)
  data/settings.js       # Ayarlar + denetim kaydı (canlıda /tenant, /workplaces, /tenant/holidays, /tenant/kvkk, /tenant/audit)
  data/mock.js           # Önizleme için örnek veri
  pages/Login.jsx, pages/LiveDashboard.jsx, pages/settings/*
src/assets/arita-logo.jpg
```

## Notlar

- Stil için harici kütüphane yok; tüm tokenlar `tokens.css`'te. Tailwind/MUI'ye geçilecekse önce bu tokenlar taşınır.
- Next.js'e taşımak için `pages/` dosyaları `app/` route'larına, `Layout.jsx` kök layout'a alınır; `NavLink` → `Link` + `usePathname`.
- İzin talebi, bakiye, bordro, zimmet ve notlar henüz örnek gösterimdir (izin modülü Faz 2).
- Bordro / Organizasyon menüleri canlıda gizlidir; önizlemede ana sayfaya döner.
