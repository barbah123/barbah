import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../public/vendor/chess.js';
import { Goz, fark, esle, koselerGecerli } from '../public/gorme.js';
import { kamera, ciz, rastgele } from './sahne.js';

const kam = kamera(75);
const goz = new Goz(kam.koseler);
const r = rastgele(7);
const bak = (oyun, isik = 1) => goz.ornekle(ciz(kam, oyun, r, { isik }));
function gor(fen, hamle, isik) {
  const once = new Chess(fen);
  const sonra = new Chess(fen);
  if (hamle) sonra.move(hamle);
  return esle(fark(bak(once), bak(sonra, isik)), once, goz);
}

test('sade hamle, alma, rok, geçerken alma', () => {
  const bas = new Chess().fen();
  const durumlar = [
    [bas, 'e4'], [bas, 'Nf3'],
    ['rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'exd5'],
    ['r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', 'O-O'],
    ['r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R b KQkq - 0 1', 'O-O-O'],
    ['4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'exd6'],
  ];
  for (const [fen, san] of durumlar) {
    const e = gor(fen, san, 0.93);
    assert.equal(e.durum, 'bulundu', san);
    assert.equal(e.hamleler[0].san, san);
  }
});

test('hamle yokken ve ışık değişince hamle uydurmaz', () => {
  assert.equal(gor(new Chess().fen(), null, 0.88).durum, 'yok');
});

test('kurala uymayan değişiklik hamle sayılmaz', () => {
  const once = new Chess();
  const sonra = new Chess();
  sonra.remove('d1');
  sonra.remove('g8');
  assert.equal(esle(fark(bak(once), bak(sonra)), once, goz).durum, 'anlasilmadi');
});

test('köşe denetimi', () => {
  assert.ok(koselerGecerli(kam.koseler));
  assert.ok(!koselerGecerli([[0, 0], [300, 300], [300, 0], [0, 300]]));
});
