// Test için yapay kamera görüntüsü: perspektifli tahta, ayakta duran taşlar, gürültü ve ışık değişimi.
import { izdusum, KARELER } from '../public/gorme.js';

export function rastgele(tohum) {
  return () => { tohum = (tohum * 1664525 + 1013904223) >>> 0; return tohum / 2 ** 32; };
}
const BOY = { p: 0.85, r: 0.95, n: 1.1, b: 1.25, q: 1.5, k: 1.7 };

export function kamera(aci, taraf = 'w', W = 480, H = 480) {
  const t = (aci * Math.PI) / 180;
  const uzak = 15;
  const f = 700;
  // Oyuncu tarafından bakan kamera; dünya: x sağ, y tahtanın uzağı, z yukarı (merkez 0,0,0)
  const yansit = (x, y, z) => {
    const derin = uzak - z * Math.sin(t) + y * Math.cos(t);
    return [W / 2 + (f * x) / derin, H / 2 - (f * (y * Math.sin(t) + z * Math.cos(t))) / derin];
  };
  const nokta = (u, v, z = 0) => (taraf === 'w' ? yansit(u - 4, 4 - v, z) : yansit(4 - u, v - 4, z));
  return { W, H, nokta, koseler: [[0, 0], [8, 0], [8, 8], [0, 8]].map(([u, v]) => nokta(u, v)) };
}

export function ciz(kam, oyun, r, { isik = 1, kayma = new Map() } = {}) {
  const { W, H, nokta, koseler } = kam;
  const data = new Uint8ClampedArray(W * H * 4).fill(90);
  const p = izdusum(koseler);
  for (let v = 0; v < 8; v += 0.012) for (let u = 0; u < 8; u += 0.012) {
    const [x, y] = p(u, v);
    const o = (Math.round(y) * W + Math.round(x)) * 4;
    const acik = (Math.floor(u) + Math.floor(v)) % 2 === 0;
    [data[o], data[o + 1], data[o + 2]] = acik ? [222, 190, 150] : [128, 84, 54];
  }
  const taslar = KARELER.map((k, i) => ({ k, i, t: oyun.get(k) })).filter((x) => x.t).map((x) => {
    const [dx, dy] = kayma.get(x.k) ?? [0, 0];
    const u = (x.i % 8) + 0.5 + dx;
    const v = (x.i >> 3) + 0.5 + dy;
    return { ...x, alt: nokta(u, v), ust: nokta(u, v, BOY[x.t.type]), en: Math.abs(nokta(u + 0.3, v)[0] - nokta(u, v)[0]) };
  }).sort((a, b) => a.alt[1] - b.alt[1]);
  for (const { t, alt, ust, en } of taslar) {
    const renk = t.color === 'w' ? [235, 218, 185] : [48, 32, 26];
    for (let y = Math.floor(ust[1] - en); y <= alt[1] + en; y++) for (let x = Math.floor(alt[0] - en); x <= alt[0] + en; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const s = Math.min(1, Math.max(0, (alt[1] - y) / Math.max(1, alt[1] - ust[1])));
      const mx = alt[0] + (ust[0] - alt[0]) * s;
      const my = alt[1] + (ust[1] - alt[1]) * s;
      const yari = en * (1 - 0.4 * s);
      if ((x - mx) ** 2 + (y - my) ** 2 > yari ** 2) continue;
      const golge = 1 - (0.25 * Math.abs(x - mx)) / yari;
      const o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) data[o + c] = renk[c] * golge;
    }
  }
  for (let i = 0; i < data.length; i++) if (i % 4 !== 3) data[i] = data[i] * isik + (r() - 0.5) * 14;
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { data, width: W, height: H };
}
