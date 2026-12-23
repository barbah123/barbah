import { Chess } from './vendor/chess.js';
import { Motor } from './motor.js';
import { konus, sus, Dinleyici, dinlemeVar } from './ses.js';
import { Kamera, kameraVar } from './kamera.js';
import { fark, esle } from './gorme.js';
import { TAS, komut, rakipOzeti, neden, hamleBul, komutBul, durum } from './dil.js';

const KAYIT = 'satranc-oyun';
const GLIF = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
const kok = document.getElementById('kok');

// Aşamalar: baslangic, yardim, dusunuyor, komut (tavsiye verildi), rakip (hamlesi bekleniyor), farkli (tavsiye dışı hamle), bitti, hata
const d = { asama: 'baslangic', taraf: 'w', oyun: new Chess(), tavsiye: null, secili: null, terfi: null, tahmin: null, not: '', uyari: false };
let motor = null;
let tur = 0; // geç kalan motor/ses yanıtlarını ayıklar
let sonSoz = '';

const dinleyici = new Dinleyici({
  duyuldu: (secenekler) => anla(secenekler),
  hata: (kod) => bildir(kod === 'not-allowed' || kod === 'service-not-allowed' ? 'Mikrofon izni verilmedi.' : 'Mikrofon açılamadı.', true),
});

// Kameranın karşılaştırma görüntüsü: tahtanın, uygulamadaki konumla aynı olduğu son an.
const goz = { esas: null, sonraki: null, beri: 0, uyarildi: false };
const kamera = kameraVar ? new Kamera({
  sabit: kameraSabit,
  basladi: () => { kameraEsitle(); ciz(); soyle('Kamera tahtayı izliyor.'); },
  kapandi: (neden) => { if (d.asama !== 'baslangic') neden ? bildir(neden, true) : ciz('kamera'); },
}) : null;

async function soyle(metin) {
  sonSoz = metin;
  const benim = tur;
  dinleyici.duraklat();
  await konus(metin);
  if (benim === tur && metin === sonSoz) dinleyici.surdur();
}

function bildir(metin, uyari = false) { d.not = metin; d.uyari = uyari; ciz(); }

// ---- Oyun akışı ----

function kaydet() {
  try { localStorage.setItem(KAYIT, JSON.stringify({ taraf: d.taraf, hamleler: d.oyun.history() })); } catch { /* özel gezinti */ }
}
function kayitli() {
  try {
    const k = JSON.parse(localStorage.getItem(KAYIT));
    if (!k?.hamleler?.length) return null;
    const oyun = new Chess();
    k.hamleler.forEach((h) => oyun.move(h));
    return oyun.isGameOver() ? null : { oyun, taraf: k.taraf === 'b' ? 'b' : 'w' };
  } catch { return null; }
}

function basla(taraf, oyun = new Chess()) {
  Object.assign(d, { taraf, oyun, tavsiye: null, tahmin: null });
  ekraniAcikTut();
  sirayaGec(oyun.history().length ? '' : `${taraf === 'w' ? 'Beyaz' : 'Siyah'} taşlar sende. `);
}

/** Konuma göre sıradaki aşamaya geçer. `on`: komuttan önce söylenecek cümle. */
function sirayaGec(on = '', onYazi = on) {
  tur++;
  // Kamera hamleyi gördüyse o görüntü yeni esastır; elle girildiyse ilk durgun görüntü olacak.
  Object.assign(goz, { esas: goz.sonraki, sonraki: null, beri: 0, uyarildi: false });
  Object.assign(d, { secili: null, terfi: null, not: '', uyari: false, tavsiye: null });
  kaydet();
  if (d.oyun.isGameOver()) return bitir(on);
  if (d.oyun.turn() === d.taraf) return tavsiyeAl(on, onYazi);
  d.asama = 'rakip';
  ciz(d.tahmin && kareSecilir(d.tahmin.slice(0, 2)) ? d.tahmin.slice(0, 2) : null);
  soyle(`${on}Rakibin hamlesini bekliyorum.`);
}

