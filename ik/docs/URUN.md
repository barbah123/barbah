# Ürün: Çok şirketli İK ve giriş-çıkış (SaaS)

Bu belge, uygulamanın yalnızca kendi şirketimiz için değil, **başka şirketlere abonelikle satılan bir
ürün** olarak nasıl kurgulandığını anlatır: müşteri yolculuğu, paketler, platform yönetimi ve ileride
yapılacaklar.

## 1. Konumlandırma

**Hedef müşteri:** Türkiye'de 5–300 çalışanlı KOBİ'ler. Ofis, mağaza, atölye ve şube yapıları.

**Çözülen problem:** Kâğıt imza föyü, Excel puantaj ve pahalı kart okuyucu/PDKS donanımı. Donanım
gerekmez; çalışanın telefonu ve şirketin Wi-Fi'ı yeterlidir.

**Farklılaştıran özellikler**

| Özellik | Neden önemli |
|---|---|
| Donanımsız doğrulama (şirket IP + Wi-Fi erişim noktası + GPS) | Kart okuyucu maliyeti yok, kurulum 2 dakika |
| Cihaz eşleme | "Arkadaşım benim yerime basar" sorunu çözülür |
| Reddetmeyen, "onaya düşüren" doğrulama | Sahada/mobil veriyle çalışan da kayıt yapabilir, yönetici karar verir |
| Akıllı hatırlatmalar | Sabah giriş yapmayana bir kez, mesai bitiminde içeride görünene çıkış hatırlatması gider. Tatil ve arife günlerini bilir |
| Türkiye'ye özel takvim | Resmi tatiller, arife yarım günleri, 4857 sayılı İş Kanunu altyapısı |
| KVKK hazır | Aydınlatma metni şablonu, onay kaydı, sürekli konum takibi yok, uygulama içinden hesap silme |
| Excel puantaj | Muhasebeye/bordroya doğrudan verilebilir |

## 2. Müşteri yolculuğu

```
Mağazadan indir → "Şirketim için yeni hesap oluştur" → 30 gün ücretsiz deneme başlar
   │
   ├─ KVKK metnini onayla (yönetici de bir çalışandır)
   ├─ İşyeri ve ağ ayarları: ofisteyken 2 butonla konum + şirket IP + Wi-Fi kaydı
   ├─ Şirket ayarları: çalışma günleri, mesai saatleri, hatırlatma saatleri
   └─ Çalışanlar → + Ekle → aktivasyon kodu → WhatsApp/SMS ile gönder
          │
          └─ Çalışan: uygulamayı indir → "Aktivasyon kodum var" → kendi parolası → KVKK onayı → giriş-çıkış
```

- **Parolayı yönetici belirlemez.** Çalışan, tek kullanımlık ve 7 gün geçerli bir kodla kendi parolasını
  oluşturur. Parolasını unutan çalışan için yönetici aynı ekrandan yeni kod üretir. E-posta altyapısı
  gerekmez; kod WhatsApp ile iletilir.
- Deneme bitince hesap **salt okunur** olur: kayıtlar görüntülenebilir, yeni giriş-çıkış alınmaz.
  Ödemesi geciken müşteriye 7 gün ek süre tanınır.

## 3. Roller

| Rol | Kim | Yetki |
|---|---|---|
| Yönetici (admin) | Şirket sahibi | Her şey, şirketi silme, admin atama |
| İK | İK sorumlusu | Çalışanlar, ayarlar, puantaj, manuel kayıt |
| Müdür | Ekip lideri | Doğrudan bağlı çalışanlarının günlük durumu, onaylar, cihaz onayı |
| Çalışan | Herkes | Kendi giriş-çıkışı, geçmişi, hesap ayarları |

## 4. Paketler (öneri)

Teknik limitler `backend/src/lib/plans.ts` dosyasında tanımlı. Fiyatlar satış stratejisine göre
belirlenecek; aşağıdaki yapı aktif çalışan başına aylık fiyatlandırmaya göre kurgulandı.

| Paket | Çalışan sınırı | İçerik |
|---|---|---|
| Deneme | 25 | 30 gün, tüm özellikler |
| Başlangıç | 25 | Giriş-çıkış, puantaj, hatırlatmalar |
| İşletme | 150 | + Çoklu işyeri, müdür rolü, (yakında) izin yönetimi |
| Kurumsal | Sınırsız | + Özel KVKK metni, SSO, API/webhook, öncelikli destek |

Koltuk sınırına gelindiğinde yeni çalışan eklenemez; uygulama "paketinizi yükseltin" der.

### Ödeme alma

- **Şu an (ilk müşteriler):** Manuel faturalama. Platform yöneticisi
  `PUT /platform/tenants/:id/subscription` ile paketi ve dönem sonunu ayarlar.
- **Sonraki adım:** iyzico abonelik veya Stripe Billing entegrasyonu, **web üzerinden**. Webhook
  `subscriptions` tablosunu günceller (`provider`, `provider_ref` alanları hazır).
