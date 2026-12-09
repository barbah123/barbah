import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanProfile, completion, formatIban, mask, openField, sealField, validIban, validTCKN } from '../src/lib/personal.ts';

/** Kurgusal ama sağlaması doğru bir kimlik numarası üretir. */
function makeTCKN(first9: string) {
  const d = [...first9].map(Number);
  const d10 = ((((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10) + 10) % 10;
  const d11 = (d.reduce((a, b) => a + b, 0) + d10) % 10;
  return first9 + d10 + d11;
}

test('T.C. kimlik numarası sağlaması', () => {
  const ok = makeTCKN('123456789');
  assert.equal(validTCKN(ok), true);
  assert.equal(validTCKN(ok.slice(0, 10) + ((Number(ok[10]) + 1) % 10)), false);
  assert.equal(validTCKN('0' + ok.slice(1)), false);
  assert.equal(validTCKN('1234'), false);
});

test('IBAN mod-97 ve TR uzunluğu', () => {
  assert.equal(validIban('TR33 0006 1005 1978 6457 8413 26'), true);
  assert.equal(validIban('TR330006100519786457841327'), false);
  assert.equal(validIban('TR3300061005197864578413'), false);
  assert.equal(formatIban('tr330006100519786457841326'), 'TR33 0006 1005 1978 6457 8413 26');
});

test('maskeleme son 4 haneyi gösterir', () => {
  assert.equal(mask('iban', 'TR330006100519786457841326')!.slice(-4), '1326');
  assert.ok(!mask('national_id', '12345678901')!.includes('123456'));
  assert.equal(mask('disability', '2'), '••••');
  assert.equal(mask('iban', null), null);
});

test('profil doğrulaması', () => {
  const { plain, secret } = cleanProfile({ gender: 'kadin', children_count: '2', personal_email: 'Ad@Ornek.com', iban: 'tr33 0006 1005 1978 6457 8413 26', city: '' });
  assert.deepEqual(plain, { gender: 'kadin', children_count: 2, personal_email: 'ad@ornek.com', city: null });
  assert.equal(secret.iban, 'TR330006100519786457841326');
  assert.throws(() => cleanProfile({ gender: 'x' }), /gender/);
  assert.throws(() => cleanProfile({ national_id: '11111111111' }), /kimlik/);
  assert.doesNotThrow(() => cleanProfile({ nationality: 'Almanya', national_id: 'C01X00T47' }));
  assert.throws(() => cleanProfile({ personal_phone: 'abc' }), /Telefon/);
  assert.throws(() => cleanProfile({ children_count: -1 }), /Çocuk/);
});

test('alan şifreleme kayda bağlıdır', async () => {
  const s = await sealField('anahtar', 't1', 'e1', 'iban', 'TR330006100519786457841326');
  assert.equal(await openField('anahtar', 't1', 'e1', 'iban', s), 'TR330006100519786457841326');
  await assert.rejects(openField('anahtar', 't1', 'e2', 'iban', s));
  await assert.rejects(openField('anahtar', 't2', 'e1', 'iban', s));
  await assert.rejects(openField('anahtar', 't1', 'e1', 'national_id', s));
});

test('doluluk oranı; askerlik yalnızca T.C. erkekler için sayılır', () => {
  const w = completion({ gender: 'kadin' });
  const m = completion({ gender: 'erkek' });
  assert.equal(m.total, w.total + 1);
  assert.equal(w.done, 1);
  const all = completion(Object.fromEntries(['birth_date', 'gender', 'nationality', 'national_id', 'disability', 'military_status', 'education', 'marital_status', 'children_count', 'address_line1', 'city', 'country', 'postal_code', 'personal_email', 'personal_phone', 'emergency_name', 'emergency_phone', 'emergency_relation', 'bank_name', 'account_type', 'iban', 'hire_date', 'phone', 'department'].map((k) => [k, k === 'gender' ? 'erkek' : k === 'nationality' ? 'Türkiye' : k === 'education' ? [{}] : k === 'children_count' ? 0 : 'x'])));
  assert.equal(all.percent, 100);
  assert.equal(completion({ education: [] }).missing.some((x) => x.key === 'education'), true);
});
