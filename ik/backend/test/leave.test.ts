import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anniversary, annualDaysFor, balanceOf, countDays, entitlements, nextEntitlement } from '../src/lib/leave.ts';
import { snapshotOf, totalsOf } from '../src/lib/signoff.ts';

test('yasal yıllık izin: kıdem 1–5 → 14, 6–14 → 20, 15+ → 26', () => {
  assert.equal(annualDaysFor(0, 30), 0);
  assert.equal(annualDaysFor(1, 30), 14);
  assert.equal(annualDaysFor(5, 30), 14);
  assert.equal(annualDaysFor(6, 30), 20);
  assert.equal(annualDaysFor(14, 40), 20);
  assert.equal(annualDaysFor(15, 40), 26);
});

test('18 yaş ve altı ile 50 yaş ve üstü en az 20 gün', () => {
  assert.equal(annualDaysFor(1, 18), 20);
  assert.equal(annualDaysFor(2, 50), 20);
  assert.equal(annualDaysFor(16, 55), 26);
  assert.equal(annualDaysFor(2, null), 14);
});

test('hak edişler yıl dönümünde birikir', () => {
  assert.deepEqual(entitlements('2025-12-10', null, '2026-12-09'), []);
  const e = entitlements('2019-02-01', '1975-06-01', '2026-12-03');
  assert.equal(e.length, 7);
  assert.equal(e[0].date, '2020-02-01');
  // 2025'te 6. yıl ve 50 yaşına girmemiş → 20; 2026'da 7. yıl ve 50 yaş → 20
  assert.deepEqual(e.map((x) => x.days), [14, 14, 14, 14, 14, 20, 20]);
  assert.equal(nextEntitlement('2019-02-01', null, '2026-12-03')!.date, '2027-02-01');
  assert.equal(anniversary('2020-02-29', 1), '2021-02-28');
});

test('bakiye: kazanılan + düzeltme − kullanılan; bekleyenler kullanılabilirden düşer', () => {
  const b = balanceOf({ hire_date: '2022-03-14', birth_date: null }, '2026-12-03', { used: 30, pending: 5, adjustments: 2 });
  assert.equal(b.earned, 56);
  assert.equal(b.remaining, 28);
  assert.equal(b.available, 23);
  assert.equal(b.service_years, 4);
});

const cal = { workdays: [1, 2, 3, 4, 5], country: 'TR', holidays: new Map() };

test('gün sayımı: hafta sonu ve resmi tatil yıllık izne sayılmaz, arife yarım gün', () => {
  assert.equal(countDays('2026-11-02', '2026-11-08', cal, 'workdays'), 5);      // Pzt–Paz
  assert.equal(countDays('2026-11-02', '2026-11-08', cal, 'calendar'), 7);
  assert.equal(countDays('2026-10-27', '2026-10-30', cal, 'workdays'), 2.5);    // 28 Eki arife, 29 Eki bayram
  assert.equal(countDays('2026-11-04', '2026-11-04', cal, 'workdays', true), 0.5);
  assert.equal(countDays('2026-11-07', '2026-11-08', cal, 'workdays'), 0);
});

test('puantaj: izinli gün "gelmedi" sayılmaz; izinsiz ayın izi değişmez', () => {
  const base = { kind: 'workday', first_in: null, last_out: null, worked_seconds: 0, late_minutes: 0, missing_out: false, flagged: 0 };
  const days = [{ ...base, date: '2026-11-02' }, { ...base, date: '2026-11-03', leave: { code: 'annual', name: 'Yıllık izin' } }];
  const t = totalsOf(days, '2026-11-30');
  assert.equal(t.days_absent, 1);
  assert.equal(t.days_leave, 1);
  const plain = snapshotOf('e1', '2026-11', [days[0]]);
  assert.equal('days_leave' in plain.totals, false);
  assert.equal(plain.days[0].length, 8);
  assert.equal(snapshotOf('e1', '2026-11', days).days[1].at(-1), 'annual');
});
