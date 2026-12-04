// Varsayılan KVKK aydınlatma metni şablonu (giriş-çıkış takibi için).
// Şirketler kendi hukuk danışmanlarının onayladığı metni ayarlardan girebilir; metin değişince
// sürüm artar ve çalışanlardan yeniden onay istenir.
export function defaultKvkkText(company: string): string {
  return `KİŞİSEL VERİLERİN KORUNMASI — GİRİŞ-ÇIKIŞ TAKİBİ AYDINLATMA METNİ

Veri sorumlusu: ${company}

6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında, işyerine giriş-çıkış kayıtlarınızın tutulması amacıyla aşağıdaki verileriniz işlenmektedir.

1. İşlenen veriler
• Giriş ve çıkış zamanı (sunucu saati)
• Kaydı yaptığınız anda: cihazınızın bağlı olduğu Wi-Fi erişim noktasının adı ve donanım adresi (BSSID), internet bağlantısının genel IP adresi, konum bilgisi (yalnızca butona bastığınız an, bir kez)
• Uygulamanın cihazınıza atadığı cihaz kimliği, cihaz modeli ve işletim sistemi
• Bildirim gönderebilmek için bildirim anahtarı

Konumunuz sürekli izlenmez; arka planda konum toplanmaz.

2. İşleme amaçları
• Çalışma sürelerinin ve puantajın belirlenmesi, ücret ve fazla çalışma hesabı
• Kaydın işyerinde ve size ait cihazdan yapıldığının doğrulanması
• Giriş/çıkış hatırlatmalarının gönderilmesi

3. Hukuki sebep
KVKK m.5/2-(c) iş sözleşmesinin ifası, (ç) 4857 sayılı İş Kanunu başta olmak üzere hukuki yükümlülüklerin yerine getirilmesi ve (f) veri sorumlusunun meşru menfaati.

4. Aktarım
Veriler yalnızca hizmetin sunulması için yazılım hizmet sağlayıcısına (veri işleyen) ve yasal zorunluluk hâlinde yetkili kamu kurumlarına aktarılır. Altyapı hizmeti yurt dışında bulunan sunucularda sağlanabilir; bu aktarım KVKK m.9 kapsamındaki güvencelere tabidir.

5. Saklama süresi
Giriş-çıkış kayıtları iş ilişkisinin sona ermesinden itibaren yasal zamanaşımı süreleri boyunca saklanır, ardından silinir veya anonim hâle getirilir.

6. Haklarınız
KVKK m.11 uyarınca verilerinize erişme, düzeltilmesini veya silinmesini isteme, işlemeye itiraz etme haklarınız vardır. Başvurularınızı insan kaynakları birimine iletebilirsiniz.`;
}
