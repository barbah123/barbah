// Türkçe dil katmanı: hamleyi tarif eder, konuşulan/yazılan hamleyi anlar. DOM'a bağlı değildir.

export const TAS = { p: 'piyon', n: 'at', b: 'fil', r: 'kale', q: 'vezir', k: 'şah' };
const TASI = { p: 'piyonu', n: 'atı', b: 'fili', r: 'kaleyi', q: 'veziri', k: 'şahı' };
const TASINI = { p: 'piyonunu', n: 'atını', b: 'filini', r: 'kalesini', q: 'vezirini' };
const DEGER = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

const SAYI = [null, 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz'];
const DEN = [null, ['den', 'birden'], ['den', 'ikiden'], ['ten', 'üçten'], ['ten', 'dörtten'], ['ten', 'beşten'], ['dan', 'altıdan'], ['den', 'yediden'], ['den', 'sekizden']];
const E = [null, ['e', 'bire'], ['ye', 'ikiye'], ['e', 'üçe'], ['e', 'dörde'], ['e', 'beşe'], ['ya', 'altıya'], ['ye', 'yediye'], ['e', 'sekize']];
const DEKI = [null, ['deki', 'birdeki'], null, null, null, null, null, null, ['deki', 'sekizdeki']];

const buyuk = (s) => s[0].toLocaleUpperCase('tr') + s.slice(1);

// Her cümle iki biçimde üretilir: ekranda "G1'den", seste "G birden".
function kare(kareAdi, ek, sesli) {
  const harf = kareAdi[0].toUpperCase();
  const [yazi, ses] = ek[kareAdi[1]];
  return sesli ? `${harf} ${ses}` : `${harf}${kareAdi[1]}'${yazi}`;
}

/** Hareketi oyuncunun oturduğu taraftan anlatır: "iki kare ileri, bir kare sola". */
export function yon(hamle, taraf) {
  const isaret = taraf === 'w' ? 1 : -1;
  const x = (hamle.to.charCodeAt(0) - hamle.from.charCodeAt(0)) * isaret;
  const y = (hamle.to[1] - hamle.from[1]) * isaret;
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const yatay = x > 0 ? 'sağa' : 'sola';
  const dikey = y > 0 ? 'ileri' : 'geri';
  if (!ax) return `${SAYI[ay]} kare ${dikey}`;
  if (!ay) return `${SAYI[ax]} kare ${yatay}`;
  if (ax === ay) return `${dikey} ${yatay} çapraz, ${SAYI[ax]} kare`;
  return `${SAYI[ay]} kare ${dikey}, ${SAYI[ax]} kare ${yatay}`;
}

const rokMu = (h) => h.piece === 'k' && Math.abs(h.from.charCodeAt(0) - h.to.charCodeAt(0)) === 2;
const gecerkenMi = (h) => h.flags.includes('e');

/** Kullanıcıya verilecek komut. */
export function komut(hamle, taraf, sesli = false) {
  const den = kare(hamle.from, DEN, sesli);
  const e = kare(hamle.to, E, sesli);
  if (rokMu(hamle)) {
    const sira = hamle.from[1];
    const kisa = hamle.to[0] === 'g';
    const kaleden = kare((kisa ? 'h' : 'a') + sira, DEKI, sesli);
    const kaleye = kare((kisa ? 'f' : 'd') + sira, E, sesli);
    return `Rok yap. Şahı ${den} ${e} götür, ${yon(hamle, taraf)}. Sonra ${kaleden} kaleyi ${kaleye} koy.`;
  }
  let s = `${buyuk(TASI[hamle.piece])} ${den} ${e} oynat. ${buyuk(yon(hamle, taraf))}.`;
  if (gecerkenMi(hamle)) {
    // Alınan piyon varış karesinde değil, onun bir gerisindedir.
    s += ' Yanından geçtiğin rakip piyonu tahtadan kaldır.';
  } else if (hamle.captured) {
    s += ` Rakibin ${TASINI[hamle.captured]} al.`;
  }
  if (hamle.promotion) s += ` Piyonun yerine ${TAS[hamle.promotion]} koy.`;
  if (hamle.san.endsWith('#')) s += ' Şah mat!';
  else if (hamle.san.endsWith('+')) s += ' Rakibe "şah" de.';
  return s;
}

/** Rakip hamlesinin geri okunması: yanlış anlaşıldıysa kullanıcı fark etsin. */
export function rakipOzeti(hamle, sesli = false) {
  if (rokMu(hamle)) return `Rakip ${hamle.to[0] === 'g' ? 'kısa' : 'uzun'} rok yaptı.`;
  let s = `Rakip ${TASI[hamle.piece]} ${kare(hamle.from, DEN, sesli)} ${kare(hamle.to, E, sesli)} oynadı`;
  if (hamle.captured) s += `, senin ${TASINI[hamle.captured]} aldı`;
  if (hamle.promotion) s += `, ${TAS[hamle.promotion]} çıktı`;
  s += '.';
  if (hamle.san.endsWith('+')) s += ' Şah çekti.';
  return s;
}

/**
 * Hamlenin tek cümlelik gerekçesi. Yalnızca konumdan doğrulanabilen şeyleri söyler.
 * @param once  hamleden önceki konum (Chess)
 * @param sonra hamleden sonraki konum (Chess)
 */
export function neden(hamle, once, sonra, mat = null) {
  const ben = hamle.color;
  const rakip = ben === 'w' ? 'b' : 'w';
  if (hamle.san.endsWith('#')) return 'Bu hamle oyunu bitiriyor: şah mat.';
  if (mat > 0) return `Doğru oynarsan en geç ${mat} hamlede mat ediyorsun.`;
  if (rokMu(hamle)) return 'Şahını güvenli köşeye alıyor, kaleni oyuna sokuyor.';
  if (hamle.promotion) return `Piyonun ${TAS[hamle.promotion]} oluyor, büyük güç kazanıyorsun.`;
  if (once.isCheck()) return 'Şahın tehdit altındaydı, onu kurtarıyor.';
  const vurulur = sonra.isAttacked(hamle.to, rakip);
  if (hamle.captured) {
    if (!vurulur) return `Rakibin ${TASINI[hamle.captured]} bedavaya alıyorsun.`;
    if (DEGER[hamle.captured] > DEGER[hamle.piece]) return 'Daha değerli bir taşı alıyorsun.';
    return 'Taş değişimi senin işine yarıyor.';
  }
  if (once.isAttacked(hamle.from, rakip) && !once.isAttacked(hamle.from, ben) && !vurulur) {
    return `Rakip ${TASINI[hamle.piece] ?? TASI[hamle.piece]} alabilirdi, onu kurtarıyorsun.`;
  }
  const hedef = sonra.board().flat()
    .filter((t) => t && t.color === rakip && t.type !== 'k' && sonra.attackers(t.square, ben).includes(hamle.to))
    .filter((t) => DEGER[t.type] > DEGER[hamle.piece] || !sonra.isAttacked(t.square, rakip))
    .sort((a, b) => DEGER[b.type] - DEGER[a.type])[0];
  if (hedef && !vurulur) return `Rakibin ${TASINI[hedef.type]} tehdit ediyorsun.`;
  if (hamle.san.endsWith('+')) return 'Şah çekerek rakibi cevap vermeye zorluyorsun.';
  if ((hamle.piece === 'n' || hamle.piece === 'b') && hamle.from[1] === (ben === 'w' ? '1' : '8')) {
    return `${buyuk(TASI[hamle.piece])} oyuna sokuyorsun.`;
  }
  if (hamle.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(hamle.to)) return 'Tahtanın merkezini ele geçiriyorsun.';
  return 'Taşlarını daha iyi bir düzene sokuyor.';
}

// ---- Konuşmayı anlama ----

// Harfler tek başına kolay karışır (b/d/e); şehir kodlaması da kabul edilir: "Edirne beş".
const HARFLER = {
  a: 'a|adana|ankara', b: 'b|be|bolu|bursa', c: 'c|ce|ceyhan', d: 'd|de|denizli',
  e: 'e|edirne', f: 'f|fe|ef|fatsa', g: 'g|ge|giresun', h: 'h|he|ha|hatay',
};
const RAKAMLAR = { 1: '1|bir', 2: '2|iki', 3: '3|üç', 4: '4|dör[td]', 5: '5|beş', 6: '6|altı', 7: '7|yedi', 8: '8|sekiz' };
const secenek = (o) => Object.values(o).join('|');
const KARE = new RegExp(`(?<!\\p{L})(${secenek(HARFLER)})[\\s.-]*(${secenek(RAKAMLAR)})(?!\\d)`, 'gu');
const bul = (o, s) => Object.keys(o).find((k) => new RegExp(`^(?:${o[k]})$`, 'u').test(s));

const TAS_SOZ = [
  ['p', /^piyon/u], ['n', /^at(ı|ını|la|ın|ımı)?$/u], ['b', /^fil(i|ini|le|in|imi)?$/u],
  ['r', /^kale/u], ['q', /^vezir/u], ['k', /^şah/u],
];

const sade = (metin) => metin.toLocaleLowerCase('tr').normalize('NFC').replace(/i̇/g, 'i');
const sozcukler = (metin) => sade(metin).split(/[^\p{L}\d]+/u).filter(Boolean);

export function kareler(metin) {
  const s = sade(metin).replace(/['’`]\p{L}+/gu, ' ');
  return [...s.matchAll(KARE)].map((m) => bul(HARFLER, m[1]) + bul(RAKAMLAR, m[2]));
}

/** "e7 e5", "at f6", "kısa rok", "fil atı aldı" → uyan yasal hamleler (0, 1 veya daha çok). */
export function hamleBul(metin, oyun) {
  const yasal = oyun.moves({ verbose: true });
  const soz = sozcukler(metin);
  const taslar = soz.map((w) => TAS_SOZ.find(([, r]) => r.test(w))?.[0]).filter(Boolean);
  const ks = kareler(metin);

  if (soz.some((w) => /^rok/u.test(w))) {
    let r = yasal.filter(rokMu);
    if (soz.includes('uzun')) r = r.filter((h) => h.to[0] === 'c');
    else if (soz.includes('kısa')) r = r.filter((h) => h.to[0] === 'g');
    return r;
  }

  let aday = [];
  if (ks.length >= 2) {
    aday = yasal.filter((h) => h.from === ks[0] && h.to === ks[1]);
  } else if (ks.length === 1) {
    aday = yasal.filter((h) => h.to === ks[0] && (!taslar.length || h.piece === taslar[0]));
    if (!taslar.length && aday.length > 1) {
      // Satranç yazımında yalnız kare adı piyon sürüşüdür.
      const piyon = aday.filter((h) => h.piece === 'p' && !h.captured);
      if (piyon.length) aday = piyon;
    }
  } else if (taslar.length >= 2) {
    aday = yasal.filter((h) => h.piece === taslar[0] && h.captured === taslar[1]);
  }

  if (aday.length > 1 && aday.every((h) => h.promotion && h.from === aday[0].from && h.to === aday[0].to)) {
    const istenen = taslar.filter((t) => 'nbrq'.includes(t)).at(-1) ?? 'q';
    aday = aday.filter((h) => h.promotion === istenen);
  }
  return aday;
}

const KOMUTLAR = [
  ['geri', /^(geri|yanlış|iptal)$/u],
  ['tekrar', /^(tekrar|tekrarla|efendim)$/u],
  ['neden', /^(neden|niye|niçin)$/u],
  ['farkli', /^(farklı|başka)$/u],
  ['tamam', /^(tamam|oynadım|evet|oldu|yaptım|ok|okay)$/u],
];
export function komutBul(metin) {
  const soz = sozcukler(metin);
  return KOMUTLAR.find(([, r]) => soz.some((w) => r.test(w)))?.[0] ?? null;
}

export function durum(puan, mat) {
  if (mat != null) return mat > 0 ? 'Kazanıyorsun' : 'Zor durumdasın';
  if (puan > 300) return 'Kazanıyorsun';
  if (puan > 80) return 'Öndesin';
  if (puan >= -80) return 'Oyun dengede';
  if (puan >= -300) return 'Biraz geridesin';
  return 'Zor durumdasın';
}
