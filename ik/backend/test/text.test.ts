import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, matchesQuery } from '../src/lib/text.ts';

test('Türkçe harfler sadeleşir', () => {
  assert.equal(fold('AYŞE ÇELİK Işık Öğün'), 'ayse celik isik ogun');
});

test('arama: Türkçe harf, büyük/küçük ve çok kelime', () => {
  const f = ['Ayşe', 'Çelik', 'ayse@arita.com.tr', 'Ürün Yöneticisi', 'Ürün'];
  assert.ok(matchesQuery('ayse', f));
  assert.ok(matchesQuery('AYŞE', f));
  assert.ok(matchesQuery('celik urun', f));
  assert.ok(!matchesQuery('can', f));
});
