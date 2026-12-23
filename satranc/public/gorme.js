// Kameradan hamle bulma. Taş tanımaz: son bilinen konumdan bu yana hangi karelerin
// değiştiğini ölçer ve bunu açıklayan yasal hamleyi arar. DOM'a bağlı değildir.

const N = 10; // kare başına örnek (N×N)
export const KARELER = Array.from({ length: 64 }, (_, i) => 'abcdefgh'[i % 8] + (8 - (i >> 3)));
const SIRA = new Map(KARELER.map((k, i) => [k, i]));

/** Tahta düzleminden (0..8, 0..8) görüntüye izdüşüm. Köşeler: a8, h8, h1, a1. */
export function izdusum(koseler) {
  const hedef = [[0, 0], [8, 0], [8, 8], [0, 8]];
  const m = [];
  hedef.forEach(([u, v], i) => {
    const [x, y] = koseler[i];
    m.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x], [0, 0, 0, u, v, 1, -u * y, -v * y, y]);
  });
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-9) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k];
    }
  }
  const h = m.map((s, i) => s[8] / s[i]);
  return (u, v) => {
    const w = h[6] * u + h[7] * v + 1;
    return [(h[0] * u + h[1] * v + h[2]) / w, (h[3] * u + h[4] * v + h[5]) / w];
  };
}

/** Köşeler dışbükey ve yeterince büyük bir dörtgen mi? */
export function koselerGecerli(k) {
  let isaret = 0;
  let alan = 0;
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = [k[i], k[(i + 1) % 4], k[(i + 2) % 4]];
    const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(z) < 400 || (isaret && Math.sign(z) !== isaret)) return false;
    isaret = Math.sign(z);
    alan += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(alan / 2) > 12000;
}

export class Goz {
  constructor(koseler) {
    const p = izdusum(koseler);
    this.noktalar = new Float32Array(64 * N * N * 2);
    let j = 0;
    for (let i = 0; i < 64; i++) {
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
        const [x, y] = p((i % 8) + 0.12 + (0.76 * b) / (N - 1), (i >> 3) + 0.12 + (0.76 * a) / (N - 1));
        this.noktalar[j++] = x;
        this.noktalar[j++] = y;
      }
    }
    // Ayakta duran taş, görüntüde arkasındaki kareleri de örter: o karelerdeki değişim normaldir.
    const orta = KARELER.map((_, i) => p((i % 8) + 0.5, (i >> 3) + 0.5));
    const en = KARELER.map((_, i) => {
      const [x1, y1] = p(i % 8, (i >> 3) + 0.5);
      const [x2, y2] = p((i % 8) + 1, (i >> 3) + 0.5);
      const [x3, y3] = p((i % 8) + 0.5, i >> 3);
      const [x4, y4] = p((i % 8) + 0.5, (i >> 3) + 1);
      return Math.max(Math.hypot(x2 - x1, y2 - y1), Math.hypot(x4 - x3, y4 - y3));
    });
    this.arka = orta.map(([x, y], i) => orta.flatMap(([ox, oy], k) => (k !== i && oy < y && y - oy < en[i] * 2 && Math.abs(ox - x) < en[i] * 0.95 ? [k] : [])));
  }

  /** @param g {data,width,height} RGBA görüntü */
  ornekle(g) {
    const s = new Float32Array(64 * N * N * 3);
    for (let i = 0; i < this.noktalar.length / 2; i++) {
      const x = Math.min(g.width - 2, Math.max(1, Math.round(this.noktalar[i * 2])));
      const y = Math.min(g.height - 2, Math.max(1, Math.round(this.noktalar[i * 2 + 1])));
      // 3×3 ortalama algılayıcı gürültüsünü bastırır; açık karedeki beyaz taş ancak böyle seçilir.
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const o = ((y + dy) * g.width + x + dx) * 4;
        s[i * 3] += g.data[o] / 9;
        s[i * 3 + 1] += g.data[o + 1] / 9;
        s[i * 3 + 2] += g.data[o + 2] / 9;
      }
    }
    return s;
  }
}

const ortanca = (d) => [...d].sort((a, b) => a - b)[d.length >> 1];

/** Kare başına ortalama renk farkı; genel ışık/pozlama değişimi çıkarılır. */
export function fark(once, simdi) {
  const boy = N * N * 3;
  const top = (s, i) => { let t = 0; for (let k = i * boy; k < (i + 1) * boy; k++) t += s[k]; return t + 1; };
  const kazanc = ortanca(Array.from({ length: 64 }, (_, i) => top(simdi, i) / top(once, i)));
  return Array.from({ length: 64 }, (_, i) => {
    let t = 0;
    for (let k = i * boy; k < (i + 1) * boy; k++) t += Math.abs(simdi[k] / kazanc - once[k]);
    return t / boy;
  });
}

export const HAREKET = 7; // iki ardışık görüntüde bunun üstü: el veya taş oynuyor

/**
 * Farkları açıklayan hamle.
 * @returns {{durum: 'yok'|'bulundu'|'kararsiz'|'anlasilmadi', hamleler: object[]}}
 */
export function esle(farklar, oyun, goz) {
  const gurultu = ortanca(farklar);
  const esik = Math.max(4, gurultu * 2);
  const d = farklar.map((f) => Math.max(0, f - gurultu));
  if (Math.max(...d) < esik) return { durum: 'yok', hamleler: [] };

  const puanlar = [];
  for (const h of oyun.moves({ verbose: true })) {
    if (h.promotion && h.promotion !== 'q') continue;
    const degisen = [h.from, h.to];
    if (h.flags.includes('e')) degisen.push(h.to[0] + h.from[1]);
    if (h.flags.includes('k')) degisen.push(`h${h.from[1]}`, `f${h.from[1]}`);
    if (h.flags.includes('q')) degisen.push(`a${h.from[1]}`, `d${h.from[1]}`);
    const m = degisen.map((k) => SIRA.get(k));
    if (m.some((i) => d[i] < esik * 0.45)) continue;
    const aciklanan = new Set(m.flatMap((i) => [i, ...goz.arka[i]]));
    let disarida = 0;
    let enBuyuk = 0;
    d.forEach((f, i) => { if (!aciklanan.has(i) && f > esik * 0.6) { disarida += f; enBuyuk = Math.max(enBuyuk, f); } });
    if (enBuyuk > esik * 2) continue;
    // Kare sayısı farklı hamleler (rok gibi) karşılaştırılabilsin: toplam açıklanan değişim.
    puanlar.push({ h, puan: m.reduce((t, i) => t + d[i], 0) - 1.5 * disarida });
  }
  puanlar.sort((a, b) => b.puan - a.puan);
  const [bir, iki] = puanlar;
  if (!bir || bir.puan <= 0) return { durum: 'anlasilmadi', hamleler: [] };
  if (!iki || iki.puan < bir.puan * 0.68) return { durum: 'bulundu', hamleler: [bir.h] };
  return { durum: 'kararsiz', hamleler: puanlar.filter((p) => p.puan >= bir.puan * 0.68).slice(0, 4).map((p) => p.h) };
}