async function tavsiyeAl(on, onYazi) {
  const benim = tur;
  d.asama = 'dusunuyor';
  d.not = onYazi;
  ciz();
  sus();
  // Motoru beklerken geri okuma başlasın ki kullanıcı yanlış anlaşılmayı hemen duysun.
  const okuma = on ? soyle(on) : Promise.resolve();
  try {
    motor ??= new Motor();
    const s = await motor.enIyi(d.oyun.history({ verbose: true }).map((h) => h.lan));
    if (benim !== tur) return;
    const sonra = new Chess(d.oyun.fen());
    const hamle = sonra.move({ from: s.hamle.slice(0, 2), to: s.hamle.slice(2, 4), promotion: s.hamle[4] });
    d.tavsiye = { hamle, tahmin: s.tahmin, neden: neden(hamle, d.oyun, sonra, s.mat), durum: durum(s.puan, s.mat) };
    d.asama = 'komut';
    ciz('ana');
    await okuma;
    if (benim === tur && d.asama === 'komut') soyle(komut(hamle, d.taraf, true));
  } catch (e) {
    console.error(e);
    if (benim !== tur) return;
    motor?.kapat();
    motor = null;
    d.asama = 'hata';
    ciz('ana');
    soyle('Motor açılamadı. Tekrar denemek için ana düğmeye bas.');
  }
}

function oynadim() {
  if (d.asama !== 'komut') return;
  d.tahmin = d.tavsiye.tahmin;
  d.oyun.move(d.tavsiye.hamle.san);
  sirayaGec();
}

function hamleGir(hamle) {
  const rakibin = d.oyun.turn() !== d.taraf;
  const h = d.oyun.move(hamle.san);
  d.tahmin = null;
  if (rakibin) sirayaGec(`${rakipOzeti(h, true)} `, rakipOzeti(h));
  else sirayaGec('Tamam. ');
}

function geriAl() {
  goz.sonraki = null;
  if (d.asama === 'farkli') return tavsiyeyeDon();
  if (!d.oyun.undo()) return;
  d.tahmin = null;
  sirayaGec('Son hamleyi geri aldım. ');
}

function farkli() {
  if (d.asama !== 'komut') return;
  Object.assign(d, { asama: 'farkli', secili: null, not: '', uyari: false });
  ciz();
  soyle('Hangi hamleyi yaptın?');
}
function tavsiyeyeDon() {
  Object.assign(d, { asama: 'komut', secili: null, terfi: null, not: '', uyari: false });
  ciz('ana');
  soyle(komut(d.tavsiye.hamle, d.taraf, true));
}

function bitir(on = '') {
  d.asama = 'bitti';
  const mat = d.oyun.isCheckmate();
  d.sonuc = mat ? (d.oyun.turn() === d.taraf ? 'Şah mat. Bu oyunu rakip kazandı.' : 'Şah mat. Kazandın!')
    : d.oyun.isStalemate() ? 'Pat. Oyun berabere.' : 'Oyun berabere.';
  ciz('ana');
  soyle(on + d.sonuc);
}

// ---- Kamera ----

function kameraEsitle() { Object.assign(goz, { esas: null, sonraki: null, beri: 0, uyarildi: false }); }

async function kameraAc() {
  sus();
  try { await kamera.ayarla(d.taraf); } catch (e) {
    kamera.kapat(e.name === 'NotAllowedError' ? 'Kamera izni verilmedi.' : 'Kamera açılamadı.');
  }
}

