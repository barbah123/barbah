# Rita — Personel Yönetimi ve Giriş-Çıkış (PDKS)

Başka şirketlere abonelikle satılmak üzere tasarlanmış, **çok şirketli (SaaS)** bir İK ve
giriş-çıkış (PDKS) ürünü. App Store ve Google Play'de tek uygulama olarak yayınlanır; her müşteri
şirket kendi hesabını açar. Mobil uygulama (iOS + Android) ve Cloudflare üzerinde çalışan bir API'den
oluşur.

| Belge | İçerik |
|---|---|
| [docs/URUN.md](docs/URUN.md) | Ürün, müşteri yolculuğu, paketler, platform yönetimi, hatırlatmalar, yol haritası |
| [docs/YAYIN.md](docs/YAYIN.md) | Yayına alma: ritaik.com (panel), api.ritaik.com (API), TestFlight, adım adım |
| [docs/MAGAZA_YAYIN.md](docs/MAGAZA_YAYIN.md) | App Store / Google Play yayın rehberi ve kontrol listesi |
| [docs/KVKK.md](docs/KVKK.md) | KVKK tasarımı, roller, teknik önlemler |

**Hazır olanlar:** şirket kaydı ve 30 gün deneme, abonelik/koltuk sınırı, davet kodu ile çalışan
aktivasyonu, roller, çalışanlar ve birimler, işyeri doğrulamalı giriş-çıkış, cihaz eşleme, onay akışı,
geç kalma, Türkiye tatil takvimi, sabah/akşam hatırlatma bildirimleri, Excel puantaj, KVKK onayı,
hesap ve şirket silme, platform yönetim uçları, yasal sayfalar.

```
ik/
├─ backend/   Cloudflare Workers + D1 (SQLite) — REST API, TypeScript
├─ mobile/    Expo (React Native) — tek kod tabanı, iOS + Android
└─ web/       Vite + React — web yönetim paneli (yönetici ve İK; sunucuya bağlı)
```

## Alınan kararlar

| Karar | Seçim | Neden |
|---|---|---|
| Stack | Cloudflare Workers + D1 + Expo | Repodaki diğer projelerle aynı yapı: aynı deploy hattı, sunucu yönetimi yok, aynı mobil kalıplar |
| Kapsam | **Çok şirketli SaaS** (her tabloda `tenant_id`, abonelik, platform yönetimi) | Ürün başka şirketlere satılacak |
| Dağıtım | Tek uygulama, App Store + Google Play (EAS Build) | Müşteri uygulamayı mağazadan indirir, kodla kendi şirketine katılır |
| Hatırlatmalar | Sunucudan push (cron + Expo Push) | Gerçek duruma göre gönderilir; arka plan konum izni gerekmez |
| Bordro | V1 dışında | En karmaşık modül, en sona (Faz 5) |
| Web yönetim paneli | Şimdilik yok; yönetim ekranları mobilde rol bazlı | API hazır olduğundan panel sonradan eklenebilir |

İleride Postgres gerekirse (raporlar büyürse) D1 → Postgres geçişi yalnızca veri katmanını etkiler.

## Giriş-çıkış: telefonun MAC adresiyle olur mu?

**Kısa cevap: Hayır, güvenilir şekilde olmaz.** Nedenleri:

