import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decryptDoc, encryptDoc, safeFileName, sniffType } from '../src/lib/docs.ts';

const env = { DOCS_KEY: 'test-anahtari' } as any;

test('dosya türü ilk baytlardan anlaşılır', () => {
  assert.equal(sniffType(new TextEncoder().encode('%PDF-1.7')), 'application/pdf');
  assert.equal(sniffType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(sniffType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d])), 'image/png');
  assert.equal(sniffType(new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])), 'image/heic');
  assert.equal(sniffType(new TextEncoder().encode('<html><script>')), null);
});

test('dosya adı temizlenir, uzantı gerçek türden gelir', () => {
  assert.equal(safeFileName('../../Schengen Vizesi.exe', 'application/pdf'), '.. .. Schengen Vizesi.pdf');
  assert.equal(safeFileName('', 'image/png'), 'belge.png');
});

test('şifreleme: doğru şirket ve belgeyle açılır, başkasıyla açılmaz', async () => {
  const data = new TextEncoder().encode('%PDF vize');
  const enc = await encryptDoc(env, 'tenant-a', 'doc-1', data);
  assert.notDeepEqual(enc.body.slice(0, data.length), data);
  const plain = new Uint8Array(await decryptDoc(env, 'tenant-a', 'doc-1', enc.iv, enc.body.buffer as ArrayBuffer));
  assert.deepEqual(plain, data);
  await assert.rejects(decryptDoc(env, 'tenant-b', 'doc-1', enc.iv, enc.body.buffer as ArrayBuffer));
  await assert.rejects(decryptDoc(env, 'tenant-a', 'doc-2', enc.iv, enc.body.buffer as ArrayBuffer));
});
