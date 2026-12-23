// Konuşma (TTS) ve dinleme (STT). Ses, telefonun o anki çıkışından gider: gözlük bağlıysa gözlükten.
const TTS = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
const Tanima = window.SpeechRecognition || window.webkitSpeechRecognition;
export const dinlemeVar = Boolean(Tanima);

let sira = 0;
export function sus() { sira++; if (TTS) speechSynthesis.cancel(); }

export function konus(metin) {
  sus();
  if (!TTS) return Promise.resolve();
  const benim = sira;
  return new Promise((bitti) => {
    const u = new SpeechSynthesisUtterance(metin);
    u.lang = 'tr-TR';
    u.rate = 0.95;
    const tr = speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-').toLowerCase().startsWith('tr'));
    if (tr) u.voice = tr;
    // Bazı tarayıcılar "end" olayını düşürüyor; akış takılmasın.
    const sayac = setTimeout(bitti, 3000 + metin.length * 120);
    u.onend = u.onerror = () => { clearTimeout(sayac); bitti(); };
    if (benim === sira) speechSynthesis.speak(u);
  });
}

export class Dinleyici {
  #t = null; #acik = false; #duraklat = false; #sayac = 0;
  constructor({ duyuldu, hata }) { this.duyuldu = duyuldu; this.hata = hata; }
  get acik() { return this.#acik; }

  ac() { this.#acik = true; this.#baslat(); }
  kapat() { this.#acik = false; this.#durdur(); }
  /** Uygulama konuşurken kendi sesini duymasın. */
  duraklat() { this.#duraklat = true; this.#durdur(); }
  surdur() { this.#duraklat = false; this.#baslat(); }

  #durdur() { clearTimeout(this.#sayac); const t = this.#t; this.#t = null; t?.abort(); }

  #baslat() {
    if (!this.#acik || this.#duraklat || this.#t) return;
    const t = new Tanima();
    this.#t = t;
    t.lang = 'tr-TR';
    t.maxAlternatives = 5;
    t.onresult = (e) => {
      if (this.#t !== t) return;
      this.duyuldu([...e.results[e.results.length - 1]].map((a) => a.transcript));
    };
    t.onerror = (e) => {
      if (this.#t !== t || e.error === 'no-speech' || e.error === 'aborted' || e.error === 'network') return;
      this.#acik = false;
      this.hata(e.error);
    };
    t.onend = () => {
      if (this.#t !== t) return;
      this.#t = null;
      this.#sayac = setTimeout(() => this.#baslat(), 400);
    };
    try { t.start(); } catch { this.#t = null; this.#sayac = setTimeout(() => this.#baslat(), 1000); }
  }
}
