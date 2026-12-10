// Varsayılan KVKK aydınlatma metni şablonu (giriş-çıkış takibi için).
// Şirketler kendi hukuk danışmanlarının onayladığı metni ayarlardan girebilir; metin değişince
// sürüm artar ve çalışanlardan yeniden onay istenir.
export function defaultKvkkText(company: string): string {
  return `KİŞİSEL VERİLERİN KORUNMASI — GİRİŞ-ÇIKIŞ TAKİBİ AYDINLATMA METNİ

Veri sorumlusu: ${company}

6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında, işyerine giriş-çıkış kayıtlarınızın tutulması amacıyla aşağıdaki verileriniz işlenmektedir.

1. İşlenen veriler
• Giriş ve çıkış zamanı (sunucu saati)
• Kayıt anında: cihazınızın bağlı olduğu Wi-Fi erişim noktasının adı ve donanım adresi (BSSID), internet bağlantısının genel IP adresi ve o anki konum bilgisi
• Uygulamanın cihazınıza atadığı cihaz kimliği, cihaz modeli ve işletim sistemi
• Bildirim gönderebilmek için bildirim anahtarı

Otomatik giriş-çıkış: Şirketiniz bu özelliği açtıysa ve telefonunuzda "Her zaman" konum iznini verdiyseniz, telefonunuz yalnızca işyeri bölgesine girdiğinizi ve bölgeden çıktığınızı algılar; bu anlarda giriş veya çıkış kaydı otomatik alınır ve size bildirim gösterilir. Bölge dışındaki konumunuz ve gün içindeki hareketleriniz kaydedilmez, sürekli konum takibi yapılmaz. İzni vermezseniz ya da telefon ayarlarından kapatırsanız kayıtlarınızı butonla yaparsınız.

Kayıtlarınızı kendiniz değiştiremezsiniz; hatalı bir gün için uygulamadan düzeltme talebi bırakırsınız, düzeltmeyi yöneticiniz gerekçesiyle yapar ve bu işlem kayıt altına alınır.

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
