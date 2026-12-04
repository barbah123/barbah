# KVKK uyumu

> Bu belge teknik tasarımın KVKK açısından nasıl kurgulandığını özetler; hukuki görüş değildir.
> Satışa çıkmadan önce aydınlatma metni, kullanım koşulları ve veri işleme sözleşmesi bir hukukçuya
> kontrol ettirilmelidir.

## Roller

| Veri | Veri sorumlusu | Veri işleyen |
|---|---|---|
| Çalışanların personel ve giriş-çıkış verisi | **Müşteri şirket** (işveren) | Biz (yazılım sağlayıcı) |
| Şirket hesabını açan yöneticinin hesap verisi, faturalama | Biz | — |

Bu nedenle her müşteriyle **veri işleme sözleşmesi** (KVKK m.12 kapsamında) yapılmalıdır. Kullanım
koşullarında bu ilişki tanımlı (`/legal/terms`), ayrıca imzalı bir sözleşme şablonu hazırlanmalı.

## Teknik önlemler

| İlke | Uygulama |
|---|---|
| Veri minimizasyonu | Konum **yalnızca butona basıldığı an bir kez** okunur, arka planda toplanmaz (Android'de arka plan konum izni engellendi). Telefonun MAC adresi toplanmaz; yalnızca şirket erişim noktasının BSSID'si. |
| Aydınlatma | İlk girişte aydınlatma metni gösterilir; onaylanmadan giriş-çıkış yapılamaz. Onay sürüm, zaman ve IP ile `consents` tablosunda saklanır. |
| Metin güncellemesi | Şirket metni değiştirirse sürüm artar; tüm çalışanlardan yeniden onay istenir. |
| Erişim kontrolü | Rol bazlı yetki; müdür yalnızca kendi ekibini görür. Çalışan rehberinde telefon ve işe giriş tarihi gibi alanlar yalnızca İK'ya açıktır. |
| İzlenebilirlik | Tüm yönetim işlemleri `audit_log` tablosuna yazılır. |
| Güvenlik | Parolalar PBKDF2 ile özetlenir. Davet kodları yalnızca özet (hash) olarak saklanır. Giriş ve kod denemelerinde hız sınırı var. Tüm trafik HTTPS. |
| Vize belgeleri | Pasaport/vize bilgisi içerdiği için en sıkı kural: yönetici ve İK yükler ve siler ama **içeriği açamaz**; yalnızca çalışanın kendisi 5 dakika geçerli kişisel bir bağlantıyla açar. Dosyalar R2'de, şirkete özel anahtarla AES-256-GCM ile şifreli durur; dosya türü içerikten doğrulanır (PDF/JPG/PNG/HEIC). Yükleme, açma ve silme `audit_log`'a yazılır. Çalışan hesabını silerse belgeleri de silinir. |
| Silme | Çalışan uygulamadan hesabını silebilir; giriş, cihaz ve bildirim verileri hemen silinir, İK'ya talep düşer. Şirket silinince tüm veri 30 gün sonra kalıcı olarak silinir. |
| Saklama | Giriş-çıkış kayıtları işverenin yasal saklama yükümlülüğü kapsamında kalır. *Yapılacak:* şirket bazında saklama süresi ayarı ve süresi dolan kayıtların otomatik anonimleştirilmesi. |

## Yurt dışına aktarım

Altyapı Cloudflare (D1/Workers), bildirimler Expo, Apple ve Google üzerinden çalışır; veriler yurt
dışındaki sunuculara aktarılabilir. Aydınlatma metni şablonunda bu belirtilmiştir. Kamu kurumu veya
yurt içinde barındırma şartı koyan müşteriler için ileride yurt içi barındırma seçeneği gerekebilir:
mimari, veri katmanı değiştirilerek Postgres + yurt içi sunucuya taşınabilecek şekilde kuruldu.

## Müşteriye verilecek doküman paketi (yapılacak)

- Aydınlatma metni şablonu (uygulamada mevcut, müşteri kendi metnini girebilir)
- Veri işleme sözleşmesi şablonu
- VERBİS kaydı için veri envanteri özeti (kategori, amaç, saklama süresi, alıcı grupları)
