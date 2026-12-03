# App Store ve Google Play yayın rehberi

Uygulama tek bir mağaza uygulamasıdır; tüm müşteri şirketler aynı uygulamayı indirir ve
hesaplarıyla kendi şirketlerine girer. Derleme ve gönderim **EAS (Expo Application Services)** ile
yapılır, Mac gerekmez.

## 0. Hesaplar (bir kez)

| Hesap | Not |
|---|---|
| **Apple Developer Program**, *Organization* | Yıllık ücretli. Şirket adına açılmalı, **D-U-N-S numarası** gerekir (ücretsiz alınır, birkaç gün sürer). Bireysel hesapla açılırsa mağazada satıcı adı olarak kişi adı görünür. |
| **Google Play Console**, *Organization* | Tek seferlik ücret. **Kuruluş hesabı açın:** Kasım 2023'ten sonra açılan *kişisel* hesaplar, üretime çıkmadan önce 12 test kullanıcısıyla 14 günlük kapalı test yapmak zorunda. Kuruluş hesabında D-U-N-S istenir. |
| **Expo hesabı** | `eas` CLI ile giriş yapılır. Push bildirim ve derleme altyapısı buradan yönetilir. |
| **Firebase projesi** | Android bildirimleri (FCM) için gereklidir. Ücretsiz. |

## 1. Projeyi EAS'a bağlama

```bash
cd ik/mobile
npm install -g eas-cli
eas login
eas init                       # app.json'daki extra.eas.projectId'yi gerçek ID ile değiştirir
```

`app.json` içinde kontrol edilecekler:
- `ios.bundleIdentifier` / `android.package`: `com.barbah.ik`. Marka belli olunca değiştirin; **ilk
  yayından sonra değiştirilemez.**
- `name`: Mağazada görünen ad. Marka adı belirlenince güncelleyin.
- `extra.apiUrl` ve `eas.json` içindeki `EXPO_PUBLIC_API_URL`: Üretim API adresi.

## 2. Bildirim altyapısı

