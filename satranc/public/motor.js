// Stockfish'i ayrı iş parçacığında çalıştıran ince UCI sarmalayıcı.
const DUSUNME_MS = 1200;
const SINIR_MS = 20000;

export class Motor {
  #isci; #dinleyici = null; #kuyruk; #hata = null; #reddet = null;

  constructor() {
    this.#isci = new Worker('vendor/stockfish-19-lite-single.js');
    this.#isci.onmessage = (e) => { for (const s of String(e.data).split('\n')) this.#dinleyici?.(s); };
    this.#isci.onerror = (e) => {
      this.#hata = new Error(e.message || 'Motor yüklenemedi');
      this.#reddet?.(this.#hata);
    };
    this.#kuyruk = this.#bekle(['uci'], (s) => s === 'uciok').then(() => this.#bekle(['isready'], (s) => s === 'readyok'));
    this.#kuyruk.catch(() => {});
  }

  #bekle(komutlar, bitti, sinir = 60000) {
    return new Promise((coz, reddet) => {
      if (this.#hata) return reddet(this.#hata);
      const sayac = setTimeout(() => son(reddet, new Error('Motor yanıt vermedi')), sinir);
      const son = (f, v) => { clearTimeout(sayac); this.#dinleyici = null; this.#reddet = null; f(v); };
      this.#reddet = (h) => son(reddet, h);
      this.#dinleyici = (s) => { if (bitti(s)) son(coz, s); };
      komutlar.forEach((k) => this.#isci.postMessage(k));
    });
  }

  /** @param hamleler başlangıçtan beri UCI hamleleri (tekrar kuralı için tüm geçmiş) */
  enIyi(hamleler) {
    const is = this.#kuyruk.then(async () => {
      let puan = 0;
      let mat = null;
      const konum = `position startpos${hamleler.length ? ` moves ${hamleler.join(' ')}` : ''}`;
      const sonuc = await this.#bekle([konum, `go movetime ${DUSUNME_MS}`], (s) => {
        const m = s.match(/^info .*score (cp|mate) (-?\d+)/);
        if (m) { if (m[1] === 'cp') { puan = +m[2]; mat = null; } else mat = +m[2]; }
        return s.startsWith('bestmove');
      }, SINIR_MS);
      const [, hamle, , tahmin] = sonuc.split(' ');
      return { hamle, tahmin: tahmin ?? null, puan, mat };
    });
    this.#kuyruk = is.catch(() => {});
    return is;
  }

  kapat() { this.#isci.terminate(); }
}
