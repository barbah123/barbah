// Aylık puantaj bildirimleri (cron):
//  - Ayın son günü 17:00'den sonra: "Bu ayın puantajını incele ve onayla" (herkese, bir kez)
//  - Sonraki ayın 3'ü 10:00'dan sonra: henüz onaylamayanlara hatırlatma (bir kez)
import type { Env } from '../index.ts';
import { localClock } from './calendar.ts';
import { subscriptionUsable } from './plans.ts';
import { notifyEmployees } from './push.ts';
import { addDays } from './time.ts';
import { monthName, prevMonth } from './signoff.ts';
import { monthSheet } from '../routes/timesheets.ts';

export function timesheetNoticeDue(localDate: string, minutes: number): { kind: 'timesheet' | 'timesheet_reminder'; month: string } | null {
  const lastDay = addDays(localDate, 1).slice(8, 10) === '01';
  if (lastDay && minutes >= 17 * 60) return { kind: 'timesheet', month: localDate.slice(0, 7) };
  if (localDate.slice(8, 10) === '03' && minutes >= 10 * 60) return { kind: 'timesheet_reminder', month: prevMonth(localDate.slice(0, 7)) };
  return null;
}

export async function sendTimesheetNotices(env: Env, now: number): Promise<number> {
  const { results: tenants } = await env.DB.prepare(
    `SELECT t.id, t.timezone, s.plan, s.status AS sub_status, s.seat_limit, s.trial_ends_at, s.current_period_end
     FROM tenants t LEFT JOIN subscriptions s ON s.tenant_id = t.id WHERE t.status = 'active'`
  ).all<any>();
  let sent = 0;
  for (const t of tenants) {
    const clock = localClock(now, t.timezone);
    const due = timesheetNoticeDue(clock.date, clock.minutes);
    if (!due) continue;
    if (!subscriptionUsable(t.plan ? { plan: t.plan, status: t.sub_status, seat_limit: t.seat_limit, trial_ends_at: t.trial_ends_at, current_period_end: t.current_period_end } : null, now)) continue;
    // Uygulama hesabı olan, bu tür bildirimi bu ay için henüz almamış aktif çalışanlar
    const { results: emps } = await env.DB.prepare(
      `SELECT e.id FROM employees e JOIN users u ON u.employee_id = e.id AND u.active = 1
       WHERE e.tenant_id = ? AND e.status = 'active'
         AND NOT EXISTS (SELECT 1 FROM reminder_log r WHERE r.employee_id = e.id AND r.kind = ? AND r.date = ?)`
    ).bind(t.id, due.kind, due.month).all<{ id: string }>();
    for (const { id } of emps) {
      if (due.kind === 'timesheet_reminder') {
        const sheet = await monthSheet(env, t.id, id, due.month);
        if (sheet.status === 'approved' || sheet.status === 'disputed') continue;
      }
      const claim = await env.DB.prepare(`INSERT OR IGNORE INTO reminder_log (employee_id, kind, date, tenant_id) VALUES (?, ?, ?, ?)`)
        .bind(id, due.kind, due.month, t.id).run();
      if (!claim.meta.changes) continue;
      const name = monthName(due.month);
      await notifyEmployees(env, t.id, [id], due.kind === 'timesheet'
        ? { title: `${name} puantajın hazır`, body: 'Giriş-çıkışlarını incele; doğruysa onayla, yanlışsa itiraz et.', data: { screen: 'Timesheet', month: due.month } }
        : { title: 'Puantaj onayın bekleniyor', body: `${name} giriş-çıkış kayıtlarını henüz onaylamadın.`, data: { screen: 'Timesheet', month: due.month } }
      ).catch((e) => console.error(e));
      sent++;
    }
  }
  return sent;
}
