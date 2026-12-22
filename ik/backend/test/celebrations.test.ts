import { test } from 'node:test';
import assert from 'node:assert/strict';
import { celebrationMessage, daysUntil, genitive, joinNames } from '../src/lib/celebrations.ts';

test('Türkçe ilgi eki', () => {
  assert.equal(genitive('Bahadır'), "Bahadır'ın");
  assert.equal(genitive('Ayşe'), "Ayşe'nin");
  assert.equal(genitive('Umut'), "Umut'un");
  assert.equal(genitive('Gül'), "Gül'ün");
  assert.equal(genitive('Duru'), "Duru'nun");
  assert.equal(genitive('Selim'), "Selim'in");
  assert.equal(genitive(joinNames(['Bahadır', 'Ayşe'])), "Bahadır ve Ayşe'nin");
  assert.equal(joinNames(['A', 'B', 'C']), 'A, B ve C');
});

test('yıldönümüne kalan gün (29 Şubat dahil)', () => {
  assert.equal(daysUntil('12-22', '2026-12-22', 14), 0);
  assert.equal(daysUntil('01-02', '2026-12-22', 14), 11);
  assert.equal(daysUntil('01-10', '2026-12-22', 14), null);
  assert.equal(daysUntil('02-29', '2027-02-28', 0), 0);
  assert.equal(daysUntil('02-29', '2028-02-28', 0), null);
});

test('giriş bildirimi: başkasının doğum günü, kendi doğum günü, yıldönümü', () => {
  const p = (id: string, first_name: string) => ({ id, first_name, last_name: 'X', title: null, department_name: null, day: '12-22', in_days: 0 });
  const h = { birthdays: [p('b', 'Bahadır')], anniversaries: [] as any[] };
  assert.deepEqual(celebrationMessage(h, 'me', 'Arita'), { title: "🎂 Bugün Bahadır'ın doğum günü", body: 'Kutlamayı unutma!' });
  assert.match(celebrationMessage(h, 'b', 'Arita')!.title, /Doğum günün kutlu olsun Bahadır/);
  const a = { birthdays: [], anniversaries: [{ ...p('me', 'Can'), years: 3 }] };
  assert.match(celebrationMessage(a, 'me', 'Arita')!.title, /3\. yılın kutlu olsun Can/);
  assert.equal(celebrationMessage({ birthdays: [{ ...p('b', 'Bahadır'), in_days: 2 }], anniversaries: [] }, 'me', 'Arita'), null);
});
