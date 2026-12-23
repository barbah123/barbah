import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../public/vendor/chess.js';
import { komut, rakipOzeti, neden, hamleBul, komutBul, kareler } from '../public/dil.js';

const konum = (...h) => { const c = new Chess(); h.forEach((x) => c.move(x)); return c; };
const san = (metin, c) => hamleBul(metin, c).map((h) => h.san);

test('konuşulan kareler', () => {
  for (const s of ['e7 e5', 'E7E5', 'e yedi e beş', "e7'den e5'e", 'Edirne 7 Edirne 5', "Edirne yediden Edirne beşe", 'E 7 den E 5 e', 'e7-e5']) {
    assert.deepEqual(kareler(s), ['e7', 'e5'], s);
  }
  assert.deepEqual(kareler('be dörtten de altıya'), ['b4', 'd6']);
  assert.deepEqual(kareler('bugün hava 5 derece'), []);
});

test('rakip hamlesi', () => {
  const c = konum('e4');
  assert.deepEqual(san('e yedi e beş', c), ['e5']);
  assert.deepEqual(san('at f6', c), ['Nf6']);
  assert.deepEqual(san("Atı f6'ya oynadı", c), ['Nf6']);
  assert.deepEqual(san('e5', c), ['e5']);
  assert.deepEqual(san('e7 e2', c), []);
  assert.deepEqual(san('merhaba nasılsın', c), []);
});

test('taş taşı aldı, belirsizlik, rok, terfi', () => {
  assert.deepEqual(san('piyon piyonu aldı', konum('e4', 'd5')), ['exd5']);
  assert.equal(hamleBul('at d2', new Chess('4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1')).length, 2);
  const r = new Chess('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1');
  assert.deepEqual(san('kısa rok', r), ['O-O']);
  assert.deepEqual(san('uzun rok yaptı', r), ['O-O-O']);
  assert.equal(san('rok', r).length, 2);
  const t = new Chess('8/4P3/8/8/8/k7/8/4K3 w - - 0 1');
  assert.deepEqual(san('e7 e8', t), ['e8=Q']);
  assert.deepEqual(san('e7 e8 at', t), ['e8=N']);
});

test('komutlar tarafa göre', () => {
  const b = new Chess().move('Nf3');
  assert.equal(komut(b, 'w'), "Atı G1'den F3'e oynat. İki kare ileri, bir kare sola.");
  assert.equal(komut(b, 'w', true), 'Atı G birden F üçe oynat. İki kare ileri, bir kare sola.');
  assert.match(komut(konum('e4').move('Nf6'), 'b'), /İki kare ileri, bir kare sağa/);
  const e = konum('e4', 'a6', 'e5', 'd5').move('exd6');
  assert.match(komut(e, 'w'), /Yanından geçtiğin/);
  const o = new Chess('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1').move('O-O-O');
  assert.match(komut(o, 'b'), /iki kare sağa\. Sonra A8'deki kaleyi D8'e koy/);
  assert.equal(rakipOzeti(konum('e4', 'd5').move('exd5')), "Rakip piyonu E4'ten D5'e oynadı, senin piyonunu aldı.");
});

test('gerekçe', () => {
  const g = (once, s) => { const sonra = new Chess(once.fen()); return neden(sonra.move(s), once, sonra); };
  assert.match(g(new Chess(), 'e4'), /merkez/);
  assert.match(g(new Chess(), 'Nf3'), /oyuna sokuyorsun/);
  assert.match(g(konum('e4', 'e5', 'Nf3', 'a6'), 'Nxe5'), /bedavaya/);
  assert.match(g(konum('f3', 'e5', 'g4'), 'Qh4#'), /şah mat/);
});

test('sesli komutlar', () => {
  assert.equal(komutBul('Tamam oynadım'), 'tamam');
  assert.equal(komutBul('daha oynamadım'), null);
  assert.equal(komutBul('geri al'), 'geri');
  assert.equal(komutBul('e7 e5'), null);
});
