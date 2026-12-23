// Kamera akışı, köşe ayarı ekranı ve "tahta duruldu" algısı.
import { Goz, fark, izdusum, koselerGecerli, HAREKET } from './gorme.js';

const EN_BUYUK = 640;
const ARALIK_MS = 250;
const DURGUN_KARE = 3; // bu kadar ardışık hareketsiz görüntü = el çekildi

export const kameraVar = Boolean(navigator.mediaDevices?.getUserMedia);

export class Kamera {
  #akis = null; #sayac = 0; #onceki = null; #durgun = 0; #kose = null; #donus = 0; #istek = 0;
  goz = null;

  /** @param o {sabit(ornek), basladi(), kapandi(neden)} */
  constructor(o) {
    this.o = o;
    this.kutu = document.createElement('section');
    this.kutu.id = 'kamera';
    this.kutu.className = 'gizli';
    this.kutu.setAttribute('aria-label', 'Kamera ayarı');
    this.kutu.innerHTML = `
      <p class="yonerge"></p>
      <div class="sahne"><video playsinline muted autoplay></video><svg aria-hidden="true"></svg></div>
      <div class="ikili">
        <button type="button" class="dugme" data-i="don">Döndür</button>
        <button type="button" class="dugme" data-i="vazgec">Vazgeç</button>
      </div>
      <button type="button" class="dugme ana genis" data-i="basla">İzlemeye başla</button>`;
    document.body.append(this.kutu);
    this.video = this.kutu.querySelector('video');
    this.svg = this.kutu.querySelector('svg');
    this.tuval = document.createElement('canvas');
    this.kutu.onclick = (e) => {
      const i = e.target.closest('[data-i]')?.dataset.i;
      if (i === 'don') { this.#donus = (this.#donus + 1) % 4; this.#ciz(); }
      if (i === 'vazgec') this.kapat();
      if (i === 'basla') this.#izle();
    };
    this.#surukleme();
  }

  get acik() { return Boolean(this.#akis); }
  get izliyor() { return Boolean(this.goz); }
  get ayarda() { return !this.kutu.classList.contains('gizli'); }

  async ayarla(taraf) {
    const istek = ++this.#istek;
    if (!this.#akis) {
      const akis = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } } });
      if (istek !== this.#istek) { akis.getTracks().forEach((t) => t.stop()); return; }
      this.#akis = akis;
      akis.getVideoTracks()[0].onended = () => { this.kapat('Kamera kapandı.'); };
      this.video.srcObject = akis;
      await this.video.play();
      if (istek !== this.#istek) return;
      this.#donus = taraf === 'w' ? 0 : 2;
    }
    this.#dur();
    this.#boyutla();
    this.kutu.classList.remove('gizli');
    this.#ciz();
    this.kutu.querySelector('[data-i="basla"]').focus();
  }

  kapat(neden = '') {
    this.#istek++;
    this.#dur();
    this.#akis?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    this.#akis = null;
    this.video.srcObject = null;
    this.kutu.classList.add('gizli');
    this.o.kapandi(neden);
  }

  surdur() { if (this.#akis) this.video.play().catch(() => {}); }

  #dur() { clearInterval(this.#sayac); this.goz = null; this.#onceki = null; this.#durgun = 0; }

  /** Görüntü boyutu değiştiyse (telefon döndü) köşeleri sıfırlar. */
  #boyutla() {
    const { videoWidth: vw, videoHeight: vh } = this.video;
    const o = Math.min(1, EN_BUYUK / Math.max(vw, vh));
    const [w, h] = [Math.round(vw * o), Math.round(vh * o)];
    if (this.#kose && w === this.tuval.width && h === this.tuval.height) return false;
    this.tuval.width = w;
    this.tuval.height = h;
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const k = Math.min(w, h) * 0.4;
    this.#kose = [[-k, -k], [k, -k], [k, k], [-k, k]].map(([x, y]) => [w / 2 + x, h / 2 + y]);
    return true;
  }

  /** gorme.js sırası: a8, h8, h1, a1 */
  #tahtaKoseleri() { return [0, 1, 2, 3].map((i) => this.#kose[(i + this.#donus) % 4]); }

  #surukleme() {
    let tut = null;
    const yer = (e) => {
      const r = this.svg.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * this.tuval.width, ((e.clientY - r.top) / r.height) * this.tuval.height];
    };
    this.svg.onpointerdown = (e) => {
      const [x, y] = yer(e);
      const uzak = this.#kose.map(([a, b]) => Math.hypot(a - x, b - y));
      const i = uzak.indexOf(Math.min(...uzak));
      // Köşe parmağın altına zıplamaz, parmakla birlikte kayar: hedef görünür kalır.
      tut = { i, dx: this.#kose[i][0] - x, dy: this.#kose[i][1] - y };
      this.svg.setPointerCapture(e.pointerId);
    };
    this.svg.onpointermove = (e) => {
      if (!tut) return;
      const [x, y] = yer(e);
      this.#kose[tut.i] = [Math.min(this.tuval.width, Math.max(0, x + tut.dx)), Math.min(this.tuval.height, Math.max(0, y + tut.dy))];
      this.#ciz();
    };
    this.svg.onpointerup = this.svg.onpointercancel = () => { tut = null; };
  }

  #ciz() {
    const kose = this.#tahtaKoseleri();
    const gecerli = koselerGecerli(kose);
    const p = gecerli && izdusum(kose);
    const cizgi = ([x1, y1], [x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`;
    let yol = '';
    if (p) for (let i = 0; i <= 8; i++) yol += cizgi(p(i, 0), p(i, 8)) + cizgi(p(0, i), p(8, i));
    const ad = ['A8', 'H8', 'H1', 'A1'];
    const b = Math.max(this.tuval.width, this.tuval.height) / 30;
    this.svg.innerHTML = `<path d="${yol}"/>${kose.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${b}"/><text x="${x}" y="${y}" font-size="${b}">${ad[i]}</text>`).join('')}`;
    const [sus, sag, alt, sol] = this.#kose;
    const boy = (Math.hypot(sol[0] - sus[0], sol[1] - sus[1]) + Math.hypot(alt[0] - sag[0], alt[1] - sag[1])) / 2;
    const en = (Math.hypot(sag[0] - sus[0], sag[1] - sus[1]) + Math.hypot(alt[0] - sol[0], alt[1] - sol[1])) / 2;
    const egik = gecerli && Math.min(boy / en, en / boy) < 0.85;
    this.kutu.querySelector('.yonerge').textContent = !gecerli ? 'Köşeler çaprazlanmış. Dört noktayı tahtanın köşelerine sürükle.'
      : egik ? 'Açı fazla eğik, hamleler karışabilir. Telefonu tahtanın daha tepesine al.'
        : 'Telefonu sabitle. Noktaları oyun alanının köşelerine sürükle. Harfler tahtaya uymuyorsa Döndür’e bas.';
    this.kutu.querySelector('[data-i="basla"]').disabled = !gecerli;
  }

  #izle() {
    this.goz = new Goz(this.#tahtaKoseleri());
    this.kutu.classList.add('gizli');
    this.#sayac = setInterval(() => this.#bak(), ARALIK_MS);
    this.o.basladi();
  }

  #bak() {
    if (document.hidden || this.video.readyState < 2) return;
    if (this.#boyutla()) return this.kapat('Telefon döndü. Kamerayı yeniden ayarla.');
    const c = this.tuval.getContext('2d', { willReadFrequently: true });
    c.drawImage(this.video, 0, 0, this.tuval.width, this.tuval.height);
    const ornek = this.goz.ornekle(c.getImageData(0, 0, this.tuval.width, this.tuval.height));
    const hareketli = !this.#onceki || Math.max(...fark(this.#onceki, ornek)) > HAREKET;
    this.#onceki = ornek;
    this.#durgun = hareketli ? 0 : this.#durgun + 1;
    if (this.#durgun >= DURGUN_KARE) this.o.sabit(ornek);
  }
}
