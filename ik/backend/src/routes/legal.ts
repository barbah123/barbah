// Mağaza başvurusu için zorunlu herkese açık sayfalar: gizlilik politikası, kullanım koşulları, destek,
// hesap silme açıklaması. App Store Connect / Google Play Console'a bu URL'ler girilir.
import type { Env } from '../index.ts';
import { HttpError } from '../lib/http.ts';

function page(title: string, body: string): Response {
  return new Response(
    `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>body{font:16px/1.6 -apple-system,system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;color:#1c2333}
h1{font-size:26px}h2{font-size:18px;margin-top:28px}small{color:#6b7489}</style></head><body>${body}</body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } }
  );
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

export async function legalRoutes(request: Request, env: Env, path: string): Promise<Response> {
  const entity = esc(env.LEGAL_ENTITY || '[Hizmet sağlayıcı unvanı]');
  const mail = esc(env.SUPPORT_EMAIL || '[destek e-postası]');
  const app = esc(env.APP_NAME || 'Rita');

  if (path === '/legal/privacy') {
    return page(`${app} — Gizlilik Politikası`, `
<h1>${app} Gizlilik Politikası</h1><small>Son güncelleme: 2026-12</small>
<p>${app}, işverenlerin (müşteri şirketlerin) çalışanlarının personel ve giriş-çıkış kayıtlarını yönetmesi için sunulan bir yazılım hizmetidir. Çalışan verileri bakımından <b>veri sorumlusu, çalışanın işvereni olan şirkettir</b>; ${entity} bu verileri işverenin talimatıyla işleyen <b>veri işleyendir</b>. Şirket hesabını açan yöneticinin hesap bilgileri bakımından ise ${entity} veri sorumlusudur.</p>
<h2>Toplanan veriler</h2>
<ul>
<li>Hesap: ad, soyad, e-posta, telefon (isteğe bağlı), unvan, birim, rol, parola özeti (parolanın kendisi saklanmaz)</li>
<li>Giriş-çıkış kaydı: zaman; kayıt anında cihazın bağlı olduğu Wi-Fi erişim noktasının adı ve donanım adresi (BSSID), bağlantının genel IP adresi, kayıt anındaki konum (enlem/boylam ve doğruluk)</li>
<li>Cihaz: uygulamanın ürettiği cihaz kimliği, cihaz modeli, işletim sistemi, bildirim anahtarı</li>
</ul>
<p><b>Konum yalnızca giriş-çıkış kaydı anında okunur.</b> Kayıt butonla ya da, işveren otomatik giriş-çıkışı açtıysa ve kullanıcı "Her zaman" konum iznini verdiyse, telefon işyeri bölgesine girdiğinde veya bölgeden çıktığında otomatik alınır. Bunun için telefonun işletim sistemi yalnızca işyeri bölgesinin sınırını izler; bölge dışındaki konum ve gün içindeki hareketler sunucuya gönderilmez ve saklanmaz, sürekli konum takibi yapılmaz. Kullanıcı izni istediği zaman telefon ayarlarından kapatabilir; bu durumda kayıt butonla yapılır. Reklam, izleme (tracking) veya üçüncü taraf analitik SDK'sı kullanılmaz; veriler satılmaz ve reklam amacıyla paylaşılmaz.</p>
<h2>Kullanım amaçları</h2>
<p>Çalışma süresi ve puantajın hesaplanması, kaydın işyerinde ve çalışana ait cihazdan yapıldığının doğrulanması, giriş/çıkış hatırlatmaları ve onay bildirimleri, hizmetin güvenliği.</p>
<h2>Saklama ve silme</h2>
<p>Çalışan uygulama içinden <i>Hesabım → Hesabımı sil</i> ile hesabını silebilir; giriş bilgileri, cihaz ve bildirim kayıtları hemen silinir. İşverenin yasal saklama yükümlülüğü bulunan çalışma kayıtları işveren tarafından mevzuattaki süreler boyunca saklanır; silme talebi işverene iletilir. Şirket yöneticisi <i>Şirket ayarları → Şirket hesabını sil</i> ile tüm şirket verisini silebilir; veriler 30 gün içinde kalıcı olarak silinir.</p>
<h2>Altyapı ve aktarım</h2>
<p>Hizmet Cloudflare altyapısında barındırılır; bildirimler Expo, Apple (APNs) ve Google (FCM) üzerinden iletilir. Bu hizmet sağlayıcılar yurt dışında bulunabilir.</p>
<h2>Haklarınız ve iletişim</h2>
<p>KVKK m.11 kapsamındaki haklarınız için öncelikle işvereninize, hizmetle ilgili sorular için ${mail} adresine başvurabilirsiniz.</p>`);
  }

  if (path === '/legal/terms') {
    return page(`${app} — Kullanım Koşulları`, `
<h1>${app} Kullanım Koşulları</h1><small>Son güncelleme: 2026-12</small>
<p>Bu koşullar ${entity} ile ${app} hizmetini kullanan şirketler ve kullanıcılar arasındadır.</p>
<h2>Hizmet</h2><p>Personel kayıtları ve giriş-çıkış takibi için abonelikle sunulan bir yazılım hizmetidir. 30 günlük ücretsiz deneme sonunda paket seçilmezse hesap salt okunur hâle gelir.</p>
<h2>Müşterinin sorumlulukları</h2><p>Şirket, çalışanlarını KVKK kapsamında aydınlatmak, gerekli hukuki dayanağı sağlamak ve hesap bilgilerini güvende tutmakla yükümlüdür. Uygulama içi aydınlatma metni şablon niteliğindedir; şirket kendi metnini girebilir.</p>
<h2>Veri işleme</h2><p>${entity}, çalışan verilerini yalnızca müşterinin talimatı ve bu hizmetin sunulması amacıyla işler (veri işleyen). Ayrıntılar için Gizlilik Politikası'na bakınız.</p>
<h2>Sorumluluğun sınırı</h2><p>Puantaj ve ücret hesaplarının mevzuata uygunluğunun son kontrolü işverene aittir.</p>
<h2>İletişim</h2><p>${mail}</p>`);
  }

  if (path === '/legal/support') {
    return page(`${app} — Destek`, `<h1>${app} Destek</h1>
<p>Giriş yapamıyorsanız veya telefonunuzu değiştirdiyseniz şirketinizin İK yöneticisinden yeni aktivasyon kodu isteyin.</p>
<p>Diğer tüm sorular için: <b>${mail}</b></p>
<h2>Hesap silme</h2><p>Uygulamada <i>Hesabım → Hesabımı sil</i>. Şirket hesabı için: <i>Şirket ayarları → Şirket hesabını sil</i>.</p>`);
  }

  throw new HttpError(404, 'Bulunamadı');
}