- **Apple kuralı:** Ürün şirketlere satılan bir kurumsal hizmet olduğu için ödeme uygulama dışında alınır
  (App Store Kılavuzu 3.1.3(c), "Enterprise Services"). Bu yüzden iOS uygulamasında satın alma butonu
  veya ödeme sayfası linki yoktur; uygulama yalnızca "destek ekibiyle iletişime geçin" der. Bu kurala
  uyulmazsa uygulama App Store incelemesinde reddedilir.

## 5. Platform yönetimi (bizim tarafımız)

`PLATFORM_ADMIN_EMAILS` secret'ında e-postası bulunan kullanıcılar şunları yapabilir:

| Uç nokta | İş |
|---|---|
| `GET /platform/tenants` | Tüm müşteriler: paket, çalışan sayısı, son aktivite (churn takibi) |
| `PUT /platform/tenants/:id/subscription` | Paket, durum, koltuk sınırı ve dönem sonu ataması |
| `POST /platform/holidays` | Ülke geneli tatil ekleme. Her yıl dini bayramlar buradan eklenir (2026–2027 hazır) |

> **Yıllık iş:** Her Ocak ayında yeni yılın Ramazan ve Kurban bayramı tarihleri (arife yarım günleri
> dahil) Diyanet takviminden eklenmeli. Sabit tarihli tatiller kodda otomatik hesaplanır.

## 6. Çok şirketlilik ve veri izolasyonu

- Her tabloda `tenant_id` bulunur. Her sorgu, oturumdaki `tid` ile filtrelenir. Bir şirketin
  kullanıcısı başka şirketin kaydını ID bilse bile göremez.
- Oturum her istekte veritabanından doğrulanır: pasife alınan çalışan, silinen şirket ve değişen rol
  anında etkili olur.
- Yapılan tüm değişiklikler `audit_log` tablosuna yazılır.
- Şirket silindiğinde erişim hemen kapanır, veriler 30 gün sonra kalıcı olarak silinir. Bu 30 gün,
  yanlışlıkla silmeye karşı geri dönüş penceresidir.

## 7. Hatırlatmalar nasıl çalışır?

| | Sabah | Akşam |
|---|---|---|
| Varsayılan saat | 08:45 | 18:00 |
| Kime | O gün henüz giriş yapmamış aktif çalışanlar | Son kaydı "giriş" olan, yani hâlâ içeride görünenler |
| Ne zaman | Yalnızca şirketin çalışma günlerinde | Yalnızca çalışma günlerinde; arifede 13:00 |
| Sıklık | Çalışan başına günde **en fazla bir kez** | Günde en fazla bir kez |

- Şirket bu saatleri ve hatırlatmaları açıp kapamayı **Şirket ayarları** ekranından yönetir.
- Sunucu 5 dakikada bir çalışır. Saat gelince 90 dakika boyunca telafi penceresi açık kalır, böylece
  kaçırılan bir tur bildirimi düşürmez. `reminder_log` tablosu da aynı gün ikinci bildirimi engeller.
- Bildirimler sunucudan gönderilir, telefonda zamanlanmaz. Bu sayede gerçek duruma göre karar
  verilir: giriş yapmış olana sabah bildirimi gitmez. Arka plan konum izni de gerekmez; bu hem App
  Store incelemesini hem de KVKK uyumunu kolaylaştırır.
- Yönetici/İK'ya ayrıca anlık bildirim gider: doğrulanamayan giriş-çıkış, yeni cihaz talebi, hesap
  silme talebi. Çalışana da kaydı onaylanınca veya reddedilince bildirim gider.

## 8. Yol haritası

| Sıra | Konu | Satışa etkisi |
|---|---|---|
| 1 | **Web yönetim paneli** (Next.js veya Expo web): çalışan listesi, puantaj tablosu, Excel ile toplu içe aktarma | İK kullanıcıları masaüstünde çalışır; satışta en çok sorulan özellik |
| 2 | **Online ödeme** (iyzico/Stripe, web) + otomatik fatura (e-Arşiv entegratörü) | Self-servis satış |
| 3 | **İzin yönetimi** (Faz 2): hak ediş, onay zinciri, takvim. Puantajda "izinli" görünür, izinliye hatırlatma gitmez | Kolay İK'nın çekirdek modülü |
| 4 | Vardiya planı, fazla mesai hesabı, aylık puantaj kapanışı | Üretim/perakende müşterileri |
| 5 | E-posta altyapısı (Resend/SES): davet ve şifre sıfırlama e-postası, aylık özet | Daha az manuel iş |
| 6 | Çalışan kayıt düzeltme talebi ("çıkış yapmayı unuttum") | Yönetici yükü azalır |
| 7 | Geofence ile isteğe bağlı otomatik hatırlatma, NFC/QR ile şube girişi | Saha ekipleri |
| 8 | Bordro (Faz 5), SSO (Google/Microsoft), API + webhook | Kurumsal paket |
