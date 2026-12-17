// E-posta gönderimi: Cloudflare Email Service ([[send_email]] bağlaması, adı EMAIL).
// Gönderen adresi EMAIL_FROM değişkeninden gelir; bağlama ya da adres yoksa özellik kapalıdır
// ve istemciler düğmeyi pasif gösterir.
import type { Env } from '../index.ts';
import { HttpError } from './http.ts';

type Addr = string | { email: string; name: string };
export interface EmailBinding {
  send(m: { to: Addr | Addr[]; from: Addr; subject: string; text?: string; html?: string; replyTo?: Addr }): Promise<{ messageId: string }>;
}

export const emailEnabled = (env: Env) => !!env.EMAIL && !!env.EMAIL_FROM;
export const isEmail = (s: unknown): s is string => typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** Başlık satırına girecek adlardan satır sonu vb. temizlenir. */
const headerSafe = (s: string) => s.replace(/[\r\n<>"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

export async function sendEmail(
  env: Env,
  m: { to: string; subject: string; text: string; html: string; fromName?: string },
): Promise<string> {
  if (!emailEnabled(env)) throw new HttpError(503, 'E-posta gönderimi henüz kurulmadı');
  if (!isEmail(m.to)) throw new HttpError(422, 'Geçerli bir e-posta adresi yok');
  try {
    const r = await env.EMAIL!.send({
      to: m.to.trim(),
      from: { email: env.EMAIL_FROM!, name: headerSafe(m.fromName || env.APP_NAME || 'Rita') },
      subject: headerSafe(m.subject),
      text: m.text,
      html: m.html,
    });
    return r?.messageId ?? '';
  } catch (x) {
    console.error('email send failed', (x as Error)?.message);
    throw new HttpError(502, 'E-posta gönderilemedi. Biraz sonra tekrar deneyin.');
  }
}

/** Aktivasyon / parola sıfırlama kodu e-postası */
export function inviteEmail(p: { firstName: string; company: string; code: string; reset: boolean; days: number }) {
  const subject = p.reset ? `${p.company} · Rita parola sıfırlama kodun` : `${p.company} seni Rita'ya davet etti`;
  const steps = p.reset
    ? ['Rita uygulamasını aç', '"Aktivasyon kodum var" seçeneğine dokun', 'Kodu gir ve yeni parolanı belirle']
    : ["Rita'yı App Store / Google Play'den indir", '"Aktivasyon kodum var" seçeneğine dokun', 'Kodu gir ve parolanı belirle'];
  const intro = p.reset
    ? `${p.company} hesabın için parola sıfırlama kodu oluşturuldu.`
    : `${p.company} adına Rita uygulamasına davet edildin.`;
  const text =
    `Merhaba ${p.firstName},\n\n${intro}\n\n` +
    steps.map((s, i) => `${i + 1}) ${s}`).join('\n') +
    `\n\nKodun: ${p.code}\n(${p.days} gün geçerli, tek kullanımlık)\n\n` +
    `Bu e-postayı beklemiyorsan dikkate alma.`;
  const e = escapeHtml;
  const html = `<!doctype html><html lang="tr"><body style="margin:0;background:#f3f5f8;font-family:Arial,Helvetica,sans-serif;color:#1d2733">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:12px;padding:28px">
<tr><td style="font-size:20px;font-weight:bold;color:#1f4e79">Rita</td></tr>
<tr><td style="padding-top:16px;font-size:15px;line-height:1.5">Merhaba ${e(p.firstName)},<br>${e(intro)}</td></tr>
<tr><td style="padding-top:14px;font-size:15px;line-height:1.7">${steps.map((s, i) => `${i + 1}) ${e(s)}`).join('<br>')}</td></tr>
<tr><td align="center" style="padding:22px 0 6px"><div style="display:inline-block;background:#eef4fa;border-radius:10px;padding:14px 22px;font-size:28px;font-weight:bold;letter-spacing:3px;color:#1f4e79">${e(p.code)}</div></td></tr>
<tr><td align="center" style="font-size:13px;color:#6b7785">${p.days} gün geçerli · tek kullanımlık</td></tr>
<tr><td style="padding-top:22px;font-size:12px;color:#8a95a3">Bu e-postayı beklemiyorsan dikkate alma.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}
