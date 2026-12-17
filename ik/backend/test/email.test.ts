import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml, inviteEmail, isEmail } from '../src/lib/email.ts';

test('davet e-postası: kod ve ad metinde, HTML kaçışlı', () => {
  const m = inviteEmail({ firstName: '<Ece>', company: 'Örnek & Co', code: 'K7QM-4XPR-T2', reset: false, days: 7 });
  assert.match(m.subject, /Örnek & Co seni Rita'ya davet etti/);
  assert.match(m.text, /Kodun: K7QM-4XPR-T2/);
  assert.ok(m.html.includes('&lt;Ece&gt;') && !m.html.includes('<Ece>'));
  assert.ok(m.html.includes('K7QM-4XPR-T2'));
  assert.match(inviteEmail({ firstName: 'A', company: 'B', code: 'X', reset: true, days: 7 }).subject, /parola sıfırlama/);
});

test('e-posta doğrulama ve kaçış', () => {
  assert.ok(isEmail('ece@ornek.test'));
  assert.ok(!isEmail('—') && !isEmail('a@b') && !isEmail(null));
  assert.equal(escapeHtml(`"a'&`), '&quot;a&#39;&amp;');
});