**iOS:** EAS, ilk `eas build` sırasında APNs anahtarını sizin adınıza oluşturur ("Generate a new Apple
Push Notifications service key?" sorusuna *Evet*). Ek bir adım yok.

**Android (FCM):**
1. Firebase Console → proje oluştur → Android uygulaması ekle (paket: `com.barbah.ik`) →
   `google-services.json` dosyasını indir → `ik/mobile/` içine koy.
2. `app.json` → `android.googleServicesFile: "./google-services.json"` ekle.
3. Firebase → Proje ayarları → Hizmet hesapları → yeni özel anahtar (JSON) oluştur.
4. `eas credentials` → Android → *Google Service Account Key for Push Notifications (FCM V1)* → JSON'u
   yükle.

> İsteğe bağlı: expo.dev → Access Tokens → "Enhanced push security" açılırsa oluşan token
> `wrangler secret put EXPO_ACCESS_TOKEN` ile backend'e eklenir.

## 3. iOS özel yetkileri

- **Access WiFi Information:** Wi-Fi erişim noktası (BSSID) doğrulaması için gereklidir.
  `app.json` → `ios.entitlements` içinde tanımlı; EAS derleme sırasında App ID'de bu yeteneği
  otomatik açar.
- **Push Notifications:** `expo-notifications` eklentisiyle otomatik eklenir.
- **Arka plan konum yok.** Yalnızca "uygulama kullanılırken" konum izni istenir. Android'de arka plan
  konum izni `blockedPermissions` ile açıkça engellendi. Bu, iki mağazanın da incelemesini
  kolaylaştırır.

## 4. Derleme ve gönderim

```bash
# Test: kendi telefonlarınıza kurulabilir derleme (iOS'ta cihaz UDID kaydı ister)
eas build --profile preview --platform all

# Mağaza derlemesi (sürüm numarası otomatik artar)
eas build --profile production --platform all

# Gönderim
eas submit --platform ios       # App Store Connect → TestFlight
eas submit --platform android   # Play Console → Internal testing
```

`eas.json` → `submit.production` içindeki `ascAppId` değerini App Store Connect'te uygulamayı
oluşturduktan sonra girin. Android için Play Console'da hizmet hesabı JSON'unu
`google-play-service-account.json` adıyla kaydedin (git'e girmez).

**Sıra önerisi:** TestFlight (iç test) + Play *Internal testing* → kendi şirketimizde 1–2 hafta
kullanım → mağaza incelemesi → yayın.

## 5. Mağaza formları

### Herkese açık URL'ler (backend sunuyor)

| Alan | URL |
|---|---|
| Gizlilik politikası | `https://ik-api.barbah.workers.dev/legal/privacy` |
| Kullanım koşulları | `https://ik-api.barbah.workers.dev/legal/terms` |
| Destek | `https://ik-api.barbah.workers.dev/legal/support` |

Yayından önce `backend/wrangler.toml` → `[vars]` içine `LEGAL_ENTITY` (şirket unvanı) ve
`SUPPORT_EMAIL` girilmeli. Boş bırakılırsa sayfalarda yer tutucu metin görünür ve mağaza incelemesi
reddedebilir.

### App Store "App Privacy" (Uygulama gizliliği)

| Veri türü | Toplanıyor mu | Kullanıcıya bağlı | İzleme (tracking) | Amaç |
|---|---|---|---|---|
| Hassas konum (Precise Location) | Evet | Evet | Hayır | Uygulama işlevi |
| Ad, e-posta, telefon | Evet | Evet | Hayır | Uygulama işlevi |
| Cihaz kimliği (Device ID) | Evet | Evet | Hayır | Uygulama işlevi, güvenlik |
| Diğer: Wi-Fi erişim noktası, IP | Evet | Evet | Hayır | Uygulama işlevi |

"Tracking" sorusuna **Hayır**: reklam/analitik SDK'sı yok, ATT izni gerekmez.

### Google Play "Data safety" (Veri güvenliği)

- Konum (hassas), kişisel bilgiler (ad, e-posta, telefon), cihaz kimlikleri: *toplanıyor, paylaşılmıyor,
  aktarımda şifreli, kullanıcı silme talep edebilir*.
- Hesap silme: "Uygulama içinde" (*Hesabım → Hesabımı sil*) + web URL'si: `/legal/support`.
- Konum izni beyanı: Yalnızca ön planda; arka plan konum yok.

### İnceleme notları (App Review / Play inceleme)

İnceleme ekibi için bir **demo şirket** oluşturun ve bilgilerini forma girin:

```
Demo hesap: demo@<alanadiniz>  /  <parola>
Bu uygulama, şirketlerin çalışanlarının işe giriş-çıkış kaydı için kullandığı kurumsal bir
hizmettir (B2B). Şirketler uygulama içinde 30 günlük denemeyle hesap açar; abonelik ücreti
şirketlere uygulama dışında faturalanır (Guideline 3.1.3(c) Enterprise Services).
Konum yalnızca kullanıcı "İşe giriş yap" butonuna bastığında bir kez okunur ve kaydın işyerinde
yapıldığını doğrulamak için kullanılır. İnceleme konumunuz demo işyerinden uzak olduğu için
kayıt "Onay bekliyor" olarak görünür; bu beklenen davranıştır.
Hesap silme: Hesabım → Hesabımı sil.
```

Demo şirkette demo hesabın **admin** olması önerilir; böylece inceleme ekibi tüm ekranları görebilir.

## 6. Sürüm güncellemeleri

- JavaScript değişiklikleri için `eas update` ile mağaza incelemesi olmadan anlık güncelleme gönderilebilir
  (`runtimeVersion.policy = appVersion`: native değişiklik yoksa aynı mağaza sürümüne gider).
  Bunu kullanmak için `expo-updates` paketi eklenmeli (henüz eklenmedi).
- Native değişiklik (yeni izin, yeni paket) varsa `version` artırılıp yeniden `eas build` + `eas submit`
  yapılır.

## 7. Yayın öncesi kontrol listesi

- [ ] Marka adı, ikon (1024×1024), açılış ekranı (`assets/` boş: tasarım gerekiyor)
- [ ] `bundleIdentifier` / `package` kesinleşti
- [ ] `eas init` ile gerçek `projectId`
- [ ] `google-services.json` + FCM V1 anahtarı
- [ ] `LEGAL_ENTITY`, `SUPPORT_EMAIL` dolduruldu, gizlilik sayfası hukuk kontrolünden geçti
- [ ] Demo şirket + demo hesap
- [ ] Ekran görüntüleri: iPhone 6.9" ve 6.5", Android telefon
- [ ] Kendi şirketimizde en az 1 hafta TestFlight / internal test
