# Rita — Web yönetim paneli (React + Vite)

Design canvas'taki 3 ekranın birebir kod karşılığı: Ana Ekran, Çalışan Profili, İzin Talebi.

## Çalıştırma

```bash
npm install
npm run dev
```

## Yapı

```
src/
  styles/tokens.css      # Renk, tipografi, boşluk — arita logo paleti (lacivert #2B5A82, turkuaz #37A0BC)
  styles/global.css      # Sidebar, card, button, tag, form, tabs sınıfları
  components/Layout.jsx  # Sol menü + içerik alanı (React Router Outlet)
  components/ui.jsx      # Card, Button, Avatar, Tag, KpiCard, Progress, KV
  pages/Dashboard.jsx    # Ana ekran (KPI, onay kuyruğu, bugün kim yok, yaklaşan tarihler)
  pages/EmployeeProfile.jsx  # Çalışan profili, 6 sekme
  pages/LeaveRequest.jsx # İzin talebi formu + gönderildi durumu
  data/mock.js           # Örnek veri — API gelince servis katmanıyla değişecek
src/assets/arita-logo.jpg
```

## Notlar

- Stil için harici kütüphane yok; tüm tokenlar `tokens.css`'te. Tailwind/MUI'ye geçilecekse önce bu tokenlar taşınır.
- Next.js'e taşımak için `pages/` dosyaları `app/` route'larına, `Layout.jsx` kök layout'a alınır; `NavLink` → `Link` + `usePathname`.
- İş günü hesabı, bakiye ve onay akışı şu an sabit; backend'e bağlanacak noktalar `TODO` ile işaretli.
- Menüdeki Bordro / Organizasyon / Raporlar / Ayarlar henüz sayfasız; `App.jsx`'te route eklenince açılır.
