// Vize bitiş uyarısı: belge başına en fazla iki bildirim ("yaklaşıyor" ve "doldu").
import type { Env } from '../index.ts';
import { localClock } from './calendar.ts';
import { notifyEmployees } from './push.ts';
import { addDays } from './time.ts';

export type ExpiryNotice = 'soon' | 'expired';

/** Bu belge için şimdi hangi uyarı gitmeli? Daha önce gönderilen tekrar gitmez. */
export function dueExpiryNotice(
  validUntil: string | null,
  today: string,
  days: number,
  sent: ExpiryNotice | null
): ExpiryNotice | null {
  if (!validUntil || sent === 'expired') return null;
  if (validUntil < today) return 'expired';
  if (sent === null && validUntil <= addDays(today, days)) return 'soon';
  return null;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

export function expiryText(n: ExpiryNotice, title: string, validUntil: string, today: string, who?: string) {
  const left = daysBetween(today, validUntil);
  const subject = who ? `${who}: ${title}` : title;
  if (n === 'expired') {
    return { title: 'Vize süresi doldu', body: `${subject} geçerliliğini yitirdi (${validUntil}).` };
  }
  return {
    title: 'Vize bitiş tarihi yaklaşıyor',
    body: left === 0 ? `${subject} bugün sona eriyor.` : `${subject} ${left} gün sonra sona eriyor (${validUntil}).`,
  };
}

// Bildirimler gün içinde, mesai saatinde gider (09:00–18:00 yerel).
const SEND_FROM = 9 * 60, SEND_UNTIL = 18 * 60;

export async function sendVisaExpiryNotices(env: Env, now: number): Promise<number> {
  const { results: tenants } = await env.DB.prepare(
    `SELECT id, timezone, visa_expiry_days FROM tenants WHERE status = 'active' AND visa_expiry_enabled = 1
     AND EXISTS (SELECT 1 FROM employee_documents d WHERE d.tenant_id = tenants.id AND d.valid_until IS NOT NULL
                 AND (d.expiry_notice IS NULL OR d.expiry_notice = 'soon'))`
  ).all<{ id: string; timezone: string; visa_expiry_days: number }>();

  let sent = 0;
  for (const t of tenants) {
    const clock = localClock(now, t.timezone);
    if (clock.minutes < SEND_FROM || clock.minutes >= SEND_UNTIL) continue;
    const today = clock.date;
    const { results: docs } = await env.DB.prepare(
      `SELECT d.id, d.employee_id, d.title, d.valid_until, d.expiry_notice,
              e.first_name || ' ' || e.last_name AS employee_name
       FROM employee_documents d JOIN employees e ON e.id = d.employee_id AND e.status = 'active'
       WHERE d.tenant_id = ? AND d.valid_until IS NOT NULL AND d.valid_until <= ?
         AND (d.expiry_notice IS NULL OR d.expiry_notice = 'soon')`
    )
      .bind(t.id, addDays(today, t.visa_expiry_days))
      .all<{ id: string; employee_id: string; title: string; valid_until: string; expiry_notice: ExpiryNotice | null; employee_name: string }>();
    if (!docs.length) continue;

    const { results: hr } = await env.DB.prepare(
      `SELECT employee_id FROM users WHERE tenant_id = ? AND active = 1 AND role IN ('admin','hr')`
    ).bind(t.id).all<{ employee_id: string }>();

    for (const d of docs) {
      const notice = dueExpiryNotice(d.valid_until, today, t.visa_expiry_days, d.expiry_notice);
      if (!notice) continue;
      // Önce sahiplen: eşzamanlı iki cron turu aynı uyarıyı iki kez göndermesin.
      const claim = await env.DB.prepare(
        `UPDATE employee_documents SET expiry_notice = ? WHERE id = ? AND expiry_notice IS ?`
      ).bind(notice, d.id, d.expiry_notice).run();
      if (!claim.meta.changes) continue;
      await notifyEmployees(env, t.id, [d.employee_id], {
        ...expiryText(notice, d.title, d.valid_until, today),
        data: { screen: 'Documents' },
      }).catch((e) => console.error(e));
      const others = hr.map((h) => h.employee_id).filter((id) => id !== d.employee_id);
      if (others.length) {
        await notifyEmployees(env, t.id, others, {
          ...expiryText(notice, d.title, d.valid_until, today, d.employee_name),
          data: { screen: 'EmployeeDetail', employeeId: d.employee_id, tab: 'visa' },
        }).catch((e) => console.error(e));
      }
      sent++;
    }
  }
  return sent;
}
