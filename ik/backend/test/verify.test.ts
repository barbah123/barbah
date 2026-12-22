import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCheck, pickWorkplace, type WorkplaceRule, type CheckContext } from '../src/lib/verify.ts';
import { ipInCidr } from '../src/lib/ip.ts';
import { normalizeMac } from '../src/lib/geo.ts';
import { dayRange, localDate, summarizeDay } from '../src/lib/time.ts';

const office: WorkplaceRule = {
  id: 'wp1',
  lat: 41.0082,
  lng: 28.9784,
  radius_m: 150,
  allowed_ips: ['85.105.1.20', '2a02:e0:1::/48'],
  wifi_bssids: ['AA-BB-CC-DD-EE-FF'],
  require_device_binding: true,
};

const base: CheckContext = {
  ip: '1.1.1.1',
  bssid: null,
  lat: null,
  lng: null,
  accuracy_m: null,
  is_mocked: false,
  device_status: 'approved',
};

test('ip eşleşmesi tek başına yeterli', () => {
  const d = evaluateCheck(office, { ...base, ip: '85.105.1.20' });
  assert.equal(d.status, 'accepted');
  assert.equal(d.signals.ip_match, true);
});

test('IPv6 prefix eşleşir', () => {
  assert.equal(evaluateCheck(office, { ...base, ip: '2a02:e0:1:5::9' }).status, 'accepted');
});

test('bssid farklı yazımlarla eşleşir', () => {
  const d = evaluateCheck(office, { ...base, bssid: 'aa:bb:cc:dd:ee:ff' });
  assert.equal(d.signals.bssid_match, true);
  assert.equal(d.status, 'accepted');
});

test('iOS gizli bssid (02:00:..) yok sayılır', () => {
  assert.equal(normalizeMac('02:00:00:00:00:00'), null);
});

test('gps yarıçap içinde kabul, dışında flagged', () => {
  assert.equal(evaluateCheck(office, { ...base, lat: 41.0085, lng: 28.9786, accuracy_m: 20 }).status, 'accepted');
  const far = evaluateCheck(office, { ...base, lat: 41.02, lng: 28.99, accuracy_m: 20 });
  assert.equal(far.status, 'flagged');
  assert.deepEqual(far.reasons, ['konum_dogrulanamadi']);
});

test('kötü gps doğruluğu kanıt sayılmaz', () => {
  assert.equal(evaluateCheck(office, { ...base, lat: 41.0082, lng: 28.9784, accuracy_m: 900 }).status, 'flagged');
});

test('onaysız cihaz ve sahte konum flagged', () => {
  const d = evaluateCheck(office, { ...base, ip: '85.105.1.20', device_status: 'pending', is_mocked: true });
  assert.equal(d.status, 'flagged');
  assert.deepEqual(d.reasons, ['cihaz_onaysiz', 'sahte_konum']);
});

test('işyeri yoksa flagged', () => {
  assert.equal(pickWorkplace([], base).decision.reasons[0], 'calisma_yeri_tanimsiz');
});

test('cidr', () => {
  assert.ok(ipInCidr('10.1.2.3', '10.0.0.0/8'));
  assert.ok(!ipInCidr('11.1.2.3', '10.0.0.0/8'));
  assert.ok(ipInCidr('::ffff:10.1.2.3', '10.0.0.0/8'));
});

