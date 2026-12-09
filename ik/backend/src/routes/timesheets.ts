// Aylık puantaj: çalışan ay sonunda kendi giriş-çıkışlarını inceler, doğruysa elektronik olarak onaylar ya da itiraz eder.
// Onay, o anki özetin SHA-256 iziyle saklanır; kayıtlar sonradan değişirse onay geçersizleşir ("yeniden onay gerekli").
import type { Env } from '../index.ts';
import { audit, authenticate, canSeeEmployee, clientIp, requireRole } from '../lib/context.ts';
import { localClock } from '../lib/calendar.ts';
import { HttpError, json, match, readJson } from '../lib/http.ts';
import { approversOf, notifyEmployees } from '../lib/push.ts';
import { isDue, monthName, monthRange, sha256hex, snapshotOf, statusOf, totalsOf, type DayLike } from '../lib/signoff.ts';
import { timesheet } from './attendance.ts';

interface SignoffRow {
  id: string; decision: 'approved' | 'disputed'; note: string | null; hash: string; created_at: number;
  ip: string | null; user_agent: string | null; resolved_at: number | null; resolution_note: string | null;
  resolved_by_name: string | null;
}

export const currentMonth = (tz: string) => localClock(Math.floor(Date.now() / 1000), tz).date.slice(0, 7);

/** Bir çalışanın ayı: günler, toplamlar, parmak izi ve onay durumu. */
export async function monthSheet(env: Env, tid: string, employeeId: string, month: string, withHistory = false) {
  const [from, to] = monthRange(month);
  const { cal, days } = await timesheet(env, tid, [employeeId], from, to, true);
  const today = localClock(Math.floor(Date.now() / 1000), cal.timezone).date;
  const list = (days.get(employeeId) ?? []) as (DayLike & { events: any[] })[];
  const snapshot = snapshotOf(employeeId, month, list);
  const hash = await sha256hex(JSON.stringify(snapshot));
  const { results: history } = await env.DB.prepare(
    `SELECT s.id, s.decision, s.note, s.hash, s.created_at, s.ip, s.user_agent, s.resolved_at, s.resolution_note,
            (e.first_name || ' ' || e.last_name) AS resolved_by_name
     FROM timesheet_signoffs s LEFT JOIN users u ON u.id = s.resolved_by LEFT JOIN employees e ON e.id = u.employee_id
     WHERE s.tenant_id = ? AND s.employee_id = ? AND s.month = ? ORDER BY s.created_at DESC, s.rowid DESC`
  ).bind(tid, employeeId, month).all<SignoffRow>();
  const latest = history[0] ?? null;
  const due = isDue(month, today);
  return {
    month,
    month_name: monthName(month),
    from, to, today, due,
    timezone: cal.timezone,
    work_start: cal.work_start,
    work_end: cal.work_end,
    hash,
    status: statusOf(latest, hash, due),
    signoff: latest,
    history: withHistory ? history : undefined,
    totals: totalsOf(list, today),
    days: [...list].sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({
      date: d.date, kind: d.kind, holiday_name: d.holiday_name ?? null,
      first_in: d.first_in, last_out: d.last_out, worked_seconds: d.worked_seconds,
      late_minutes: d.late_minutes, missing_out: d.missing_out, flagged: d.flagged, future: d.date > today,
      events: d.events.map((e) => ({ id: e.id, type: e.type, ts: e.ts, status: e.status, source: e.source, reason_labels: e.reason_labels })),
    })),
  };
}

async function tenantTz(env: Env, tid: string) {
  const t = await env.DB.prepare('SELECT timezone FROM tenants WHERE id = ?').bind(tid).first<{ timezone: string }>();
  return t?.timezone ?? 'Europe/Istanbul';
}

