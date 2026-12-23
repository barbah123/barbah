# Satranç Koçu

Satranç bilmeyen birine sesli ve yazılı hamle komutu veren web uygulaması. Rakibin hamlesini
söylersin, Stockfish cihazın içinde en iyi cevabı bulur, uygulama "Atı G1'den F3'e oynat.
İki kare ileri, bir kare sola." diye tarif eder. Sunucusu yoktur; ilk açılıştan sonra çevrimdışı çalışır
(ses tanıma tarayıcıya bağlıdır ve internet isteyebilir).

Antrenman ve rakibin bildiği dostluk oyunları içindir. Turnuvada ve puanlı oyunda motor yardımı hiledir.

## Gözlükle kullanım

**Ekransız modeller (Ray-Ban Meta, Oakley Meta):** Gözlük telefona Bluetooth ile bağlıyken adresi telefonda
aç. Komutlar gözlüğün hoparlöründen gelir. Telefon ekranı açık kalmalı. Mikrofon olarak gözlüğün mü telefonun mu
kullanılacağına telefon karar verir.

**Meta Ray-Ban Display:** Uygulama doğrudan gözlükte açılır (600×600, ok tuşu + Enter). Gözlüğe eklemek için şu
bağlantının QR kodunu okut; adres HTTPS olmalı ve URL kodlanmalı:

    fb-viewapp://web_app_deep_link?appName=Satranc&appUrl=https%3A%2F%2Fsatranc-kocu.pages.dev

Üçüncü taraf uygulamalarda Türkçe sesin gözlükte çalıştığı Meta belgelerinde yazmıyor; komut her durumda ekranda görünür.

## Telefon kamerasıyla izleme

Telefonu tahtayı mümkün olduğunca tepeden (en az 60°, tercihen 75°+) görecek şekilde sabitle, oyunda **Kamera**'ya
bas, dört noktayı oyun alanının köşelerine sürükle ve **İzlemeye başla** de. Sonra iki tarafın hamleleri de
tahtadan okunur. Emin olamazsa seçenek sunar. Tahta ile ekran ayrışırsa tahtayı düzeltip **Eşitle**'ye bas.
Görüntü cihazdan çıkmaz. Taşları tanımaz, değişen karelere uyan yasal hamleyi arar; bu yüzden oyun uygulamadaki
konumdan başlamalıdır. Piyon terfisini vezir sayar. Doğruluk yalnızca yapay görüntülerle ölçüldü (`test/sahne.js`).

## Sesli komutlar

| Ne zaman | Söyle |
| --- | --- |
| Rakip oynadı | "e7 e5", "at f6", "kısa rok", "fil atı aldı", "Edirne yedi Edirne beş" |
| Komutu uyguladın | "tamam" / "oynadım" |
| Her zaman | "tekrar", "geri al" |
| Komut verilince | "neden", "farklı oynadım" |

## Geliştirme

```bash
npm start
```

```bash
npm test
```

- `public/dil.js` — Türkçe tarif, gerekçe ve hamle anlama
- `public/motor.js` — Stockfish 19 lite (UCI, Web Worker)
- `public/ses.js` — konuşma ve dinleme
- `public/gorme.js`, `public/kamera.js` — kameradan hamle bulma
- `public/uygulama.js` — oyun akışı ve ekran
- Yayın: main'e birleşince `.github/workflows/deploy-satranc.yml` Cloudflare Pages'e gönderir.
- Yayınlanan dosyaları değiştirince `public/sw.js` içindeki `ONBELLEK` sürümünü artır (`vendor/` için zorunlu).

## Lisans notu

`public/vendor/` içindeki Stockfish.js GPL-3.0 lisanslıdır (kaynak: github.com/nmrugg/stockfish.js, v19.0.2).
Uygulamayı dağıtırken GPL koşulları geçerlidir. chess.js BSD-2-Clause lisanslıdır.
