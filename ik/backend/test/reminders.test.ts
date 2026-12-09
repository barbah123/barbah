import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueReminders, type ReminderSettings } from '../src/lib/reminders.ts';
import { dayKind, localClock, type HolidayInfo } from '../src/lib/calendar.ts';
import { subscriptionUsable } from '../src/lib/plans.ts';
import { generateInviteCode, hashInviteCode } from '../src/lib/invite.ts';

const S: ReminderSettings = {
  timezone: 'Europe/Istanbul',
  country: 'TR',
  workdays: [1, 2, 3, 4, 5],
  morning_reminder_enabled: true,
  morning_reminder_time: '08:45',
  evening_reminder_enabled: true,
  evening_reminder_time: '18:00',
};
const none = new Map<string, HolidayInfo>();
// İstanbul yerel saati → UTC unix (UTC+3)
const at = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00+03:00`) / 1000;

test('perşembe 08:50 → sabah hatırlatması', () => {
  assert.deepEqual(dueReminders(S, at('2026-12-03', '08:50'), none), { date: '2026-12-03', kinds: ['morning'] });
});

test('08:30 henüz değil, 10:30 pencere bitti', () => {
  assert.deepEqual(dueReminders(S, at('2026-12-03', '08:30'), none).kinds, []);
  assert.deepEqual(dueReminders(S, at('2026-12-03', '10:30'), none).kinds, []);
});

test('hafta içi 18:00 → çıkış hatırlatması', () => {
  assert.deepEqual(dueReminders(S, at('2026-12-03', '18:00'), none).kinds, ['evening']);
  assert.deepEqual(dueReminders(S, at('2026-12-03', '19:20'), none).kinds, ['evening']); // kaçırılan tur telafisi
});

test('cumartesi hatırlatma yok', () => {
  assert.deepEqual(dueReminders(S, at('2026-12-05', '18:05'), none).kinds, []);
  assert.deepEqual(dueReminders(S, at('2026-12-05', '08:50'), none).kinds, []);
});

test('sabit resmi tatil (29 Ekim 2026 Perşembe) hatırlatma yok', () => {
  assert.deepEqual(dueReminders(S, at('2026-10-29', '08:50'), none).kinds, []);
});

test('arife (28 Ekim) akşam hatırlatması 13:00 olur', () => {
  assert.deepEqual(dueReminders(S, at('2026-10-28', '13:05'), none).kinds, ['evening']);
  assert.deepEqual(dueReminders(S, at('2026-10-28', '18:05'), none).kinds, []);
});

test('DB tatili (bayram) iş günü sayılmaz', () => {
  const h = new Map([['2027-03-09', { name: 'Ramazan Bayramı', half_day: false }]]);
  assert.equal(dayKind('2027-03-09', S.workdays, h).kind, 'holiday');
  assert.deepEqual(dueReminders(S, at('2027-03-09', '08:50'), h).kinds, []);
});

test('kapatılan hatırlatma gönderilmez', () => {
  assert.deepEqual(dueReminders({ ...S, evening_reminder_enabled: false }, at('2026-12-03', '18:10'), none).kinds, []);
});

test('yerel saat', () => {
  const c = localClock(at('2026-12-07', '00:30'), 'Europe/Istanbul');
  assert.equal(c.date, '2026-12-07');
  assert.equal(c.isoDow, 1);
  assert.equal(c.minutes, 30);
});

test('abonelik kullanılabilirliği', () => {
  const now = 1_800_000_000;
  assert.ok(subscriptionUsable({ plan: 'trial', status: 'trialing', seat_limit: 25, trial_ends_at: now + 10, current_period_end: null }, now));
  assert.ok(!subscriptionUsable({ plan: 'trial', status: 'trialing', seat_limit: 25, trial_ends_at: now - 10, current_period_end: null }, now));
  assert.ok(subscriptionUsable({ plan: 'starter', status: 'past_due', seat_limit: 25, trial_ends_at: null, current_period_end: now - 86400 }, now));
  assert.ok(!subscriptionUsable({ plan: 'starter', status: 'canceled', seat_limit: 25, trial_ends_at: null, current_period_end: now + 86400 }, now));
});

test('davet kodu biçimi ve normalize hash', async () => {
  const c = generateInviteCode();
  assert.match(c, /^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{2}$/);
  assert.equal(await hashInviteCode(c), await hashInviteCode(c.toLowerCase().replace(/-/g, ' ')));
});