/** Tahta hareketsizken saniyede birkaç kez çağrılır. */
function kameraSabit(ornek) {
  if (!goz.esas) { goz.esas = ornek; return; }
  if (!['komut', 'rakip', 'farkli'].includes(d.asama) || d.terfi) return;
  const { durum: sonuc, hamleler } = esle(fark(goz.esas, ornek), d.oyun, kamera.goz);
  if (sonuc === 'yok') { goz.beri = 0; return; }
  if (sonuc === 'anlasilmadi') {
    // Taş havada tutuluyor ya da el tahtanın üstünde olabilir; hemen uyarma.
    goz.beri ||= Date.now();
    if (goz.uyarildi || Date.now() - goz.beri < 6000) return;
    goz.uyarildi = true;
    bildir('Tahtadaki değişikliği anlayamadım. Hamleyi söyle ya da tahtayı düzeltip Eşitle’ye bas.', true);
    soyle('Tahtadaki değişikliği anlayamadım. Hamleyi söyler misin?');
    return;
  }
  goz.sonraki = ornek;
  const tavsiye = d.asama === 'komut' && hamleler.some((h) => h.san === d.tavsiye.hamle.san);
  if (tavsiye) return oynadim();
  if (sonuc === 'bulundu') return hamleGir(hamleler[0]);
  if (d.asama === 'komut') d.asama = 'farkli';
  d.terfi = hamleler;
  bildir('Kamera emin olamadı. Hangisi oynandı?');
  ciz('sec-0');
  soyle(`Emin olamadım. ${hamleler.map((h) => `${h.from[0].toUpperCase()} ${h.from[1]}, ${h.to[0].toUpperCase()} ${h.to[1]}`).join(' mi, yoksa ')} mi?`);
}

// ---- Girdi ----

/** @param secenekler tanımanın olası metinleri, en olasıdan başlayarak */
function anla(secenekler) {
  const girdi = d.asama === 'rakip' || d.asama === 'farkli';
  const k = secenekler.map(komutBul).find(Boolean);
  if (k === 'geri' && (girdi || d.asama === 'komut')) return geriAl();
  if (k === 'tekrar') return soyle(sonSoz);
  if (d.asama === 'komut') {
    if (k === 'tamam') return oynadim();
    if (k === 'neden') return soyle(d.tavsiye.neden);
    if (k === 'farkli') return farkli();
    // Oynadığı hamleyi söyleyerek de onaylayabilir.
    const ayni = secenekler.some((s) => { const h = hamleBul(s, d.oyun); return h.length === 1 && h[0].san === d.tavsiye.hamle.san; });
    if (ayni) return oynadim();
    return bildir(`Duyduğum: "${secenekler[0]}". Oynadıysan "tamam" de.`);
  }
  if (!girdi) return;
  const bulunan = secenekler.map((s) => hamleBul(s, d.oyun));
  const tek = bulunan.find((h) => h.length === 1);
  if (tek) return hamleGir(tek[0]);
  const cok = bulunan.find((h) => h.length > 1);
  if (cok) {
    const nereden = [...new Set(cok.map((h) => h.from))];
    bildir(nereden.length > 1 ? `Birden fazla ihtimal var. Hangi kareden: ${nereden.join(', ').toUpperCase()}?` : 'Birden fazla ihtimal var. İki kareyi de söyle.', true);
    return soyle('Birden fazla ihtimal var. Çıktığı kareyi ve gittiği kareyi söyle.');
  }
  bildir(`"${secenekler[0]}" yapılabilecek bir hamle değil.`, true);
  soyle('Anlayamadım. Çıktığı kareyi ve gittiği kareyi söyle.');
}

const kareSecilir = (kare) => d.oyun.moves({ square: kare, verbose: true }).length > 0;

function kareyeBas(kare) {
  const hamleler = d.secili ? d.oyun.moves({ square: d.secili, verbose: true }).filter((h) => h.to === kare) : [];
  if (hamleler.length > 1) { d.terfi = hamleler; return ciz('sec-0'); }
  if (hamleler.length) return hamleGir(hamleler[0]);
  if (kare === d.secili) { d.secili = null; return ciz(kare); }
  d.secili = kare;
  const hedefler = d.oyun.moves({ square: kare, verbose: true }).map((h) => h.to);
  const beklenen = d.tahmin?.startsWith(kare) ? d.tahmin.slice(2, 4) : null;
  ciz(hedefler.includes(beklenen) ? beklenen : hedefler[0]);
}

