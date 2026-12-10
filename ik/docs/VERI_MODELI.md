# Rita İK — Veri modeli ve aktarım (Kolay İK → Rita)

Bu belge, başka bir sistemden (Kolay İK) alınan verinin Rita'ya aktarılması için **dönüştürme (Transform)**
adımının hedefini tanımlar. İki bölümden oluşur:

1. **Aktarım biçimi (hedef):** Dönüştürme script'inin üretmesi gereken CSV dosyaları. Rita'nın
   "Kolay İK'dan aktar" sihirbazı bu dosyaları okur, doğrular, önizletir ve yazar.
2. **Veritabanı şeması (bilgi için):** Rita'nın gerçek tabloları (Cloudflare D1 / SQLite).

> **Önemli:** Doğrudan veritabanına SQL ile yazmayın. TC kimlik no, IBAN, hesap no ve engellilik derecesi
> uygulama katmanında şirkete özel anahtarla **şifreli** (AES-GCM) saklanır, belgeler şifreli olarak R2'de
> durur, yıllık izin hakkı ve gün sayıları sunucuda hesaplanır, her yazma denetim kaydına (audit_log) düşer.
> Bu yüzden hedef, aşağıdaki **CSV aktarım biçimidir**; şifreleme, eşleme ve doğrulamayı Rita yapar.

---

## 1. Aktarım biçimi (dönüştürmenin çıktısı)

Genel kurallar:

