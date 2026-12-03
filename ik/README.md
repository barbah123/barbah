# İK — Personel Yönetimi ve Giriş-Çıkış (PDKS)

Kolay İK incelemesinden çıkan yol haritasının ilk adımı. Mobil uygulama (iOS + Android) ve
Cloudflare üzerinde çalışan bir API'den oluşur. Bu sürümde **Faz 0** (altyapı, kimlik doğrulama,
roller), **Faz 1'in çekirdeği** (çalışanlar, birimler) ve **giriş-çıkış takibi** hazır.

```
ik/
├─ backend/   Cloudflare Workers + D1 (SQLite) — REST API, TypeScript
└─ mobile/    Expo (React Native) — tek kod tabanı, iOS + Android
```

## Alınan kararlar

| Karar | Seçim | Neden |
|---|---|---|
| Stack | Cloudflare Workers + D1 + Expo | Repodaki diğer projelerle aynı yapı: aynı deploy hattı, sunucu yönetimi yok, aynı mobil kalıplar |
| Kapsam | **Baştan çok şirketli** (her tabloda `tenant_id`) | Sonradan eklemek çok pahalı; tek şirketle kullanırken maliyeti sıfır |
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

### Sonraki adım: otomatik hatırlatma (geofence)

Tam otomatik "Wi-Fi'a bağlanınca giriş yaz" iOS'ta mümkün değil: Apple, arka planda Wi-Fi
değişikliğini uygulamalara bildirmiyor. Bunun yerine işyeri etrafına **coğrafi çit (geofence)**
kurup, çalışan alana girince **"İşe giriş yapmak ister misin?"** bildirimi gönderilebilir
(`expo-location` + `expo-task-manager`, "her zaman" konum izni + development build gerekir).
Bildirimden tek dokunuşla giriş yapılır. Yalnızca belirli bir ağa bağlı cihazlarda tam otomatik
kayıt istenirse, kurumsal MDM ile yönetilen telefonlarda NEHotspot/Wi-Fi tetikleyicileri bir
seçenek olabilir. Bu V2 konusu.

## Veri modeli

```
tenants ─┬─ departments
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
| POST | `/auth/setup` | Yeni şirket + ilk admin |
| POST | `/auth/login` | Giriş |
| GET | `/me`, `/me/network` | Profil; sunucunun gördüğü IP (işyeri kurulumu için) |
| PUT | `/me/password` | Parola değiştir |
| GET/POST | `/employees` | Liste (rol bazlı alanlar) / ekle (isteğe bağlı giriş hesabıyla) |
| GET/PUT | `/employees/:id` | Detay / güncelle (rol dahil) |
| POST | `/employees/:id/terminate` | İşten çıkış |
| GET/POST/PUT/DELETE | `/departments[/:id]` | Birimler |
| GET/POST/PUT/DELETE | `/workplaces[/:id]` | İşyerleri |
| POST | `/devices/register` | Uygulama açılışında cihaz bildirimi |
| GET | `/devices?status=pending` | Cihaz talepleri |
| POST | `/devices/:id/approve`, `/devices/:id/revoke` | Cihaz onayı / iptali |
| POST | `/attendance/punch` | Giriş/çıkış (`type` verilmezse sıradaki işlem) |
| GET | `/attendance/today` | Bugünkü durum |
| GET | `/attendance/history?employee_id&from&to` | Günlük özetler (en fazla 92 gün) |
| GET | `/attendance/daily?date` | Ekip tablosu: geldi / içeride / gelmedi |
| GET | `/attendance/review` | Onay bekleyen kayıtlar |
| POST | `/attendance/:id/review` | `{decision: approve\|reject}` |
| POST | `/attendance/manual` | Unutulan kayıt için İK girişi (`date` + `time` + `note`) |

## Geliştirme

```bash
cd ik/backend
npm install
cp .dev.vars.example .dev.vars
npm run migrate:local
npm run dev            # http://localhost:8787
npm test               # doğrulama, IP/CIDR, saat dilimi testleri
npm run typecheck
```

```bash
cd ik/mobile
npm install
EXPO_PUBLIC_API_URL=http://<bilgisayar-ip>:8787 npx expo start
```

**Not:** Expo Go'da iOS Wi-Fi BSSID okunamaz (özel yetki gerekir). IP ve GPS doğrulaması yine
çalışır. Tam özellik için development build kullanılmalı (`npx expo run:ios` / EAS Build). Apple
hesabında "Access WiFi Information" yeteneği açık olmalı.

Deploy: `main`'e `ik/backend/**` değişikliği gelince `.github/workflows/deploy-ik.yml`
D1 veritabanını oluşturur, migration'ları uygular ve Worker'ı yayınlar (`ik-api.barbah.workers.dev`).

## Yol haritası (kalan)

- **Faz 1 tamamlama:** çalışan profil sekmeleri (kariyer/pozisyon geçmişi, sözleşme), özel alanlar,
  Excel içe/dışa aktarma, org şeması
- **Giriş-çıkış V2:** geofence hatırlatma bildirimi, vardiya/mesai planı → geç kalma ve fazla mesai
  hesabı, çalışanın "kayıt düzeltme talebi", aylık puantaj Excel çıktısı, KVKK aydınlatma metni onayı
- **Faz 2:** İzin yönetimi (4857 sayılı İş Kanunu'na göre hak ediş, onay zinciri, resmi tatiller).
  Puantaj izinlerle birleşince "gelmedi" yerine "izinli" görünecek.
- **Faz 3–6:** Genel talep motoru, takvim, raporlar, bordro, web paneli, webhook
