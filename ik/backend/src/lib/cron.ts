// Zamanlanmış işler (Cloudflare Cron Trigger, 5 dakikada bir):
//  1) Sabah / akşam hatırlatmaları (şirket ayarına göre, çalışan başına günde bir kez)
//  2) Silinmiş şirketlerin 30 gün sonra kalıcı temizliği
//  3) Eski rate-limit kayıtlarının temizliği
//  4) Vize bitiş uyarıları (N gün kala + süresi dolunca, belge başına bir kez)
//  5) Aylık puantaj onayı: ay sonu bildirimi + 3'ünde hatırlatma
// Onaylı (tam gün) izindeki çalışana sabah/akşam hatırlatması gitmez.
import { deleteDocs } from './docs.ts';
import { deleteLeaveFiles } from '../routes/leaveFiles.ts';
import { deleteArchives } from '../routes/imports.ts';
import type { Env } from '../index.ts';
import { loadCalendar } from './timesheet.ts';
import { sendToTokens } from './push.ts';
import { dueReminders, REMINDER_TEXT, type ReminderKind } from './reminders.ts';
import { dayRange } from './time.ts';
import { subscriptionUsable } from './plans.ts';
import { sendVisaExpiryNotices } from './visa.ts';
import { sendTimesheetNotices } from './timesheet-notices.ts';

const PURGE_AFTER_S = 30 * 86400;

export async function runScheduled(env: Env, now = Math.floor(Date.now() / 1000)) {
  const report = { tenants: 0, sent: 0, purged: 0, visa: 0, timesheet: 0 };
  const { results: tenants } = await env.DB.prepare(
    `SELECT t.*, s.plan, s.status AS sub_status, s.seat_limit, s.trial_ends_at, s.current_period_end
     FROM tenants t LEFT JOIN subscriptions s ON s.tenant_id = t.id
     WHERE t.status = 'active' AND (t.morning_reminder_enabled = 1 OR t.evening_reminder_enabled = 1)`
  ).all<any>();

  for (const t of tenants) {
    if (!subscriptionUsable(t.plan ? { plan: t.plan, status: t.sub_status, seat_limit: t.seat_limit, trial_ends_at: t.trial_ends_at, current_period_end: t.current_period_end } : null, now)) continue;
    // Bugünün tatil bilgisi için önce tarihi bul, sonra takvimi yükle
    const today = new Date(now * 1000).toISOString().slice(0, 10);
    const cal = await loadCalendar(env, t.id, addDaysISO(today, -1), addDaysISO(today, 1));
    const due = dueReminders(
      {
        timezone: t.timezone,
        country: t.country,
        workdays: JSON.parse(t.workdays),
        morning_reminder_enabled: !!t.morning_reminder_enabled,
        morning_reminder_time: t.morning_reminder_time,
        evening_reminder_enabled: !!t.evening_reminder_enabled,
        evening_reminder_time: t.evening_reminder_time,
      },
      now,
      cal.holidays
    );
    if (!due.kinds.length) continue;
    report.tenants++;
    for (const kind of due.kinds) report.sent += await sendReminder(env, t.id, t.timezone, due.date, kind);
  }

  try {
    report.visa = await sendVisaExpiryNotices(env, now);
  } catch (e) {
    console.error('visa expiry', e); // hatırlatmalar ve temizlik yine çalışsın
  }
  try {
    report.timesheet = await sendTimesheetNotices(env, now);
  } catch (e) {
    console.error('timesheet notices', e);
  }

  // Kalıcı silme
  const { results: dead } = await env.DB.prepare(
    `SELECT id FROM tenants WHERE status = 'deleted' AND deleted_at < ?`
  )
    .bind(now - PURGE_AFTER_S)
    .all<{ id: string }>();
  for (const { id } of dead) {
    await deleteDocs(env, 'tenant_id = ?', id);
    await deleteLeaveFiles(env, 'tenant_id = ?', id);
    await deleteArchives(env, 'tenant_id = ?', id);
    await env.DB.batch(
      ['attendance_events', 'attendance_corrections', 'timesheet_signoffs', 'employee_profiles', 'employee_education', 'import_archives', 'import_map', 'import_runs', 'leave_files', 'leave_requests', 'leave_adjustments', 'leave_types', 'devices', 'invites', 'push_tokens', 'reminder_log', 'consents', 'holidays',
        'deletion_requests', 'audit_log', 'users', 'employees', 'workplaces', 'departments', 'subscriptions']
        .map((tbl) => env.DB.prepare(`DELETE FROM ${tbl} WHERE tenant_id = ?`).bind(id))
        .concat(env.DB.prepare('DELETE FROM tenants WHERE id = ?').bind(id))
    );
    report.purged++;
  }
  await env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(now - 86400).run();
  return report;
}

function addDaysISO(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Hedef kitle:
//  morning → bugün hiç giriş denemesi (onaylı/bekleyen) olmayan aktif çalışanlar
//  evening → son geçerli/bekleyen kaydı "giriş" olan, yani hâlâ içeride görünenler
async function sendReminder(env: Env, tid: string, tz: string, date: string, kind: ReminderKind): Promise<number> {
  const [start] = dayRange(date, tz);
  const audienceSql =
    kind === 'morning'
      ? `NOT EXISTS (SELECT 1 FROM attendance_events a WHERE a.employee_id = e.id AND a.type = 'in'
           AND a.ts >= ? AND a.status IN ('accepted','approved','flagged'))`
      : `(SELECT a.type FROM attendance_events a WHERE a.employee_id = e.id
           AND a.status IN ('accepted','approved','flagged') AND a.ts >= ? - 86400
           ORDER BY a.ts DESC LIMIT 1) = 'in'`;
  const { results } = await env.DB.prepare(
    `SELECT e.id AS employee_id, p.token FROM employees e
     JOIN users u ON u.employee_id = e.id AND u.active = 1
     JOIN push_tokens p ON p.employee_id = e.id
     WHERE e.tenant_id = ? AND e.status = 'active' AND ${audienceSql}
       AND NOT EXISTS (SELECT 1 FROM leave_requests l WHERE l.employee_id = e.id AND l.status = 'approved'
         AND l.start_date <= ? AND l.end_date >= ? AND l.half_day = 0)
       AND NOT EXISTS (SELECT 1 FROM reminder_log r WHERE r.employee_id = e.id AND r.kind = ? AND r.date = ?)`
  )
    .bind(tid, start, date, date, kind, date)
    .all<{ employee_id: string; token: string }>();
  if (!results.length) return 0;

  // Önce kaydı düş (INSERT OR IGNORE): eşzamanlı iki cron turu aynı kişiye iki kez göndermesin.
  const employees = [...new Set(results.map((r) => r.employee_id))];
  const claimed: string[] = [];
  for (const eid of employees) {
    const r = await env.DB.prepare(
      `INSERT OR IGNORE INTO reminder_log (employee_id, kind, date, tenant_id) VALUES (?, ?, ?, ?)`
    )
      .bind(eid, kind, date, tid)
      .run();
    if (r.meta.changes) claimed.push(eid);
  }
  const tokens = results.filter((r) => claimed.includes(r.employee_id)).map((r) => r.token);
  if (!tokens.length) return 0;
  return sendToTokens(env, tokens, { ...REMINDER_TEXT[kind], data: { screen: 'Home', reminder: kind } });
}