| Kural | Değer |
|---|---|
| Kodlama | UTF-8 (BOM olabilir) |
| Ayraç | `;` (noktalı virgül). Değerde `;`, `"` ya da satır sonu varsa çift tırnak içine alın, içteki `"` → `""` |
| Başlık | İlk satır sütun adları (aşağıdaki adlar, küçük harf, Türkçe karakter yok) |
| Tarih | `YYYY-MM-DD` (ör. `2021-03-15`) |
| Tarih-saat | `YYYY-MM-DD HH:MM` **İstanbul yerel saati** (Rita UTC'ye çevirir) |
| Evet/Hayır | `1` / `0` |
| Boş değer | Boş bırakın (`NULL`, `-`, `yok` yazmayın) |
| Kimlik | Her kaydın kaynak sistemdeki kimliği `harici_id` sütununda. Aynı dosya tekrar yüklenirse kayıt **güncellenir**, çoğalmaz |
| Çalışana bağlama | `calisan_harici_id` (Kolay İK kişi kimliği). Yoksa `tckn` ya da `e_posta` ile eşlenir |

### 1.1 `calisanlar.csv` — çalışan künyesi ve özlük bilgileri (zorunlu, ilk yüklenir)

| Sütun | Zorunlu | Biçim / izin verilen değerler | Rita alanı |
|---|---|---|---|
| `harici_id` | ✔ | Kolay İK kişi kimliği | (eşleme tablosu) |
| `ad` | ✔ | | employees.first_name |
| `soyad` | ✔ | | employees.last_name |
| `tckn` | | 11 hane, algoritma kontrolü yapılır | employee_profiles.national_id_enc (şifreli) |
| `e_posta` | | İş e-postası; hesap açılışı ve davet için kullanılır, şirket içinde tekil olmalı | employees.email |
| `telefon` | | İş telefonu, `+90 5xx xxx xx xx` ya da `05xx…` | employees.phone |
| `birim` | | Birim adı. Yoksa oluşturulur | departments.name → employees.department_id |
| `ust_birim` | | Birimin bağlı olduğu üst birim adı | departments.parent_id |
| `unvan` | | | employees.title |
| `yonetici_harici_id` | | Bağlı olduğu yöneticinin `harici_id`'si (ya da `yonetici_e_posta`) | employees.manager_id |
| `isyeri` | | Çalışma yeri / şube adı. Yoksa oluşturulur (konum sonra girilir) | workplaces.name → employees.workplace_id |
| `ise_giris` | ✔* | Tarih. *Yıllık izin hakkı bundan hesaplanır | employees.hire_date |
| `dogum_tarihi` | | Tarih (18 yaş altı / 50 yaş üstü en az 20 gün izin kuralı için) | employees.birth_date |
| `calisma_tipi` | | `belirsiz_sureli` \| `belirli_sureli` \| `part_time` \| `stajyer` | employees.employment_type |
| `sozlesme_bitis` | | Tarih (belirli süreli için) | employees.contract_end_date |
| `calisma_sekli` | | `ofis` \| `uzaktan` \| `hibrit` \| `saha` | employees.work_mode |
| `durum` | ✔ | `aktif` \| `pasif` (işten ayrılmış) | employees.status (`active`/`passive`) |
| `cikis_tarihi` | | Tarih (pasif ise) | employees.termination_date |
| `cikis_nedeni` | | Serbest metin ya da SGK çıkış kodu açıklaması | employees.termination_reason |
| `rol` | | `admin` \| `hr` \| `manager` \| `employee` (boşsa `employee`) | users.role (hesap açıldığında) |
| `cinsiyet` | | `erkek` \| `kadin` \| `belirtilmemis` | employee_profiles.gender |
| `uyruk` | | Ülke adı (ör. `Türkiye`) | employee_profiles.nationality |
| `engel_derecesi` | | `yok` \| `1` \| `2` \| `3` (özel nitelikli veri, şifreli) | employee_profiles.disability_enc |
| `askerlik` | | `tamamlandi` \| `muaf` \| `tecilli` \| `yapilmadi` | employee_profiles.military_status |
| `medeni_durum` | | `bekar` \| `evli` \| `bosanmis` \| `dul` | employee_profiles.marital_status |
| `cocuk_sayisi` | | Tam sayı | employee_profiles.children_count |
| `adres1`, `adres2`, `il`, `ulke`, `posta_kodu` | | | employee_profiles.address_line1/2, city, country, postal_code |
| `ev_telefonu`, `kisisel_e_posta`, `kisisel_telefon` | | | employee_profiles.home_phone, personal_email, personal_phone |
| `acil_kisi`, `acil_telefon`, `acil_yakinlik` | | | employee_profiles.emergency_name/phone/relation |
| `banka`, `hesap_turu`, `hesap_no`, `iban` | | `hesap_turu`: `vadesiz` \| `maas` \| `diger`; IBAN `TR` + 24 hane, kontrol edilir | employee_profiles.bank_name, account_type, account_no_enc, iban_enc |

Kolay İK'daki değer listeleri farklıysa (ör. "Belirsiz Süreli", "Kadın") dönüştürmede yukarıdaki kodlara çevirin;
çevrilemeyen değerleri boş bırakmak yerine `aktarim_notlari.csv`'ye yazın (bkz. 1.8).

### 1.2 `egitim.csv` — eğitim geçmişi (isteğe bağlı)

| Sütun | Zorunlu | Biçim |
|---|---|---|
| `calisan_harici_id` | ✔ | |
| `seviye` | ✔ | `ilkokul` \| `ortaokul` \| `lise` \| `onlisans` \| `lisans` \| `yuksek_lisans` \| `doktora` |
| `durum` | | `mezun` \| `devam` \| `terk` (boşsa `mezun`) |
| `okul` | ✔ | |
| `bolum` | | |
| `baslangic_yili`, `bitis_yili` | | Dört haneli yıl |

### 1.3 `izinler.csv` — izin geçmişi

| Sütun | Zorunlu | Biçim / açıklama |
|---|---|---|
| `harici_id` | ✔ | Kolay İK izin kaydı kimliği |
| `calisan_harici_id` | ✔ | |
| `tur` | ✔ | Rita izin türü kodu (aşağıdaki tablo). Karşılığı yoksa `diger` yazın ve `tur_adi` doldurun; Rita o adla yeni tür açar |
| `tur_adi` | | Kolay İK'daki tür adı (bilgi ve `diger` için) |
| `baslangic` | ✔ | Tarih |
| `bitis` | ✔ | Tarih (tek günlükte başlangıçla aynı) |
| `yarim_gun` | | `1` yalnızca tek günlük yarım gün izinde |
| `gun` | ✔ | Kolay İK'nın düştüğü gün sayısı (ondalık `,` ya da `.`). **Rita yeniden hesaplamaz**, olduğu gibi saklar; farklıysa uyarır |
| `durum` | ✔ | `onaylandi` \| `reddedildi` \| `iptal` \| `bekliyor` |
| `aciklama` | | Çalışanın notu |
| `onaylayan` | | Onaylayan / reddeden kişinin adı soyadı (Rita'da hesabı olmayabilir, ad olarak saklanır) |
| `karar_tarihi` | | Tarih-saat |
| `karar_notu` | | Ret / iptal gerekçesi |
| `talep_tarihi` | | Tarih-saat |
| `kurum` | | Hastalık raporunu veren kurum (yalnız `sick`) |
| `belge_dosyasi` | | Rapor belgesinin `belgeler/` klasöründeki dosya adı (yalnız `sick`, bkz. 1.6) |

Rita izin türleri (varsayılan; şirket ayarlarından açılıp kapatılabilir):

| `tur` kodu | Ad | Ücretli | Sayım | Yıllık izinden düşer | Tek talepte en fazla |
|---|---|---|---|---|---|
| `annual` | Yıllık izin | ✔ | iş günü | ✔ | — |
| `excuse` | Mazeret izni | ✔ | iş günü | | — |
| `sick` | Hastalık (rapor) | | takvim günü | | — |
| `unpaid` | Ücretsiz izin | | takvim günü | | — |
| `marriage` | Evlilik izni | ✔ | iş günü | | 3 |
| `bereavement` | Ölüm izni | ✔ | iş günü | | 3 |
| `paternity` | Babalık izni | ✔ | iş günü | | 5 |
| `maternity` | Doğum izni | | takvim günü | | 112 |

Aktarılan geçmiş izinlerde "tek talepte en fazla" ve "tarih çakışması" kontrolleri uyarı olarak raporlanır, aktarımı durdurmaz.
`bekliyor` durumundaki izinler Rita'da onay bekleyen talep olarak açılır (yöneticiye bildirim **gitmez**).

### 1.4 `izin_bakiyeleri.csv` — yıllık izin açılış bakiyesi (önemli)

Rita yıllık izin hakkını saklamaz; işe giriş ve doğum tarihinden **4857 s. Kanun md. 53**'e göre her seferinde hesaplar:
`kalan = hak edilen (hesaplanan) + düzeltmeler − onaylı yıllık izinler`. Kolay İK'daki kalanla aynı sonucu almak için
Rita her çalışana bir **açılış düzeltmesi** (`leave_adjustments`) yazar:

`düzeltme = kolayik_kalan − (rita_hak_edilen − aktarılan_onaylı_yıllık_izin_günleri)`

| Sütun | Zorunlu | Biçim |
|---|---|---|
| `calisan_harici_id` | ✔ | |
| `kalan_gun` | ✔ | Kolay İK'daki **bugünkü kalan yıllık izin** (eksi olabilir: avans) |
| `bakiye_tarihi` | ✔ | Kalanın okunduğu gün (tarih). Aktarım bu güne göre hesaplar |
| `hak_edilen_toplam` | | Kolay İK'ya göre işe girişten bu yana toplam hak (karşılaştırma için) |
| `kullanilan_toplam` | | Kolay İK'ya göre toplam kullanılan (karşılaştırma için) |
| `aciklama` | | Düzeltme kaydına not (boşsa "Kolay İK'dan devreden bakiye") |

Aktarım raporunda her çalışan için Kolay İK hakkı ile Rita'nın yasal hesabı yan yana gösterilir; fark çıkanlar ayrıca listelenir.

### 1.5 `giris_cikis.csv` — giriş-çıkış geçmişi

İki biçimden biri kullanılabilir (sütunlara bakılarak anlaşılır):

**a) Olay bazlı** (her okutma bir satır — tercih edilen):

| Sütun | Zorunlu | Biçim |
|---|---|---|
| `calisan_harici_id` | ✔ | |
| `zaman` | ✔ | Tarih-saat, İstanbul yerel |
| `tip` | ✔ | `giris` \| `cikis` |
| `isyeri` | | İşyeri adı |
| `not` | | |

**b) Gün bazlı** (puantaj çıktısı):