export async function timesheetRoutes(request: Request, env: Env, path: string, ctx: ExecutionContext): Promise<Response> {
  const c = await authenticate(request, env);
  const url = new URL(request.url);
  let p: Record<string, string> | null;
  const monthParam = async () => url.searchParams.get('month') ?? currentMonth(await tenantTz(env, c.tid));

  // --- Çalışanın kendisi
  if (path === '/me/timesheet' && request.method === 'GET') {
    return json(await monthSheet(env, c.tid, c.eid, await monthParam()));
  }

  if (path === '/me/timesheet/sign' && request.method === 'POST') {
    const b = await readJson<{ month?: string; decision?: string; note?: string; hash?: string }>(request);
    const month = String(b.month ?? '');
    if (b.decision !== 'approve' && b.decision !== 'dispute') throw new HttpError(400, 'decision: approve | dispute');
    const note = typeof b.note === 'string' ? b.note.trim().slice(0, 1000) : '';
    if (b.decision === 'dispute' && note.length < 5) throw new HttpError(400, 'İtiraz için neyin yanlış olduğunu kısaca yazın');
    const sheet = await monthSheet(env, c.tid, c.eid, month);
    if (!sheet.due) throw new HttpError(409, `${sheet.month_name} henüz bitmedi; ayın son gününden itibaren onaylanabilir`);
    // Çalışan ekranda gördüğünü onaylar: arada kayıt değiştiyse yeniden incelemesi gerekir
    if (b.hash !== sheet.hash) throw new HttpError(409, 'Kayıtlar siz incelerken değişti. Lütfen sayfayı yenileyip tekrar kontrol edin.');
    if (sheet.status === 'approved' && b.decision === 'approve') throw new HttpError(409, 'Bu ay zaten onaylandı');
    const snapshot = snapshotOf(c.eid, month, sheet.days as DayLike[]);
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO timesheet_signoffs (id, tenant_id, employee_id, month, decision, note, snapshot, hash, user_id, ip, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      id, c.tid, c.eid, month, b.decision === 'approve' ? 'approved' : 'disputed', note || null,
      JSON.stringify(snapshot), sheet.hash, c.uid, clientIp(request), (request.headers.get('User-Agent') ?? '').slice(0, 300) || null
    ).run();
    await audit(env, c, b.decision === 'approve' ? 'timesheet.approve' : 'timesheet.dispute', 'timesheet', id, { month, note: note || undefined, hash: sheet.hash });
    if (b.decision === 'dispute') {
      ctx.waitUntil((async () => {
        const me = await env.DB.prepare('SELECT first_name, last_name FROM employees WHERE id = ?').bind(c.eid).first<{ first_name: string; last_name: string }>();
        const hr = await env.DB.prepare(
          `SELECT employee_id FROM users WHERE tenant_id = ? AND active = 1 AND role IN ('admin','hr') AND employee_id != ?`
        ).bind(c.tid, c.eid).all<{ employee_id: string }>();
        const to = [...new Set([...hr.results.map((r) => r.employee_id), ...(await approversOf(env, c.tid, c.eid))])];
        await notifyEmployees(env, c.tid, to, {
          title: 'Puantaja itiraz',
          body: `${me?.first_name} ${me?.last_name}, ${sheet.month_name} puantajına itiraz etti: ${note.slice(0, 120)}`,
          data: { screen: 'EmployeeDetail', employeeId: c.eid, tab: 'timesheet', month },
        });
      })().catch((e) => console.error(e)));
    }
    return json(await monthSheet(env, c.tid, c.eid, month), 201);
  }

  // --- Yönetici / İK: bir çalışanın ayı (onay geçmişi, IP ve cihaz bilgisiyle)
  if ((p = match('/employees/:id/timesheet', path)) && request.method === 'GET') {
    requireRole(c, 'admin', 'hr', 'manager');
    if (!(await canSeeEmployee(c, env, p.id))) throw new HttpError(403, 'Bu çalışanı görme yetkiniz yok');
    const emp = await env.DB.prepare('SELECT 1 FROM employees WHERE id = ? AND tenant_id = ?').bind(p.id, c.tid).first();
    if (!emp) throw new HttpError(404, 'Çalışan bulunamadı');
    return json(await monthSheet(env, c.tid, p.id, await monthParam(), true));
  }

  // İtirazı yanıtla: düzeltme yapıldıysa (manuel kayıt vb.) çalışandan yeniden inceleme istenir
  if ((p = match('/employees/:id/timesheet/resolve', path)) && request.method === 'POST') {
    requireRole(c, 'admin', 'hr');
    const b = await readJson<{ month?: string; note?: string }>(request);
    const month = String(b.month ?? '');
    monthRange(month);
    const note = String(b.note ?? '').trim().slice(0, 1000);
    if (note.length < 3) throw new HttpError(400, 'Çalışana kısa bir yanıt yazın');
    const latest = await env.DB.prepare(
      `SELECT id, decision, resolved_at FROM timesheet_signoffs WHERE tenant_id = ? AND employee_id = ? AND month = ?
       ORDER BY created_at DESC, rowid DESC LIMIT 1`
    ).bind(c.tid, p.id, month).first<{ id: string; decision: string; resolved_at: number | null }>();
    if (!latest || latest.decision !== 'disputed') throw new HttpError(409, 'Bu ay için açık bir itiraz yok');
    if (latest.resolved_at) throw new HttpError(409, 'İtiraz zaten yanıtlandı');
    await env.DB.prepare(
      `UPDATE timesheet_signoffs SET resolved_by = ?, resolved_at = unixepoch(), resolution_note = ? WHERE id = ? AND resolved_at IS NULL`
    ).bind(c.uid, note, latest.id).run();
    await audit(env, c, 'timesheet.resolve', 'timesheet', latest.id, { employee_id: p.id, month, note });
    ctx.waitUntil(notifyEmployees(env, c.tid, [p.id], {
      title: 'Puantaj itirazın yanıtlandı',
      body: `${monthName(month)}: ${note.slice(0, 140)} Lütfen puantajını yeniden incele.`,
      data: { screen: 'Timesheet', month },
    }).catch((e) => console.error(e)));
    return json(await monthSheet(env, c.tid, p.id, month, true));
  }

  throw new HttpError(404, 'Bulunamadı');
}

/** Rapor ekranı için: çalışanların ay içindeki onay durumu (tek sorguda son kayıtlar). */
export async function latestSignoffs(env: Env, tid: string, month: string) {
  const { results } = await env.DB.prepare(
    `SELECT s.employee_id, s.decision, s.hash, s.created_at, s.resolved_at, s.note
     FROM timesheet_signoffs s
     WHERE s.tenant_id = ? AND s.month = ? AND s.rowid = (
       SELECT s2.rowid FROM timesheet_signoffs s2 WHERE s2.employee_id = s.employee_id AND s2.month = s.month
       ORDER BY s2.created_at DESC, s2.rowid DESC LIMIT 1)`
  ).bind(tid, month).all<{ employee_id: string; decision: string; hash: string; created_at: number; resolved_at: number | null; note: string | null }>();
  return new Map(results.map((r) => [r.employee_id, r]));
}
