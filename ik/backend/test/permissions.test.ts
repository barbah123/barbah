import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allowedActions, can, DEFAULT_PERMISSIONS, parsePermissions, validatePermissions } from '../src/lib/permissions.ts';
import { daysBetween, dueExpiryNotice, expiryText } from '../src/lib/visa.ts';

const perms = (o: Partial<typeof DEFAULT_PERMISSIONS> = {}) => ({ ...DEFAULT_PERMISSIONS, ...o });

test('varsayılan yetkiler', () => {
  assert.deepEqual(allowedActions({ role: 'admin', perms: perms() }), ['review', 'devices', 'report', 'employees', 'visa', 'settings', 'leaves']);
  assert.deepEqual(allowedActions({ role: 'hr', perms: perms() }), ['review', 'devices', 'report', 'employees', 'visa', 'settings', 'leaves']);
  assert.deepEqual(allowedActions({ role: 'manager', perms: perms() }), ['review', 'devices', 'leaves']);
  assert.deepEqual(allowedActions({ role: 'employee', perms: perms() }), []);
});

test('anahtarlar müdür ve İK yetkisini değiştirir, yöneticiyi değil', () => {
  const p = perms({ 'manager.review': false, 'manager.visa': true, 'hr.settings': false });
  assert.equal(can({ role: 'manager', perms: p }, 'review'), false);
  assert.equal(can({ role: 'manager', perms: p }, 'visa'), true);
  assert.equal(can({ role: 'manager', perms: perms({ 'hr.settings': true }) }, 'settings'), false);
  assert.equal(can({ role: 'hr', perms: p }, 'settings'), false);
  assert.equal(can({ role: 'hr', perms: p }, 'review'), true);
  assert.equal(can({ role: 'admin', perms: p }, 'settings'), true);
  assert.equal(can({ role: 'employee', perms: perms({ 'manager.visa': true }) }, 'visa'), false);
});

test('parse / validate', () => {
  assert.deepEqual(parsePermissions(null), DEFAULT_PERMISSIONS);
  assert.deepEqual(parsePermissions('bozuk'), DEFAULT_PERMISSIONS);
  assert.equal(parsePermissions('{"manager.report":true,"x":1,"manager.review":"no"}')['manager.report'], true);
  assert.equal(parsePermissions('{"manager.review":"no"}')['manager.review'], true);
  assert.equal(validatePermissions({ 'manager.visa': true })['manager.visa'], true);
  assert.throws(() => validatePermissions({ 'admin.all': true }), /Bilinmeyen/);
  assert.throws(() => validatePermissions({ 'manager.visa': 'evet' }), /true\/false/);
  assert.throws(() => validatePermissions([]), /nesne/);
});

test('vize bitiş uyarısı: önce "yaklaşıyor", sonra "doldu", her biri bir kez', () => {
  const today = '2026-12-03';
  assert.equal(dueExpiryNotice(null, today, 30, null), null);
  assert.equal(dueExpiryNotice('2027-02-01', today, 30, null), null);
  assert.equal(dueExpiryNotice('2027-01-02', today, 30, null), 'soon');
  assert.equal(dueExpiryNotice('2026-12-03', today, 30, null), 'soon'); // bugün bitiyor: hâlâ geçerli
  assert.equal(dueExpiryNotice('2026-12-10', today, 30, 'soon'), null);
  assert.equal(dueExpiryNotice('2026-12-02', today, 30, 'soon'), 'expired');
  assert.equal(dueExpiryNotice('2026-11-01', today, 30, null), 'expired'); // geç yüklenen, zaten dolmuş
  assert.equal(dueExpiryNotice('2026-11-01', today, 30, 'expired'), null);
});

test('vize metinleri', () => {
  assert.equal(daysBetween('2026-12-03', '2026-12-20'), 17);
  assert.match(expiryText('soon', 'ABD vizesi', '2026-12-20', '2026-12-03').body, /17 gün sonra/);
  assert.match(expiryText('soon', 'ABD vizesi', '2026-12-03', '2026-12-03').body, /bugün/);
  assert.match(expiryText('expired', 'ABD vizesi', '2026-12-01', '2026-12-03', 'Can Demir').body, /^Can Demir: ABD vizesi/);
});