| Sütun | Zorunlu | Biçim |
|---|---|---|
| `calisan_harici_id` | ✔ | |
| `tarih` | ✔ | Tarih |
| `ilk_giris` | | `HH:MM` |
| `son_cikis` | | `HH:MM` (gece yarısını geçen vardiyada ertesi günün saati; `+1` ekleyin: `02:10+1`) |
| `not` | | |

Rita'da çalışılan süre = **son çıkış − ilk giriş** (mola düşülmez). Aktarılan kayıtlar `kaynak = aktarim` olarak işaretlenir,
onaya düşmez, konum/cihaz doğrulaması yapılmaz. Devamsızlık, geç kalma ve izinli günler Rita'da kayıtlardan ve izinlerden
**hesaplanır**; bu yüzden "gelmedi", "geç kaldı" gibi özet sütunlarını aktarmayın.

### 1.6 `belgeler/` + `belgeler.csv` — çalışan belgeleri (isteğe bağlı)

Dosyalar bir `belgeler/` klasöründe (ya da ZIP'te), liste `belgeler.csv`'de:

| Sütun | Zorunlu | Biçim |
|---|---|---|
| `calisan_harici_id` | ✔ | |
| `dosya` | ✔ | `belgeler/` içindeki dosya adı |
| `kategori` | ✔ | `vize` \| `hastalik_raporu` \| `diger` |
| `baslik` | ✔ | Ör. "Schengen vizesi", "İş sözleşmesi" |
| `ulke`, `gecerlilik_bitis` | | Vize için (tarih) |
| `izin_harici_id` | | `hastalik_raporu` ise bağlı olduğu izin kaydı |

Kabul edilen dosyalar: PDF, JPG, PNG, HEIC; tek dosya en fazla 10 MB. Hepsi şifreli saklanır.

### 1.7 Bordro

Rita'da şu an **bordro modülü yoktur**; maaş, prim, kesinti, SGK bildirgesi gibi bordro verisi için tablo bulunmuyor.
Bordro geçmişi aktarılmayacaksa Kolay İK'dan PDF/Excel olarak arşivlenmesini öneririz. Bordro modülü planlanırsa
ayrı bir aktarım biçimi tanımlanacaktır. (Banka/IBAN bilgisi özlük alanlarında, bkz. 1.1.)

### 1.8 `aktarim_notlari.csv` — dönüştürmede kalan sorunlar (isteğe bağlı)

| Sütun | Biçim |
|---|---|
| `dosya` | Hangi çıktı (ör. `calisanlar.csv`) |
| `harici_id` | Kayıt |
| `alan` | Sütun |
| `kaynak_deger` | Kolay İK'daki değer |
| `sorun` | Neden çevrilemedi |

### Yükleme sırası

`calisanlar.csv` → `egitim.csv` → `izinler.csv` → `izin_bakiyeleri.csv` → `giris_cikis.csv` → `belgeler.csv`

Her adım önce **deneme** olarak çalışır (eklenecek / güncellenecek / hatalı satır sayıları), onaydan sonra yazılır ve
tek aktarım kimliğiyle geri alınabilir.

---

## 2. Veritabanı şeması (Cloudflare D1 / SQLite)

Genel: her tabloda `tenant_id` (şirket), kimlikler UUID metin, zaman damgaları **UTC unix saniyesi**, tarihler
`YYYY-MM-DD` metin; gün gruplaması `tenants.timezone` (varsayılan `Europe/Istanbul`) ile yapılır.

### Şirket ve organizasyon

```sql
tenants (id, name, timezone, country, workdays /*JSON [1..7]*/, work_start, work_end, late_tolerance_min,
         legal_name, tax_office, tax_no, phone, website, address, kvkk_version, permissions /*JSON*/, status, …)

departments (id, tenant_id, name, parent_id → departments.id, manager_employee_id, created_at)

workplaces (id, tenant_id, name, address, lat, lng, radius_m, allowed_ips /*JSON*/, wifi_bssids /*JSON*/,
             require_device_binding, created_at)
```

### Çalışan

```sql
employees (
  id, tenant_id, first_name, last_name, email, phone,
  department_id → departments.id, title, manager_id → employees.id, workplace_id → workplaces.id,
  hire_date, birth_date,
  employment_type   -- belirsiz_sureli | belirli_sureli | part_time | stajyer
  contract_end_date,
  work_mode         -- ofis | uzaktan | hibrit | saha
  status            -- active | passive
  termination_date, termination_reason, created_at, updated_at)

employee_profiles (            -- 1:1 employees; *_enc alanlar AES-GCM şifreli
  employee_id PK → employees.id, tenant_id,
  gender, nationality, national_id_enc, disability_enc, military_status, marital_status, children_count,
  address_line1, address_line2, city, country, postal_code,
  home_phone, personal_email, personal_phone,
  emergency_name, emergency_phone, emergency_relation,
  bank_name, account_type, account_no_enc, iban_enc, updated_at, updated_by)

employee_education (id, tenant_id, employee_id, level, status, school, department, start_year, end_year, created_at)

users (id, tenant_id, employee_id → employees.id, email UNIQUE, password_hash, salt,
       role /* admin | hr | manager | employee */, active, created_at)
       -- Giriş hesabı; aktarımda oluşturulmaz, çalışana davet kodu üretilir
```

### İzin

```sql
leave_types (id, tenant_id, code, name, paid, counting /* workdays | calendar */, uses_balance, max_days, active, sort,
             UNIQUE(tenant_id, code))

leave_requests (
  id, tenant_id, employee_id, type_id → leave_types.id,
  start_date, end_date, half_day, days /* REAL */, note,
  status /* pending | approved | rejected | cancelled */,
  created_by → users.id, created_at, decided_by → users.id, decided_at, decision_note)

leave_adjustments (id, tenant_id, employee_id, days /* + devir/avans, − düşüm */, note, created_by, created_at)

leave_files (id, tenant_id, leave_id UNIQUE → leave_requests.id, employee_id, institution,
             file_name, content_type, size, storage_key /* R2 */, iv, uploaded_by, created_at)
```

### Giriş-çıkış

```sql
attendance_events (
  id, tenant_id, employee_id, workplace_id,
  type   /* in | out */, ts /* UTC unix */,
  source /* app | manual  (+ aktarım için 'import' eklenecek) */,
  status /* accepted | flagged | approved | rejected */,
  auto, reasons /*JSON*/, signals /*JSON*/, lat, lng, accuracy_m, ip, ssid, bssid, device_uid,
  note, created_by, reviewed_by, reviewed_at, original_ts, edited_by, edited_at, created_at)

attendance_corrections (id, tenant_id, employee_id, date, message, proposed_in, proposed_out,
                        status /* open | done | rejected | cancelled */, response, resolved_by, resolved_at, created_at)

timesheet_signoffs (…)  -- çalışanın aylık puantaj onayı / itirazı
```

### Belgeler ve denetim

```sql
employee_documents (id, tenant_id, employee_id, category /* visa */, title, country, valid_until,
                    file_name, content_type, size, storage_key, iv, uploaded_by, created_at, …)

audit_log (id, tenant_id, user_id, action, entity, entity_id, data /*JSON*/, created_at)
```

### Hesaplanan (saklanmayan) değerler

- **Yıllık izin hakkı:** işe giriş yıl dönümlerinde 1–5 yıl 14, 5–15 yıl 20, 15+ yıl 26 gün; 18 yaş altı ve 50 yaş üstü en az 20 gün.
- **Kalan izin:** hak edilen + düzeltmeler − onaylı yıllık izin; bekleyenler "kullanılabilir"den düşer.
- **Günlük durum ve çalışılan süre:** giriş-çıkış olaylarından (ilk giriş, son çıkış), resmi tatil ve izinlerden.