function mikrofon() {
  if (dinleyici.acik) dinleyici.kapat();
  else { sus(); dinleyici.surdur(); dinleyici.ac(); }
  ciz('mik');
}

// ---- Çizim ----

function el(ad, ozellik = {}, ...cocuklar) {
  const e = document.createElement(ad);
  for (const [k, v] of Object.entries(ozellik)) {
    if (k === 'onclick' || k === 'onsubmit') e[k] = v;
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...cocuklar.filter((c) => c != null && c !== false));
  return e;
}
const dugme = (anahtar, yazi, onclick, ek = {}) => el('button', { type: 'button', class: `dugme${ek.ana ? ' ana' : ''}`, 'data-k': anahtar, 'aria-pressed': ek.basili, disabled: ek.kapali, onclick }, yazi);

function tahta() {
  const girdi = (d.asama === 'rakip' || d.asama === 'farkli') && !d.terfi;
  const hedefler = girdi && d.secili ? new Set(d.oyun.moves({ square: d.secili, verbose: true }).map((h) => h.to)) : new Set();
  const son = d.oyun.history({ verbose: true }).at(-1);
  const goster = d.asama === 'komut' ? d.tavsiye.hamle : d.asama === 'dusunuyor' ? son : null;
  const kutu = el('div', { class: 'tahta', role: 'group', 'aria-label': 'Satranç tahtası' });
  for (let i = 0; i < 64; i++) {
    const s = d.taraf === 'w' ? i : 63 - i;
    const x = s % 8;
    const y = 8 - Math.floor(s / 8);
    const ad = 'abcdefgh'[x] + y;
    const tas = d.oyun.get(ad);
    const sinif = ['kare', (x + y) % 2 === 0 && 'acik', (goster?.from === ad || d.secili === ad) && 'kaynak', goster?.to === ad && 'hedef', hedefler.has(ad) && 'secenek'].filter(Boolean).join(' ');
    kutu.append(el('button', {
      type: 'button', class: sinif, 'data-k': ad, disabled: !(girdi && (hedefler.has(ad) || kareSecilir(ad))),
      'aria-label': `${ad.toUpperCase()}${tas ? `, ${tas.color === 'w' ? 'beyaz' : 'siyah'} ${TAS[tas.type]}` : ', boş'}`,
      onclick: () => kareyeBas(ad),
    },
    tas && el('span', { class: `tas ${tas.color === 'w' ? 'b' : 's'}` }, `${GLIF[tas.type]}\uFE0E`),
    i % 8 === 0 && el('i', { class: 'rakam' }, String(y)),
    i >= 56 && el('i', { class: 'harf' }, ad[0].toUpperCase())));
  }
  return kutu;
}

function mesaj() {
  const m = {
    dusunuyor: ['Sıra sende', 'Düşünüyorum…', d.not],
    komut: ['Senin hamlen', d.tavsiye && komut(d.tavsiye.hamle, d.taraf), d.not || d.tavsiye?.neden],
    rakip: ['Sıra rakipte', d.secili ? `${d.secili.toUpperCase()} karesinden nereye oynadı?` : 'Rakip ne oynadı?', d.not || 'Söyle, yaz ya da tahtada taşı ve gittiği kareyi seç.'],
    farkli: ['Senin hamlen', d.secili ? `${d.secili.toUpperCase()} karesinden nereye oynadın?` : 'Hangi hamleyi yaptın?', d.not || 'Söyle, yaz ya da tahtada seç.'],
    bitti: ['Oyun bitti', d.sonuc, ''],
    hata: ['Bir sorun var', 'Satranç motoru açılamadı.', 'Bağlantını kontrol edip tekrar dene. Oyunun kayıtlı.'],
  }[d.asama];
  return el('section', { class: 'mesaj', 'aria-live': 'polite' },
    el('div', { class: 'ust' }, el('span', {}, m[0]), d.asama === 'komut' && el('span', {}, d.tavsiye.durum)),
    el('p', { class: 'komut' }, m[1]),
    m[2] ? el('p', { class: `not${d.uyari ? ' uyari' : ''}` }, m[2]) : null);
}

