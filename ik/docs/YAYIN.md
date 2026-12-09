# Yayın: ritaik.com + TestFlight

| Ne | Adres | Nasıl yayınlanır |
|---|---|---|
| Web paneli | https://ritaik.com (www da) | `.github/workflows/deploy-ik-web.yml`: `ik/web` değişip main'e girince otomatik (Cloudflare Pages, proje `rita-panel`) |
| API | https://api.ritaik.com | `.github/workflows/deploy-ik.yml`: `ik/backend` değişip main'e girince otomatik (Cloudflare Worker `ik-api`, D1, R2) |
| Yasal sayfalar | https://api.ritaik.com/legal/privacy · /terms · /support | API ile birlikte |
| iOS uygulaması | TestFlight | `.github/workflows/ik-mobile-testflight.yml`: elle başlatılır (EAS Build + Submit) |

Sıra önemli: **1 → 2 → 3 → 4 → 5**. Mobil uygulama `api.ritaik.com`'a bağlanır; API yayında değilken
TestFlight'a gönderilen sürüm giriş yapamaz (akış bunu kontrol edip durur).

## 1. Alan adını Cloudflare'e taşı (bir kez)

ritaik.com'un DNS'i şu an GoDaddy'de (park sayfası). Worker'ın `api.ritaik.com`'a ve panelin kök alan adına
bağlanabilmesi için alan adı Cloudflare'de olmalı. Alan adı GoDaddy'de kayıtlı kalır, yalnızca DNS taşınır.

1. Cloudflare → **Add a domain** → `ritaik.com` → **Free** plan. Mevcut kayıtlar içe aktarılır.
2. Cloudflare'in verdiği iki nameserver'ı not edin.
3. GoDaddy → Alan adlarım → ritaik.com → **DNS → Nameservers → Change → "I'll use my own nameservers"** →
   Cloudflare'in iki adresini girin.
4. Cloudflare'de alan adı **Active** olana kadar bekleyin (genelde 15 dk – birkaç saat; e-posta gelir).

> Alan adında e-posta kullanıyorsanız (ör. destek@ritaik.com) içe aktarılan **MX/TXT** kayıtlarının
> tam olduğunu kontrol edin. Panel akışı yalnızca `ritaik.com` ve `www.ritaik.com` adlarındaki A/AAAA/CNAME
> kayıtlarını (park sayfası) değiştirir; MX ve diğer kayıtlara dokunmaz.

## 2. Cloudflare API anahtarı ve GitHub ayarları

`CLOUDFLARE_API_TOKEN` (diğer projelerde zaten kullanılıyor) şu izinlere sahip olmalı. Eksikse Cloudflare →
My Profile → API Tokens → ilgili token → Edit:

- Account: **Workers Scripts: Edit**, **D1: Edit**, **Workers R2 Storage: Edit**, **Cloudflare Pages: Edit**
- Zone (ritaik.com): **Zone: Read**, **DNS: Edit**, **Workers Routes: Edit**

`backend/wrangler.toml` içindeki `account_id`, `CLOUDFLARE_ACCOUNT_ID` secret'ı ile aynı hesap olmalı.

GitHub → repo → Settings → Secrets and variables → Actions:

| Tür | Ad | Değer |
|---|---|---|
| Variable | `IK_LEGAL_ENTITY` | Şirket unvanı (gizlilik politikası ve kullanım koşullarında görünür; boşsa mağaza reddedebilir) |
| Variable | `IK_SUPPORT_EMAIL` | Destek e-postası (ör. destek@ritaik.com, çalışan bir adres olmalı) |
| Secret | `IK_PLATFORM_ADMIN_EMAILS` | İsteğe bağlı. Tüm şirketleri yönetecek Rita ekibinin e-postaları, virgülle |

`JWT_SECRET` ve `CRON_SECRET` ilk yayında otomatik üretilir. **`DOCS_KEY` üretilmez, sizden alınır:** belgeler ve şifreli
kişisel bilgiler (kimlik no, IBAN…) bu anahtarla açılır ve Cloudflare secret'ları geri okunamaz. İlk yayından önce bir kez:

```bash
openssl rand -hex 32
```

Çıkan 64 karakteri **parola yöneticisine** kaydedin ve GitHub'a `IK_DOCS_KEY` secret'ı olarak girin. Sonradan değiştirilmez.