1. **Telefonlar artık her ağa farklı, rastgele MAC adresiyle bağlanıyor.** iOS 14+ ("Özel Wi-Fi
   Adresi") ve Android 10+ bunu varsayılan olarak açık getiriyor. iOS 18'de adres periyodik olarak
   değişebiliyor. Sisteme girilen "gerçek" MAC, şirket modemine hiç görünmüyor.
2. **Uygulamalar telefonun kendi MAC adresini okuyamıyor.** iOS ve Android bu değeri gizliyor
   (`02:00:00:00:00:00` döner).
3. **Bağlantıyı görmek için modem/erişim noktası tarafında entegrasyon gerekiyor** (UniFi, Meraki
   vb. denetleyici kayıtları). Telefonlar da sürekli bağlanıp kopuyor: yemek arası, otoparktayken
   bağlanma, uykuda Wi-Fi'ı kapatma gibi durumlar sahte giriş/çıkış üretir.
4. **KVKK:** Çalışanın cihazının ağ hareketlerini sürekli izlemek, açık rıza ve aydınlatma
   gerektiren, orantılılık açısından riskli bir işleme.

### Bunun yerine kurulan çözüm: "tek dokunuş + otomatik doğrulama"

Çalışan uygulamada **İşe giriş yap / Çıkış yap** butonuna basar. Sunucu, kaydın işyerinde
yapıldığını aşağıdaki sinyallerden **en az biriyle** doğrular:

| Sinyal | Nasıl | Güç |
|---|---|---|
| **Şirket genel IP'si** | İstek şirket Wi-Fi'ından geliyorsa sunucu, şirketin internet IP'sini görür (`CF-Connecting-IP`). İzin gerektirmez. | Yüksek: sunucu tarafında görülür, telefondan sahtelenemez |
| **Wi-Fi erişim noktası (BSSID)** | Telefonun bağlı olduğu **modemin** MAC adresi. Telefonun değil, modemin MAC'i sabittir. | Orta: konum izni ister, iOS'ta özel yetki gerekir |
| **GPS** | Butona basıldığı anda bir kez konum alınır, işyeri yarıçapıyla karşılaştırılır | Orta: sahte konuma karşı Android'de `mocked` kontrolü yapılır |

Bunlara ek olarak:

- **Cihaz eşleme:** Çalışanın ilk telefonu otomatik onaylanır. Yeni telefon (ya da arkadaşının
  telefonu) yönetici onayı ister. Aynı telefon iki çalışana kayıtlı olamaz. Bu, "arkadaşım benim
  yerime giriş yapsın" durumunu engeller. Burada kullanılan kimlik telefonun MAC'i değil,
  uygulamanın ilk açılışta ürettiği ve güvenli depoda sakladığı kimliktir.
- **Saat sunucudan alınır.** Telefonun saatine güvenilmez.
- **Doğrulanamayan kayıt reddedilmez, "onay bekliyor" olarak düşer.** Örneğin mobil veriyle,
  bina dışından ya da onaysız cihazdan yapılan kayıtlar böyle işlenir. Yönetici gerekçeleri ve
  sinyalleri (IP ✓/✗, Wi-Fi ✓/✗, mesafe) görerek onaylar veya reddeder.
- **Konum sürekli izlenmez.** Konum yalnızca butona basıldığı an okunur (KVKK açısından en az
  veri ilkesi).

### Kurulum (yönetici, bir kez)

Ofisteyken ve şirket Wi-Fi'ına bağlıyken: **İşyeri ve ağ ayarları** → **📍 Bulunduğum konumu kullan**
→ **📶 Bağlı olduğum ağı ekle** → **Kaydet**. Şirket IP'si, modemin BSSID'si ve konum otomatik dolar.
Birden fazla erişim noktası varsa her birinin yanında "ağı ekle" butonuna basılır. Şirket IP'si
sabit değilse (bazı ev tipi aboneliklerde değişir) Wi-Fi ve GPS sinyalleri devreye girer.

### Hatırlatmalar

- **Sabah:** Çalışma günlerinde, varsayılan 08:45'te, henüz giriş yapmamış çalışana **günde bir kez**
  "giriş yapmayı unutma" bildirimi.
- **Akşam:** Hafta içi 18:00'de (arifede 13:00) hâlâ içeride görünen çalışana çıkış hatırlatması.
- Saatler, günler ve aç/kapa ayarı her şirket için **Şirket ayarları** ekranından değiştirilebilir.
  Resmi tatillerde bildirim gitmez. Ayrıntılar: [docs/URUN.md](docs/URUN.md#7-hatırlatmalar-nasıl-çalışır).

### İleride: geofence

Tam otomatik "Wi-Fi'a bağlanınca giriş yaz" iOS'ta mümkün değil: Apple, arka planda Wi-Fi
değişikliğini uygulamalara bildirmiyor. Bunun yerine işyeri etrafına **coğrafi çit (geofence)**
kurup, çalışan alana girince **"İşe giriş yapmak ister misin?"** bildirimi gönderilebilir
(`expo-location` + `expo-task-manager`, "her zaman" konum izni + development build gerekir).
Bildirimden tek dokunuşla giriş yapılır. Yalnızca belirli bir ağa bağlı cihazlarda tam otomatik
kayıt istenirse, kurumsal MDM ile yönetilen telefonlarda NEHotspot/Wi-Fi tetikleyicileri bir
seçenek olabilir. Bu V2 konusu.

## Veri modeli

```
tenants ─┬─ subscriptions     (paket, durum, koltuk sınırı, deneme/dönem sonu)
         ├─ invites           (aktivasyon/sıfırlama kodu — yalnızca SHA-256 özeti)
         ├─ push_tokens, reminder_log (günde bir hatırlatma garantisi)
         ├─ consents          (KVKK onayı: sürüm, zaman, IP)
         ├─ holidays          (ülke geneli + şirkete özel; sabit tatiller kodda)
         ├─ departments
         ├─ workplaces        (konum, yarıçap, izinli IP/CIDR'lar, Wi-Fi BSSID'leri, cihaz eşleme zorunlu mu)
         ├─ employees ── users (giriş hesabı, rol: admin | hr | manager | employee)
         │      └─ devices    (pending | approved | revoked)
         ├─ attendance_events (in/out, sunucu saati, accepted | flagged | approved | rejected,
         │                     sinyaller + gerekçeler JSON, manuel kayıtlar dahil)
         └─ audit_log         (kim, neyi, ne zaman değiştirdi)
```

Zamanlar UTC olarak saklanır. Günlük özetler şirketin saat diliminde (varsayılan
`Europe/Istanbul`) hesaplanır.

## Roller

| | Çalışan | Müdür | İK | Admin |
|---|---|---|---|---|
| Kendi giriş-çıkışı ve geçmişi | ✓ | ✓ | ✓ | ✓ |
| Çalışan rehberi (ad, unvan, birim, iş e-postası) | ✓ | ✓ | ✓ | ✓ |
| Ekibin günlük durumu, onay bekleyenler, cihaz onayı | | doğrudan bağlıları | herkes | herkes |
| Çalışan ekle/düzenle/işten çıkış, birimler, işyeri ayarları, manuel kayıt | | | ✓ | ✓ |
| Admin rolü atama, işyeri silme | | | | ✓ |

Kimse kendi "onay bekliyor" kaydını onaylayamaz (admin hariç). Pasife alınan çalışanın oturumu
anında geçersiz olur ve cihazları iptal edilir.

## API

| Method | Yol | Açıklama |
|---|---|---|
| POST | `/auth/setup` | Yeni şirket + ilk admin + 30 gün deneme (`accept_terms` zorunlu) |
| POST | `/auth/login` | Giriş (hız sınırlı) |
| GET/POST | `/employees/:id/documents` | Vize belgeleri: listele / yükle (admin, İK; `manager.visa` açıksa müdür kendi ekibine; içerik açılamaz) |
| DELETE | `/employees/:id/documents/:doc` | Belgeyi sil (aynı yetki) |
| GET | `/me/documents`, `/me/documents/:id/link` | Çalışanın kendi belgeleri; 5 dk geçerli açma bağlantısı |
| GET | `/documents/file?t=` | Belgeyi aç/indir (yalnızca bağlantıyı alan çalışan) |
| POST | `/auth/invite-info`, `/auth/accept-invite` | Aktivasyon kodunu doğrula / hesabı aç veya parolayı sıfırla |
| GET | `/me` | Profil + rol + `permissions` (yapabildikleri) + abonelik durumu + KVKK onayı gerekli mi |
| GET/POST | `/me/consent` | KVKK metni / onay |
| PUT/DELETE | `/me/push-token` | Bildirim anahtarı |
| PUT | `/me/password` | Parola değiştir |
| POST | `/me/delete` | Hesabımı sil |
| GET | `/me/network` | Sunucunun gördüğü IP (işyeri kurulumu) |
| GET/PUT | `/tenant` | Şirket ayarları: kimlik/vergi bilgileri, çalışma günleri, mesai, tolerans, hatırlatmalar, doğrulama politikası, vize uyarısı, `permissions` (yalnızca admin) |
| GET | `/tenant/audit?before=&action=` | Denetim kaydı (admin, İK) |
| GET/PUT | `/tenant/kvkk` | Şirkete özel aydınlatma metni (değişince sürüm artar) |
| GET/POST/DELETE | `/tenant/holidays` | Tatil takvimi |
| POST | `/tenant/delete` | Şirket hesabını sil (30 gün sonra kalıcı silme) |
| GET/POST | `/employees` | Liste / ekle (koltuk sınırı kontrolü, aktivasyon kodu döner) |
| GET/PUT | `/employees/:id` | Detay / güncelle (rol dahil) |
| POST | `/employees/:id/invite` | Yeni aktivasyon / parola sıfırlama kodu |
| POST | `/employees/:id/terminate` | İşten çıkış |
| GET/POST/PUT/DELETE | `/departments[/:id]`, `/workplaces[/:id]` | Birimler, işyerleri |
| POST/GET | `/devices/register`, `/devices`, `/devices/:id/approve\|revoke` | Cihaz eşleme |
| POST | `/attendance/punch` | Giriş/çıkış |
| GET | `/attendance/today`, `/attendance/history` | Çalışanın günü / geçmişi (geç kalma, tatil dahil) |
| GET | `/attendance/daily` | Ekip tablosu |
| GET/POST | `/attendance/review`, `/attendance/:id/review` | Onay bekleyenler |
| POST | `/attendance/manual` | İK manuel kayıt |
| GET | `/reports/attendance?month=` | Aylık özet (çalışan başına toplamlar + ay sonu onay durumu) |
| GET | `/reports/employees` | Çalışan raporu: künye, yönetici, işyeri, sözleşme, kıdem, kalan yıllık izin (pasifler dahil) |
| GET | `/reports/leaves?from=&to=` | İzin kullanım raporu: aralıkla kesişen izinler + aralık içindeki gün |
| GET | `/reports/leave-balances` | Yıllık izin bakiyeleri: yasal hak, düzeltme, kullanılan, bekleyen, kalan, sonraki hak ediş |
| GET / PUT | `/leaves/types`, `/leaves/types/:id` | İzin türleri (ilk kullanımda varsayılanlar eklenir); İK adı, aç/kapat, en fazla gün |
| GET / POST | `/me/leaves`, `/me/leaves/preview` | Çalışan: bakiye + talepleri; yeni talep (önizleme: kaç gün düşer) |
| POST | `/me/leaves/:id/cancel` | Bekleyen ya da başlamamış onaylı iznini geri çeker |
| GET / POST | `/leaves` | Yönetici/İK: talepler (`status`, `from`, `to`, `employee_id`); İK çalışan adına onaylı izin girer |
| POST | `/leaves/:id/decide`, `/leaves/:id/cancel` | Onay / ret (ret gerekçeli); İK onaylı izni iptal eder |
| GET | `/employees/:id/leaves` | Çalışan kartı: bakiye, talepler, düzeltmeler |
| POST | `/employees/:id/leave-adjustments` | Devir / avans / düzeltme (`days` ±, yarım gün katı) |
| GET / PUT | `/employees/:id/profile`, `/me/profile` | Özlük bilgileri (vatandaşlık, aile, adres, banka, iletişim, acil durum) + doluluk oranı; hassas alanlar maskeli |
| POST | `/employees/:id/profile/reveal` | `{field}` — kimlik no / engel derecesi / hesap no / IBAN'ı açar; denetim kaydına yazılır |
| POST / PUT / DELETE | `/employees/:id/education[/:eid]` | Eğitim geçmişi (İK); özet: eğitim durumu, en yüksek seviye, son kurum, bölüm |
| GET | `/reports/employees[?sensitive=1]` | Çalışan raporu: künye + özlük alanları (İK tümü, müdür iletişim/acil durum); `sensitive` kimlik no, engel, hesap no, IBAN — yalnızca İK, `report.sensitive` denetime yazılır |
| POST / GET | `/reports/link {kind:'employees', sensitive}`, `/reports/employees.csv?t=` | Mobilden çalışan raporu Excel'i (10 dk geçerli bağlantı; `report` yetkisi gerekir) |
| GET | `/me/timesheet?month=` | Çalışanın aylık puantajı: günler, toplamlar, iz (SHA-256), onay durumu |
| POST | `/me/timesheet/sign` | `{month, decision: approve\|dispute, hash, note}` — ay sonu onayı / itiraz |
| GET | `/employees/:id/timesheet?month=` | Yönetici/İK: çalışanın ayı + onay geçmişi (zaman, IP, cihaz) |
| POST | `/employees/:id/timesheet/resolve` | İK: itiraza yanıt; çalışandan yeniden onay istenir |
| POST → GET | `/reports/link` → `/reports/attendance.csv?t=` | 10 dk geçerli Excel puantaj bağlantısı |
| GET/PUT/POST | `/platform/...` | Platform yönetimi (bkz. URUN.md) |
| GET | `/legal/privacy`, `/legal/terms`, `/legal/support` | Mağaza için yasal sayfalar |
| POST | `/internal/tick` | Cron yedek tetikleyici (`X-Cron-Secret`) |

### Rol yetkileri (Ayarlar → Roller ve yetkiler)

Yönetici (admin) her şeyi yapar. Şirket şu anahtarları açıp kapatabilir; sunucu her istekte kontrol eder,
uygulama menüleri `/me` içindeki `permissions` listesine göre görünür:

| Anahtar | Varsayılan | Etkisi |
|---|---|---|
| `manager.review` | açık | Müdür ekibinin doğrulanamayan kayıtlarını onaylar (kapalıysa bildirim İK'ya gider) |
| `manager.devices` | açık | Müdür ekibinin yeni cihazını onaylar (kapalıysa bildirim İK'ya gider) |
| `manager.report` | kapalı | Müdür Excel puantaj indirir |
| `manager.employees` | kapalı | Müdür **yalnızca kendi ekibine** çalışan ekler, düzenler, kod üretir (rol veremez, işten çıkaramaz) |
| `manager.visa` | kapalı | Müdür kendi ekibine vize belgesi yükler/siler |
| `hr.settings` | açık | İK şirket ayarlarını, tatilleri ve işyerlerini değiştirir |

`unverified_policy`: `review` (varsayılan; doğrulanamayan kayıt onaya düşer) veya `reject` (kayıt hiç alınmaz, çalışana neden söylenir).

**İzin:** Çalışan mobil uygulamadan izin ister; talep, `manager.leaves` yetkisi açıksa yöneticisine, değilse İK'ya düşer.
Yıllık izin hakkı işe giriş ve doğum tarihinden hesaplanır (4857 s. Kanun md. 53: 1–5 yıl 14, 5–15 yıl 20, 15+ yıl 26 gün;
18 yaş altı / 50 yaş üstü en az 20 gün); hafta sonu ve resmi tatiller yıllık izinden düşmez, arife yarım gün sayılır.
Onaylı izin günleri puantajda "gelmedi" sayılmaz, günlük ekranda "İzinli" görünür ve o gün sabah hatırlatması gitmez.
Çalışan kendi bakiyesini aşan yıllık izin isteyemez; İK avans olarak girebilir (bakiye eksiye düşer).

**Özlük bilgileri:** İK tüm alanları görür ve düzenler; çalışan kendi kaydında adres, iletişim, acil durum, aile ve banka
bilgisini değiştirebilir; yönetici ekibi için yalnızca iletişim ve acil durum bilgisini görür. T.C. kimlik no (sağlama),
IBAN (mod-97) ve e-posta/telefon sunucuda doğrulanır. Kimlik no, engel derecesi (KVKK md. 6 özel nitelikli veri), hesap no ve
IBAN `DOCS_KEY`'den şirkete özel türetilen anahtarla AES-GCM şifreli saklanır (çalışan + alan adına bağlı); ekranda son 4
hanesi görünür, açılması `profile.reveal` olarak denetime yazılır. Askerlik durumu yalnızca T.C. vatandaşı erkeklerde
doluluk oranına sayılır. Mobilde çalışan "Kişisel bilgilerim"den kendi kaydını, İK/yönetici çalışan
detayındaki "Kişisel" sekmesinden ekibinin kaydını görür; web paneliyle aynı kurallar ve doğrulamalar geçerlidir.

**Aylık puantaj onayı:** Ayın son günü 17:00'den sonra herkese "puantajını incele" bildirimi, ayın 3'ü
10:00'dan sonra onaylamayanlara hatırlatma gider. Çalışan "Onaylıyorum" dediğinde ekranda gördüğü kayıtların
özeti ve SHA-256 izi, zaman, IP ve cihaz bilgisiyle saklanır (`timesheet_signoffs`, yalnızca eklenir). Onaydan sonra
bir kayıt değişirse iz uyuşmaz, durum "yeniden onay gerekli" olur. İtiraz İK'ya ve onaylayıcılara bildirilir.
Web panelinde çalışan kartı → **Giriş-Çıkış** sekmesi ve **Raporlar** sayfası bu veriyi gösterir; ikisi de yazdırılabilir (PDF).

**Vize bitiş uyarısı:** cron, `visa_expiry_days` gün kala ve süre dolunca çalışana ve İK'ya birer kez bildirim gönderir (yerel saat 09:00–18:00).

## Geliştirme

```bash
cd ik/backend
npm install
cp .dev.vars.example .dev.vars
npm run migrate:local
npm run dev            # http://localhost:8787
npm test               # doğrulama, IP/CIDR, saat dilimi, hatırlatma, abonelik testleri
curl -X POST localhost:8787/internal/tick -H "X-Cron-Secret: <.dev.vars'taki değer>"   # hatırlatmaları elle tetikle
npm run typecheck
```

```bash
cd ik/mobile
npm install
EXPO_PUBLIC_API_URL=http://<bilgisayar-ip>:8787 npx expo start
```

Sunucusuz önizleme (örnek verili demo, tarayıcıda):

```bash
cd ik/mobile
EXPO_PUBLIC_DEMO=1 npx expo start --web     # parola fark etmez: barbah@arita.com.tr / ayse@… / can@…
```

Web paneli (yönetici / İK girişi, gerçek sunucu):

```bash
cd ik/web
npm install
VITE_API_URL=http://localhost:8787 npm run dev     # http://localhost:5173
```

`VITE_API_URL` yayında `https://api.ritaik.com` olur. `VITE_PREVIEW=1 npm run build` sunucusuz örnek verili önizleme üretir.
Panelde henüz yalnızca tarayıcıda saklanan ayarlar: mola, günlük ekip özeti, profil düzenleme izinleri, özel alanlar.
İzinler, bordro, zimmet ve notlar sekmeleri örnek gösterimdir (izin modülü Faz 2).

**Not:** Bildirimler ve iOS Wi-Fi BSSID okuma Expo Go'da çalışmaz; development build gerekir
(`eas build --profile development`). Mağaza yayını için [docs/MAGAZA_YAYIN.md](docs/MAGAZA_YAYIN.md).

### Backend secret'ları

| Secret | Nasıl |
|---|---|
| `JWT_SECRET`, `CRON_SECRET` | Deploy workflow ilk seferde otomatik üretir |
| `PLATFORM_ADMIN_EMAILS` | `npx wrangler secret put PLATFORM_ADMIN_EMAILS` (virgülle ayrılmış e-postalar) |
| `EXPO_ACCESS_TOKEN` | İsteğe bağlı; Expo'da gelişmiş push güvenliği açılırsa |
| `DOCS_KEY` | GitHub secret `IK_DOCS_KEY`'den ilk yayında bir kez yazılır (`openssl rand -hex 32`, parola yöneticisinde yedekli). Belge ve özlük şifreleme anahtarı: **değiştirilirse eski veriler açılamaz** |

**R2 (belge depolama):** Cloudflare panelinde R2 bir kez etkinleştirilmeli (ücretsiz kota 10 GB) ve
`CLOUDFLARE_API_TOKEN`'a *Workers R2 Storage: Edit* izni verilmeli; `rita-docs` kovasını workflow oluşturur.

### Yayın

| Parça | Adres | Akış |
|---|---|---|
| API | `https://api.ritaik.com` | `deploy-ik.yml`: `main`'e `ik/backend/**` gelince D1 + migration'lar + R2 + Worker + özel alan adı |
| Web paneli | `https://ritaik.com`, `www.ritaik.com` | `deploy-ik-web.yml`: `main`'e `ik/web/**` gelince Cloudflare Pages (`rita-panel`) + alan adı + DNS |
| iOS | TestFlight | `ik-mobile-testflight.yml`: elle çalıştırılır (EAS Build + Submit) |

Alan adı Cloudflare'de olmalı; gereken secret/variable listesi ve sıra: [docs/YAYIN.md](docs/YAYIN.md).

## Yol haritası

Ayrıntılı ve satış önceliğine göre sıralı liste: [docs/URUN.md](docs/URUN.md#8-yol-haritası).
Sıradaki adım: ritaik.com'da yayın ve TestFlight ([docs/YAYIN.md](docs/YAYIN.md)), ardından mağaza incelemesi.
