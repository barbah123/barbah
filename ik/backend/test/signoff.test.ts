import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDue, monthName, monthRange, prevMonth, sha256hex, snapshotOf, statusOf, totalsOf, type DayLike } from '../src/lib/signoff.ts';
import { timesheetNoticeDue } from '../src/lib/timesheet-notices.ts';

const day = (date: string, o: Partial<DayLike> = {}): DayLike => ({
  date, kind: 'workday', first_in: null, last_out: null, worked_seconds: 0, late_minutes: 0, missing_out: false, flagged: 0, ...o,
});

test('ay aralığı ve adları', () => {
  assert.deepEqual(monthRange('2026-02'), ['2026-02-01', '2026-02-28']);
  assert.deepEqual(monthRange('2028-02'), ['2028-02-01', '2028-02-29']);
  assert.deepEqual(monthRange('2026-12'), ['2026-12-01', '2026-12-31']);
  assert.throws(() => monthRange('2026-13'), /YYYY-AA/);
  assert.equal(prevMonth('2027-01'), '2026-12');
  assert.equal(monthName('2026-11'), 'Kasım 2026');
});

test('onaya açılma: ayın son günü', () => {
  assert.equal(isDue('2026-11', '2026-11-29'), false);
  assert.equal(isDue('2026-11', '2026-11-30'), true);
  assert.equal(isDue('2026-11', '2026-12-03'), true);
});

test('toplamlar: gelecek günler ve onay bekleyen sayılmaz', () => {
  const t = totalsOf([
    day('2026-12-01', { first_in: 1, last_out: 2, worked_seconds: 3600 * 9, late_minutes: 12 }),
    day('2026-12-02'),                                 // gelmedi
    day('2026-12-03', { flagged: 1 }),                 // geldi ama onay bekliyor: gelmedi sayılmaz
    day('2026-12-05', { kind: 'weekend' }),
    day('2026-12-07'),                                 // gelecek
  ], '2026-12-06');
  assert.deepEqual(t, { workdays: 3, days_present: 1, days_absent: 1, worked_seconds: 32400, late_days: 1, late_minutes: 12, missing_out: 0, flagged: 1, days_leave: 0 });
});

test('parmak izi: aynı veri aynı iz, değişen veri farklı iz', async () => {
  const a = [day('2026-11-02', { first_in: 100, last_out: 200, worked_seconds: 100 }), day('2026-11-01', { kind: 'weekend' })];
  const h1 = await sha256hex(JSON.stringify(snapshotOf('e1', '2026-11', a)));
  const h2 = await sha256hex(JSON.stringify(snapshotOf('e1', '2026-11', [...a].reverse())));
  assert.equal(h1, h2);
  assert.match(h1, /^[0-9a-f]{64}$/);
  const changed = [day('2026-11-02', { first_in: 100, last_out: 260, worked_seconds: 160 }), a[1]];
  assert.notEqual(h1, await sha256hex(JSON.stringify(snapshotOf('e1', '2026-11', changed))));
  assert.notEqual(h1, await sha256hex(JSON.stringify(snapshotOf('e2', '2026-11', a))));
});

test('onay durumu', () => {
  assert.equal(statusOf(null, 'h', false), 'not_due');
  assert.equal(statusOf(null, 'h', true), 'pending');
  assert.equal(statusOf({ decision: 'approved', hash: 'h', resolved_at: null }, 'h', true), 'approved');
  assert.equal(statusOf({ decision: 'approved', hash: 'h', resolved_at: null }, 'x', true), 'changed');
  assert.equal(statusOf({ decision: 'disputed', hash: 'h', resolved_at: null }, 'h', true), 'disputed');
  assert.equal(statusOf({ decision: 'disputed', hash: 'h', resolved_at: 5 }, 'h', true), 'answered');
  assert.equal(statusOf({ decision: 'disputed', hash: 'h', resolved_at: null }, 'x', true), 'answered');
});

test('ay sonu bildirim zamanı', () => {
  assert.equal(timesheetNoticeDue('2026-11-30', 16 * 60 + 59), null);
  assert.deepEqual(timesheetNoticeDue('2026-11-30', 17 * 60), { kind: 'timesheet', month: '2026-11' });
  assert.deepEqual(timesheetNoticeDue('2026-02-28', 18 * 60), { kind: 'timesheet', month: '2026-02' });
  assert.equal(timesheetNoticeDue('2026-11-29', 20 * 60), null);
  assert.equal(timesheetNoticeDue('2026-12-03', 9 * 60), null);
  assert.deepEqual(timesheetNoticeDue('2026-12-03', 10 * 60), { kind: 'timesheet_reminder', month: '2026-11' });
  assert.deepEqual(timesheetNoticeDue('2027-01-03', 11 * 60), { kind: 'timesheet_reminder', month: '2026-12' });
});

test('devam eden gün (içeride) imza izini her dakika değiştirmez', async () => {
  const { snapshotOf: snap } = await import('../src/lib/signoff.ts');
  const day = (w: number) => ({ date: '2026-12-31', kind: 'workday', first_in: 1000, last_out: null, worked_seconds: w, late_minutes: 0, missing_out: false, flagged: 0, open: true });
  assert.deepEqual(snap('e1', '2026-12', [day(1500)]), snap('e1', '2026-12', [day(1560)]));
  const closed = { ...day(3600), open: false, last_out: 4600 };
  assert.notDeepEqual(snap('e1', '2026-12', [day(1500)]), snap('e1', '2026-12', [closed]));
});
