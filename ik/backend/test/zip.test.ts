import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, zipStore } from '../src/lib/zip.ts';

test('crc32 bilinen değer', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('zip: Türkçe adlı dosyalar standart araçla açılır', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zip-'));
  const a = new TextEncoder().encode('﻿Ad;Soyad\r\nŞule;Öz');
  const b = new Uint8Array([0x25, 0x50, 0x44, 0x46, 1, 2, 3]);
  writeFileSync(join(dir, 't.zip'), zipStore([{ name: 'liste.csv', data: a }, { name: 'Şule Öz 2026-12-01_2026-12-03.pdf', data: b }]));
  const out = execFileSync('python3', ['-c', `import zipfile,sys
z=zipfile.ZipFile(sys.argv[1]); z.testzip(); z.extractall(sys.argv[2]); print("|".join(z.namelist()))`, join(dir, 't.zip'), join(dir, 'x')]).toString().trim();
  assert.equal(out, 'liste.csv|Şule Öz 2026-12-01_2026-12-03.pdf');
  assert.deepEqual(new Uint8Array(readFileSync(join(dir, 'x', 'Şule Öz 2026-12-01_2026-12-03.pdf'))), b);
});