function dugmeler() {
  const kutu = el('div', { class: 'dugmeler' });
  if (d.terfi) {
    const terfi = d.terfi.every((h) => h.promotion && h.to === d.terfi[0].to && h.from === d.terfi[0].from);
    d.terfi.forEach((h, i) => kutu.append(dugme(`sec-${i}`, terfi ? TAS[h.promotion].replace(/^./u, (c) => c.toLocaleUpperCase('tr')) : `${h.from} → ${h.to}`.toUpperCase(), () => hamleGir(h))));
    kutu.append(dugme('hicbiri', 'Hiçbiri', () => { d.terfi = null; d.secili = null; kameraEsitle(); bildir('Hamleyi söyle ya da tahtada seç.'); }));
    return kutu;
  }
  if (d.asama === 'komut') kutu.append(dugme('ana', 'Oynadım', oynadim, { ana: true }));
  if (d.asama === 'hata') kutu.append(dugme('ana', 'Tekrar dene', () => sirayaGec(), { ana: true }));
  if (d.asama === 'rakip' || d.asama === 'farkli') {
    const giris = el('input', { type: 'text', name: 'hamle', 'data-k': 'yaz', placeholder: 'e7 e5', 'aria-label': 'Hamleyi yaz', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    const form = el('form', { onsubmit: (e) => { e.preventDefault(); if (giris.value.trim()) anla([giris.value]); } }, giris);
    // Gözlükte yazı/dikte penceresi Enter göndermez; kapanınca "change" gelir.
    giris.addEventListener('change', () => { if (giris.isConnected && giris.value.trim()) anla([giris.value]); });
    kutu.append(form);
  }
  if (dinlemeVar && d.asama !== 'bitti') kutu.append(dugme('mik', dinleyici.acik ? 'Dinliyorum' : 'Mikrofon', mikrofon, { basili: String(dinleyici.acik) }));
  if (kamera && d.asama !== 'bitti' && d.asama !== 'hata') {
    kutu.append(dugme('kamera', kamera.izliyor ? 'Kamera açık' : 'Kamera', () => (kamera.izliyor ? kamera.kapat() : kameraAc()), { basili: String(kamera.izliyor) }));
    if (kamera.izliyor) kutu.append(dugme('esitle', 'Eşitle', () => { kameraEsitle(); bildir('Tahta ekrandakiyle aynı kabul edildi.'); }));
  }
  if (d.asama !== 'dusunuyor') kutu.append(dugme('tekrar', 'Tekrarla', () => soyle(sonSoz)));
  if (d.asama === 'komut') kutu.append(dugme('farkli', 'Farklı oynadım', farkli));
  if (d.asama === 'farkli') kutu.append(dugme('geri', 'Vazgeç', tavsiyeyeDon));
  else kutu.append(dugme('geri', 'Geri al', geriAl, { kapali: !d.oyun.history().length }));
  kutu.append(dugme(d.asama === 'bitti' ? 'ana' : 'cik', d.asama === 'bitti' ? 'Yeni oyun' : 'Çık', cik, { ana: d.asama === 'bitti' }));
  return kutu;
}

function cik() {
  tur++;
  sus();
  dinleyici.kapat();
  d.asama = 'baslangic';
  if (kamera?.acik) kamera.kapat();
  ciz();
}

function baslangic() {
  const k = kayitli();
  return el('section', { class: 'baslangic' },
    el('h1', {}, 'Satranç Koçu'),
    el('p', {}, 'Rakibin ne oynadığını söyle, ben de sana hangi taşı nereye götüreceğini söyleyeyim.'),
    k && dugme('devam', 'Kaldığım oyuna devam et', () => basla(k.taraf, k.oyun), { ana: true }),
    el('div', { class: 'ikili' }, dugme('beyaz', 'Beyazım', () => basla('w')), dugme('siyah', 'Siyahım', () => basla('b'))),
    dugme('yardim', 'Tahta nasıl kurulur?', () => { d.asama = 'yardim'; ciz('ana'); soyle('Tahtayı sağ alt köşen açık renk olacak şekilde koy.'); }),
    el('p', { class: 'soluk', style: 'margin-top:12px' }, 'Antrenman ve rakibinin bildiği dostluk oyunları içindir. Turnuvada ve puanlı oyunda yardım almak hiledir.'));
}

function yardim() {
  return el('section', { class: 'baslangic' },
    el('h1', {}, 'Tahta nasıl kurulur?'),
    el('ol', {},
      el('li', {}, 'Sağ alt köşen açık renk kare olsun.'),
      el('li', {}, 'En yakın sıraya soldan sağa diz. Beyazsan: kale, at, fil, vezir, şah, fil, at, kale. Siyahsan: kale, at, fil, şah, vezir, fil, at, kale.'),
      el('li', {}, 'Önlerine sekiz piyonu koy.'),
      el('li', {}, 'Harfler beyazın solundan sağına A’dan H’ye, sayılar beyazdan siyaha 1’den 8’e gider.'),
      el('li', {}, 'At: at başı. Kale: kule. Fil: sivri uçlu. Vezir: çentikli taç. Şah: üstünde haç olan en uzun taş.')),
    dugme('ana', 'Anladım', cik, { ana: true }));
}

function ciz(odak) {
  const onceki = odak ?? document.activeElement?.dataset?.k;
  if (d.asama === 'baslangic') kok.replaceChildren(baslangic());
  else if (d.asama === 'yardim') kok.replaceChildren(yardim());
  else kok.replaceChildren(el('div', { class: 'oyun' }, mesaj(), tahta(), dugmeler()));
  const secilebilir = (k) => k && kok.querySelector(`[data-k="${k}"]:not(:disabled)`);
  const hedef = secilebilir(onceki) || secilebilir('ana') || kok.querySelector('.tahta button:not(:disabled)') || kok.querySelector('button:not(:disabled)');
  hedef?.focus({ preventScroll: true });
}

// Gözlük dokunmatiği ok tuşu ve Enter gönderir: odağı o yöndeki en yakın düğmeye taşı.
document.addEventListener('keydown', (e) => {
  const yon = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!yon) return;
  const simdi = document.activeElement;
  if (simdi?.matches('input') && simdi.value && yon[0]) return; // metin içinde imleç
  e.preventDefault();
  const merkez = (n) => { const r = n.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const [x, y] = simdi && simdi !== document.body ? merkez(simdi) : [0, 0];
  let en = null;
  let enPuan = Infinity;
  for (const n of (kamera?.ayarda ? kamera.kutu : kok).querySelectorAll('button:not(:disabled), input')) {
    if (n === simdi) continue;
    const [nx, ny] = merkez(n);
    const ileri = (nx - x) * yon[0] + (ny - y) * yon[1];
    const yan = Math.abs((nx - x) * yon[1]) + Math.abs((ny - y) * yon[0]);
    if (ileri < 4) continue;
    const p = ileri + yan * 2;
    if (p < enPuan) { enPuan = p; en = n; }
  }
  en?.focus();
  en?.scrollIntoView({ block: 'nearest' });
});

let kilit = null;
async function ekraniAcikTut() {
  try { if (!kilit || kilit.released) kilit = await navigator.wakeLock?.request('screen'); } catch { /* desteklenmiyor */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return dinleyici.duraklat();
  if (['baslangic', 'yardim'].includes(d.asama)) return;
  ekraniAcikTut();
  dinleyici.surdur();
  kamera?.surdur();
});

ciz();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
