// Çevrimdışı çalışma: motor önbellekten, geri kalanı önce ağdan.
const ONBELLEK = 'satranc-2';
const DOSYALAR = ['./', 'index.html', 'stil.css', 'uygulama.js', 'dil.js', 'motor.js', 'ses.js', 'kamera.js', 'gorme.js', 'manifest.webmanifest', 'ikon.svg',
  'vendor/chess.js', 'vendor/stockfish-19-lite-single.js', 'vendor/stockfish-19-lite-single.wasm'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(ONBELLEK).then((c) => c.addAll(DOSYALAR)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((k) => Promise.all(k.filter((x) => x.startsWith('satranc-') && x !== ONBELLEK).map((x) => caches.delete(x))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/vendor/')) {
    e.respondWith(caches.match(e.request).then((r) => r ?? fetch(e.request)));
    return;
  }
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(ONBELLEK).then((c) => c.put(e.request, k))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