## 3. Yayına alma

Pull request main'e birleştirilince iki akış kendiliğinden çalışır (Actions sekmesinden izlenir):

- **Deploy İK API**: testler → D1 veritabanı ve migration'lar → R2 → Worker → `api.ritaik.com` bağlantısı → secret'lar
- **Deploy Rita web paneli**: derleme → Pages → `ritaik.com` ve `www.ritaik.com` bağlantısı + DNS kayıtları

Alan adı henüz Cloudflare'de etkin değilse akışlar hata vermez, uyarı yazar: API yalnızca workers.dev'de,
panel `rita-panel.pages.dev`'de yayınlanır. Alan adı etkinleşince iki akışı **Actions → Run workflow** ile
yeniden çalıştırmak yeterli.

## 4. Kontrol

- https://api.ritaik.com/legal/privacy → şirket unvanı ve destek e-postası görünmeli
- https://ritaik.com → giriş ekranı; `ritaik.com/calisanlar/...` gibi bir adreste sayfayı yenileyince açılmalı
- Mobil uygulamadan şirket hesabı oluşturun (yönetici siz olursunuz), panele aynı hesapla girin
- **App Review için demo şirket:** ayrı bir e-postayla şirket oluşturup birkaç örnek çalışan ekleyin
  (bkz. `MAGAZA_YAYIN.md` → İnceleme notları)

## 5. TestFlight

### Bir kez hazırlanacaklar

| Tür | Ad | Nereden |
|---|---|---|
| Secret | `EXPO_TOKEN` | expo.dev → Account settings → **Access tokens** → Create |
| Variable | `EXPO_OWNER` | Expo kullanıcı/kuruluş adınız (app.json'daki `barbah` değilse) |
| Secret | `ASC_API_KEY_P8` | App Store Connect → Users and Access → **Integrations → App Store Connect API** → Team key oluştur (rol: **Admin**; EAS imza sertifikası ve profil oluşturabilsin) → `.p8` dosyasının **tüm içeriği** (yalnızca bir kez indirilebilir) |
| Secret | `ASC_API_KEY_ID` | Aynı sayfadaki Key ID |
| Secret | `ASC_API_ISSUER_ID` | Aynı sayfanın üstündeki Issuer ID |

Team ID (`T6RDL49MDH`, ARITATURK BİLİŞİM VE DANIŞMANLIK) ve uygulamanın Apple ID'si (`6844952662`, "Rita İK") projeye yazılı; değişirse `APPLE_TEAM_ID` / `ASC_APP_ID` değişkenleriyle ezilebilir. Uygulamanın Bundle ID'si **`com.aritaturk.rita`** olmalı (app.json ile aynı; ilk yüklemeden
sonra değiştirilemez).

### Gönderim

GitHub → Actions → **Rita iOS → TestFlight** → Run workflow. Akış:

1. Eksik ayar ve `api.ritaik.com`'un yanıt verdiğini kontrol eder
2. Expo projesini bulur ya da oluşturur (`eas init`)
3. EAS sunucularında iOS derlemesini başlatır; imza sertifikası ve profil yoksa API anahtarıyla Apple'da oluşturur
4. Derleme bitince App Store Connect'e yükler; sürüm numarası her seferinde otomatik artar

İlerleme expo.dev → Builds'te görünür (~15–25 dk). Apple işledikten sonra (~10–30 dk) TestFlight'ta çıkar.
**Dahili test** (App Store Connect kullanıcılarınız) hemen başlar; **harici test** grupları için ilk sürümde
Apple'ın kısa beta incelemesi gerekir (Test Information'da demo hesap ve açıklama girilmeli).

> İlk derlemede imza bilgileri otomatik oluşturulamazsa (Apple bazen ek onay ister) bir kez kendi
> bilgisayarınızdan çalıştırın, sonraki derlemeler akıştan yürür:
> ```bash
> cd ik/mobile && npx eas-cli login && npx eas-cli init && npx eas-cli credentials -p ios
> ```

### Telefonda doğrulanacaklar (web önizlemede test edilemeyenler)

- Giriş-çıkış: konum izni, Wi-Fi (BSSID) doğrulaması, cihaz onayı
- Bildirimler (sabah/akşam hatırlatma, izin onayı)
- Doğum tarihi seçici (iOS çark), Kopyala, Excel bağlantısının Safari'de açılması