test('istanbul gün aralığı ve özet', () => {
  const [s, e] = dayRange('2026-12-03', 'Europe/Istanbul');
  assert.equal(e - s, 86400);
  assert.equal(localDate(s, 'Europe/Istanbul'), '2026-12-03');
  assert.equal(localDate(s - 1, 'Europe/Istanbul'), '2026-12-02');
  const sum = summarizeDay(
    [
      { type: 'in', ts: s + 9 * 3600 },
      { type: 'out', ts: s + 12 * 3600 },
      { type: 'in', ts: s + 13 * 3600 },
      { type: 'out', ts: s + 18 * 3600 },
    ],
    e,
    e + 100
  );
  // son çıkış − ilk giriş: öğle arası düşülmez
  assert.equal(sum.worked_seconds, 9 * 3600);
  assert.equal(sum.first_in, s + 9 * 3600);
  assert.equal(sum.last_out, s + 18 * 3600);
  assert.equal(sum.missing_out, false);
  const open = summarizeDay([{ type: 'in', ts: s + 9 * 3600 }], e, e + 10);
  assert.equal(open.missing_out, true);
  assert.equal(open.worked_seconds, 0);
  // gün içinde: içeride, süre şimdiye kadar
  const live = summarizeDay([{ type: 'in', ts: s + 9 * 3600 }, { type: 'out', ts: s + 12 * 3600 }, { type: 'in', ts: s + 13 * 3600 }], e, s + 15 * 3600);
  assert.equal(live.open, true);
  assert.equal(live.worked_seconds, 6 * 3600);
  // öğleden döndü, çıkışı unuttu: çıkış eksik, süre son çıkışa kadar
  const forgot = summarizeDay([{ type: 'in', ts: s + 9 * 3600 }, { type: 'out', ts: s + 12 * 3600 }, { type: 'in', ts: s + 13 * 3600 }], e, e + 10);
  assert.equal(forgot.missing_out, true);
  assert.equal(forgot.worked_seconds, 3 * 3600);
  // ilk girişten önceki çıkış yok sayılır
  const stray = summarizeDay([{ type: 'out', ts: s + 8 * 3600 }, { type: 'in', ts: s + 9 * 3600 }, { type: 'out', ts: s + 17 * 3600 }], e, e + 10);
  assert.equal(stray.worked_seconds, 8 * 3600);
});

test('otomatik giriş: bölge sınırında, düşük doğrulukla okunan konum kabul edilir', () => {
  const wp = { id: 'w', lat: 41, lng: 29, radius_m: 150, allowed_ips: [], wifi_bssids: [], require_device_binding: false };
  // ~250 m uzakta, doğruluk 120 m
  const ctx = { ip: null, bssid: null, lat: 41.00225, lng: 29, accuracy_m: 120, is_mocked: false, device_status: 'none' as const };
  assert.equal(evaluateCheck(wp, ctx).status, 'flagged');
  assert.equal(evaluateCheck(wp, { ...ctx, geofence_enter: true }).status, 'accepted');
  // 2 km uzakta: otomatik girişte de doğrulanmaz
  assert.equal(evaluateCheck(wp, { ...ctx, lat: 41.018, geofence_enter: true }).status, 'flagged');
});

test('işyeri tanımı: konum, IP ya da Wi-Fi yoksa tanımsız sayılır', async () => {
  const { isConfigured } = await import('../src/routes/workplaces.ts');
  const base = { lat: null, lng: null, allowed_ips: [] as string[], wifi_bssids: [] as string[] };
  assert.equal(isConfigured(base), false);
  assert.equal(isConfigured({ ...base, lat: 41, lng: 29 }), true);
  assert.equal(isConfigured({ ...base, wifi_bssids: ['aa:bb:cc:dd:ee:ff'] }), true);
  assert.equal(isConfigured({ ...base, allowed_ips: ['85.105.1.20'] }), true);
});

test('otomatik kayıt: girişte konum + şirket ağı birlikte, çıkışta ikisinden de ayrılmış olmalı', async () => {
  const { autoGate } = await import('../src/lib/verify.ts');
  const wp: WorkplaceRule = { id: 'w', lat: 41, lng: 29, radius_m: 150, allowed_ips: [], wifi_bssids: ['aa:bb:cc:dd:ee:ff'], require_device_binding: false };
  const sig = (net: boolean, inArea: boolean | null) => ({
    ip_match: false, bssid_match: net, device: 'approved' as const, mocked: false,
    gps: inArea == null ? null : { distance_m: inArea ? 20 : 900, accuracy_m: 10, within: inArea },
  });
  assert.equal(autoGate('in', wp, sig(false, true)), 'wifi');
  assert.equal(autoGate('in', wp, sig(true, false)), 'location');
  assert.equal(autoGate('in', wp, sig(true, null)), 'location');
  assert.equal(autoGate('in', wp, sig(true, true)), null);
  // ağ tanımı yoksa konum yeterli
  assert.equal(autoGate('in', { ...wp, wifi_bssids: [] }, sig(false, true)), null);
  assert.equal(autoGate('out', wp, sig(true, false)), 'leave');
  assert.equal(autoGate('out', wp, sig(false, true)), 'leave');
  assert.equal(autoGate('out', wp, sig(false, false)), null);
  assert.equal(autoGate('out', wp, sig(false, null)), null);
});
