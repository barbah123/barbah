// İzin: çalışan talep eder → yöneticisi (yetkisi varsa) ya da İK onaylar. İK çalışan adına doğrudan onaylı izin girebilir.
// Yıllık izin bakiyesi işe giriş/doğum tarihinden hesaplanır; devir ve avans "düzeltme" olarak eklenir.
import type { Env } from '../index.ts';
import { audit, authenticate, canSeeEmployee, isHR, isInTeam, requireRole, visibleEmployeeIds, type Ctx } from '../lib/context.ts';
import { localClock } from '../lib/calendar.ts';
import { HttpError, json, match, readJson } from '../lib/http.ts';
import { can, requirePerm } from '../lib/permissions.ts';
import { approversOf, notifyEmployees } from '../lib/push.ts';
import { balanceOf, countDays, DEFAULT_LEAVE_TYPES, rangeText, type Balance } from '../lib/leave.ts';
import { loadCalendar } from '../lib/timesheet.ts';
import { isDate } from '../lib/time.ts';
import { deleteLeaveFiles } from './leaveFiles.ts';

export interface LeaveType {
  id: string; code: string; name: string; paid: number; counting: 'workdays' | 'calendar';
  uses_balance: number; max_days: number | null; active: number; sort: number;
}

export async function tenantToday(env: Env, tid: string) {
  const t = await env.DB.prepare('SELECT timezone FROM tenants WHERE id = ?').bind(tid).first<{ timezone: string }>();
  return localClock(Math.floor(Date.now() / 1000), t?.timezone ?? 'Europe/Istanbul').date;
}

/** Şirketin izin türleri; ilk kullanımda varsayılanlar eklenir. */
export async function leaveTypes(env: Env, tid: string): Promise<LeaveType[]> {
  const q = () => env.DB.prepare('SELECT * FROM leave_types WHERE tenant_id = ? ORDER BY sort, name').bind(tid).all<LeaveType>();
  let { results } = await q();
  if (!results.length) {
    await env.DB.batch(DEFAULT_LEAVE_TYPES.map((t, i) => env.DB.prepare(
      `INSERT OR IGNORE INTO leave_types (id, tenant_id, code, name, paid, counting, uses_balance, max_days, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(crypto.randomUUID(), tid, t.code, t.name, t.paid, t.counting, t.uses_balance, t.max_days, i)));
    ({ results } = await q());
  }
  return results;
}

/** Çalışan başına yıllık izin kullanımı, bekleyen talepler ve düzeltmeler. */
export async function leaveSums(env: Env, tid: string) {
  const [used, adj] = await Promise.all([
    env.DB.prepare(
      `SELECT r.employee_id, r.status, SUM(r.days) AS days FROM leave_requests r JOIN leave_types t ON t.id = r.type_id
       WHERE r.tenant_id = ? AND t.uses_balance = 1 AND r.status IN ('approved','pending') GROUP BY r.employee_id, r.status`
    ).bind(tid).all<{ employee_id: string; status: string; days: number }>(),
    env.DB.prepare(`SELECT employee_id, SUM(days) AS days FROM leave_adjustments WHERE tenant_id = ? GROUP BY employee_id`)
      .bind(tid).all<{ employee_id: string; days: number }>(),
  ]);
  const out = new Map<string, { used: number; pending: number; adjustments: number }>();
  const get = (id: string) => out.get(id) ?? out.set(id, { used: 0, pending: 0, adjustments: 0 }).get(id)!;
  for (const r of used.results) get(r.employee_id)[r.status === 'approved' ? 'used' : 'pending'] += r.days;
  for (const r of adj.results) get(r.employee_id).adjustments += r.days;
  return out;
}

export async function balanceFor(env: Env, tid: string, eid: string, today: string): Promise<Balance> {
  const emp = await env.DB.prepare('SELECT hire_date, birth_date FROM employees WHERE id = ? AND tenant_id = ?')
    .bind(eid, tid).first<{ hire_date: string | null; birth_date: string | null }>();
  if (!emp) throw new HttpError(404, 'Çalışan bulunamadı');
  return balanceOf(emp, today, (await leaveSums(env, tid)).get(eid) ?? { used: 0, pending: 0, adjustments: 0 });
}

const REQ_SELECT = `SELECT r.*, t.code AS type_code, t.name AS type_name, t.paid, t.uses_balance,
    e.first_name, e.last_name, e.title, d.name AS department_name,
    COALESCE(de.first_name || ' ' || de.last_name, r.decided_by_ext) AS decided_by_name,
    f.id AS report_id, f.file_name AS report_name, f.content_type AS report_type, f.size AS report_size,
    f.institution AS report_institution, f.created_at AS report_uploaded_at
  FROM leave_requests r
  JOIN leave_types t ON t.id = r.type_id
  JOIN employees e ON e.id = r.employee_id
  LEFT JOIN departments d ON d.id = e.department_id
  LEFT JOIN users du ON du.id = r.decided_by LEFT JOIN employees de ON de.id = du.employee_id
  LEFT JOIN leave_files f ON f.leave_id = r.id`;

/** Onaylı izinler (puantaj, günlük ekran ve hatırlatmalar için). */
export async function approvedLeaves(env: Env, tid: string, from: string, to: string, employeeIds?: string[]) {
  const ids = employeeIds ?? [];
  const inList = employeeIds ? `AND r.employee_id IN (${ids.map(() => '?').join(',') || "''"})` : '';
  const { results } = await env.DB.prepare(
    `SELECT r.employee_id, r.start_date, r.end_date, r.half_day, t.code, t.name, t.paid, t.counting
     FROM leave_requests r JOIN leave_types t ON t.id = r.type_id
     WHERE r.tenant_id = ? AND r.status = 'approved' AND r.start_date <= ? AND r.end_date >= ? ${inList}`
  ).bind(tid, to, from, ...ids).all<{ employee_id: string; start_date: string; end_date: string; half_day: number; code: string; name: string; paid: number; counting: string }>();
  return results;
}

/** Bu kişi bu çalışanın iznini onaylayabilir mi? Kendi iznini yalnızca başka onaylayan yoksa yönetici onaylar. */
export async function canDecide(c: Ctx, env: Env, eid: string): Promise<boolean> {
  if (eid === c.eid) {
    if (c.role !== 'admin') return false;
    const other = await env.DB.prepare(
      `SELECT 1 FROM users WHERE tenant_id = ? AND active = 1 AND role IN ('admin','hr') AND employee_id != ? LIMIT 1`
    ).bind(c.tid, eid).first();
    return !other;
  }
  if (isHR(c)) return true;
  return c.role === 'manager' && can(c, 'leaves') && (await isInTeam(c, env, eid));
}

interface NewLeave { type_id?: string; start_date?: string; end_date?: string; half_day?: boolean; note?: string }

export async function validateLeave(env: Env, tid: string, eid: string, b: NewLeave, opts: { checkBalance: boolean; exceptId?: string }) {
  const types = await leaveTypes(env, tid);
  const type = types.find((t) => t.id === b.type_id && t.active);
  if (!type) throw new HttpError(400, 'İzin türünü seçin');
  const from = String(b.start_date ?? ''), to = String(b.end_date ?? b.start_date ?? '');
  if (!isDate(from) || !isDate(to)) throw new HttpError(400, 'Başlangıç ve bitiş tarihi YYYY-AA-GG olmalı');
  if (to < from) throw new HttpError(400, 'Bitiş tarihi başlangıçtan önce olamaz');
  if ((Date.parse(to) - Date.parse(from)) / 86400000 > 366) throw new HttpError(400, 'Bir talep en fazla bir yıl olabilir');
  const half = !!b.half_day && from === to;
  const cal = await loadCalendar(env, tid, from, to);
  const days = countDays(from, to, cal, type.counting, half);
  if (days <= 0) throw new HttpError(400, 'Seçilen günler çalışma günü değil (hafta sonu veya resmi tatil)');
  if (type.max_days && days > type.max_days) throw new HttpError(400, `${type.name} en fazla ${type.max_days} gün olabilir`);
  const clash = await env.DB.prepare(
    `SELECT start_date, end_date FROM leave_requests WHERE tenant_id = ? AND employee_id = ? AND status IN ('pending','approved')
     AND start_date <= ? AND end_date >= ? AND id != ? LIMIT 1`
  ).bind(tid, eid, to, from, opts.exceptId ?? '').first<{ start_date: string; end_date: string }>();
  if (clash) throw new HttpError(409, `Bu tarihlerde zaten bir izin var (${rangeText(clash.start_date, clash.end_date)})`);
  let balance: Balance | null = null;
  if (type.uses_balance) {
    balance = await balanceFor(env, tid, eid, await tenantToday(env, tid));
    if (opts.checkBalance && days > balance.available) {
      throw new HttpError(409, `Yıllık izin bakiyeniz yetersiz: kullanılabilir ${fmt(balance.available)} gün, talep ${fmt(days)} gün. İK ile görüşün.`);
    }
  }
  const note = typeof b.note === 'string' ? b.note.trim().slice(0, 500) || null : null;
  return { type, from, to, half, days, note, balance };
}

const fmt = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

export async function getRequest(env: Env, tid: string, id: string) {
  const r = await env.DB.prepare(`${REQ_SELECT} WHERE r.id = ? AND r.tenant_id = ?`).bind(id, tid).first<any>();
  if (!r) throw new HttpError(404, 'İzin talebi bulunamadı');
  return r;
}

const nameOf = async (env: Env, eid: string) => {
  const e = await env.DB.prepare('SELECT first_name, last_name FROM employees WHERE id = ?').bind(eid).first<{ first_name: string; last_name: string }>();
  return e ? `${e.first_name} ${e.last_name}` : '';
};

export async function leaveRoutes(request: Request, env: Env, path: string, ctx: ExecutionContext): Promise<Response> {
  const c = await authenticate(request, env);
  const url = new URL(request.url);
  let p: Record<string, string> | null;

  // ── Türler ──────────────────────────────────────────────────────────────
  if (path === '/leaves/types' && request.method === 'GET') {
    const all = await leaveTypes(env, c.tid);
    return json(url.searchParams.get('all') === '1' && isHR(c) ? all : all.filter((t) => t.active));
  }
  if ((p = match('/leaves/types/:id', path)) && request.method === 'PUT') {
    requireRole(c, 'admin', 'hr');
    requirePerm(c, 'settings');
    const b = await readJson<{ name?: string; active?: boolean; max_days?: number | null }>(request);
    const t = (await leaveTypes(env, c.tid)).find((x) => x.id === p!.id);
    if (!t) throw new HttpError(404, 'İzin türü bulunamadı');
    const name = b.name !== undefined ? String(b.name).trim().slice(0, 60) : t.name;
    if (!name) throw new HttpError(400, 'Ad boş olamaz');
    const active = b.active !== undefined ? (b.active ? 1 : 0) : t.active;
    if (t.code === 'annual' && !active) throw new HttpError(400, 'Yıllık izin kapatılamaz (yasal hak)');
    const max = b.max_days === undefined ? t.max_days : b.max_days === null ? null : Number(b.max_days);
    if (max !== null && !(max > 0 && max <= 366)) throw new HttpError(400, 'En fazla gün 1–366 arasında olmalı');
    await env.DB.prepare('UPDATE leave_types SET name = ?, active = ?, max_days = ? WHERE id = ?').bind(name, active, max, t.id).run();
    await audit(env, c, 'leave_type.update', 'leave_type', t.id, { name, active: !!active, max_days: max });
    return json((await leaveTypes(env, c.tid)).find((x) => x.id === t.id));
  }

  // ── Çalışanın kendisi ──────────────────────────────────────────────────
  if (path === '/me/leaves' && request.method === 'GET') {
    const today = await tenantToday(env, c.tid);
    const [balance, types, reqs] = await Promise.all([
      balanceFor(env, c.tid, c.eid, today),
      leaveTypes(env, c.tid),
      env.DB.prepare(`${REQ_SELECT} WHERE r.tenant_id = ? AND r.employee_id = ? ORDER BY r.start_date DESC LIMIT 200`).bind(c.tid, c.eid).all<any>(),
    ]);
    return json({ today, balance, types: types.filter((t) => t.active), requests: reqs.results });
  }

  if (path === '/me/leaves/preview' && request.method === 'POST') {
    // Formda "kaç gün düşer" bilgisi: kaydetmeden aynı kuralları uygular
    const v = await validateLeave(env, c.tid, c.eid, await readJson<NewLeave>(request), { checkBalance: false });
    return json({ days: v.days, available: v.balance?.available ?? null });
  }

  if (path === '/me/leaves' && request.method === 'POST') {
    const v = await validateLeave(env, c.tid, c.eid, await readJson<NewLeave>(request), { checkBalance: true });
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO leave_requests (id, tenant_id, employee_id, type_id, start_date, end_date, half_day, days, note, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, c.tid, c.eid, v.type.id, v.from, v.to, v.half ? 1 : 0, v.days, v.note, c.uid).run();
    await audit(env, c, 'leave.request', 'leave', id, { type: v.type.name, from: v.from, to: v.to, days: v.days });
    ctx.waitUntil((async () => {
      const to = await approversOf(env, c.tid, c.eid, 'leaves');
      await notifyEmployees(env, c.tid, to, {
        title: 'İzin talebi',
        body: `${await nameOf(env, c.eid)}: ${v.type.name}, ${rangeText(v.from, v.to)} (${fmt(v.days)} gün)`,
        data: { screen: 'LeaveApprovals', leaveId: id },
      });
    })().catch((e) => console.error(e)));
    return json(await getRequest(env, c.tid, id), 201);
  }

  if ((p = match('/me/leaves/:id/cancel', path)) && request.method === 'POST') {
    const r = await getRequest(env, c.tid, p.id);
    if (r.employee_id !== c.eid) throw new HttpError(404, 'İzin talebi bulunamadı');
    const today = await tenantToday(env, c.tid);
    if (!(r.status === 'pending' || (r.status === 'approved' && r.start_date > today))) {
      throw new HttpError(409, r.status === 'approved' ? 'Başlamış bir izin iptal edilemez; İK ile görüşün' : 'Bu talep iptal edilemez');
    }
    await env.DB.prepare(`UPDATE leave_requests SET status = 'cancelled', decided_at = unixepoch() WHERE id = ? AND status = ?`).bind(r.id, r.status).run();
    await deleteLeaveFiles(env, 'leave_id = ?', r.id); // iptal edilen talebin sağlık raporu saklanmaz
    await audit(env, c, 'leave.cancel', 'leave', r.id, { type: r.type_name, from: r.start_date, to: r.end_date, was: r.status });
    if (r.status === 'approved') {
      ctx.waitUntil((async () => notifyEmployees(env, c.tid, await approversOf(env, c.tid, c.eid, 'leaves'), {
        title: 'İzin iptal edildi',
        body: `${await nameOf(env, c.eid)} onaylı iznini iptal etti: ${r.type_name}, ${rangeText(r.start_date, r.end_date)}`,
        data: { screen: 'LeaveApprovals' },
      }))().catch((e) => console.error(e)));
    }
    return json(await getRequest(env, c.tid, r.id));
  }

  // ── Yönetici / İK ─────────────────────────────────────────────────────
  if (path === '/leaves' && request.method === 'GET') {
    requireRole(c, 'admin', 'hr', 'manager');
    const where = ['r.tenant_id = ?'];
    const args: unknown[] = [c.tid];
    const visible = await visibleEmployeeIds(c, env);
    if (visible !== 'all') { where.push(`r.employee_id IN (${visible.map(() => '?').join(',') || "''"})`); args.push(...visible); }
    const status = url.searchParams.get('status');
    if (status) { where.push('r.status = ?'); args.push(status); }
    const from = url.searchParams.get('from'), to = url.searchParams.get('to');
    if (from && isDate(from)) { where.push('r.end_date >= ?'); args.push(from); }
    if (to && isDate(to)) { where.push('r.start_date <= ?'); args.push(to); }
    const eid = url.searchParams.get('employee_id');
    if (eid) { where.push('r.employee_id = ?'); args.push(eid); }
    const { results } = await env.DB.prepare(
      `${REQ_SELECT} WHERE ${where.join(' AND ')} ORDER BY r.status = 'pending' DESC, r.start_date DESC LIMIT 500`
    ).bind(...args).all<any>();
    // Onay bekleyenlerde karar düğmesini göstermek için (çalışan başına bir kez sorulur)
    const memo = new Map<string, boolean>();
    for (const r of results) {
      if (r.status !== 'pending') { r.can_decide = false; continue; }
      if (!memo.has(r.employee_id)) memo.set(r.employee_id, await canDecide(c, env, r.employee_id));
      r.can_decide = memo.get(r.employee_id);
    }
    return json(results);
  }

  // İK (veya izin yetkili müdür) çalışan adına izin girer: doğrudan onaylı kaydedilir
  if (path === '/leaves' && request.method === 'POST') {
    requireRole(c, 'admin', 'hr', 'manager');
    const b = await readJson<NewLeave & { employee_id?: string }>(request);
    const eid = String(b.employee_id ?? '');
    if (!(await canSeeEmployee(c, env, eid)) || !(await canDecide(c, env, eid))) throw new HttpError(403, 'Bu çalışana izin girme yetkiniz yok');
    const v = await validateLeave(env, c.tid, eid, b, { checkBalance: false });
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO leave_requests (id, tenant_id, employee_id, type_id, start_date, end_date, half_day, days, note, status, created_by, decided_by, decided_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, unixepoch())`
    ).bind(id, c.tid, eid, v.type.id, v.from, v.to, v.half ? 1 : 0, v.days, v.note, c.uid, c.uid).run();
    await audit(env, c, 'leave.create', 'leave', id, { employee_id: eid, type: v.type.name, from: v.from, to: v.to, days: v.days });
    ctx.waitUntil(notifyEmployees(env, c.tid, [eid], {
      title: 'İzniniz kaydedildi',
      body: `${v.type.name}: ${rangeText(v.from, v.to)} (${fmt(v.days)} gün)`,
      data: { screen: 'Leaves' },
    }).catch((e) => console.error(e)));
    const out = await getRequest(env, c.tid, id);
    // Bakiye eksiye düştüyse panel uyarı göstersin (avans izin)
    if (v.balance && v.days > v.balance.available) out.warning = `Yıllık izin bakiyesi ${fmt(v.balance.available - v.days)} güne düştü (avans).`;
    return json(out, 201);
  }

  if ((p = match('/leaves/:id/decide', path)) && request.method === 'POST') {
    requireRole(c, 'admin', 'hr', 'manager');
    const b = await readJson<{ decision?: string; note?: string }>(request);
    if (b.decision !== 'approve' && b.decision !== 'reject') throw new HttpError(400, 'decision: approve | reject');
    const r = await getRequest(env, c.tid, p.id);
    if (!(await canDecide(c, env, r.employee_id))) throw new HttpError(403, 'Bu izni onaylama yetkiniz yok');
    if (r.status !== 'pending') throw new HttpError(409, 'Bu talep zaten sonuçlandı');
    const note = typeof b.note === 'string' ? b.note.trim().slice(0, 500) || null : null;
    if (b.decision === 'reject' && !note) throw new HttpError(400, 'Reddetme nedenini yazın');
    const status = b.decision === 'approve' ? 'approved' : 'rejected';
    if (status === 'approved') {
      // Arada başka bir izin onaylanmış olabilir
      const clash = await env.DB.prepare(
        `SELECT 1 FROM leave_requests WHERE tenant_id = ? AND employee_id = ? AND status = 'approved' AND start_date <= ? AND end_date >= ? LIMIT 1`
      ).bind(c.tid, r.employee_id, r.end_date, r.start_date).first();
      if (clash) throw new HttpError(409, 'Bu tarihlerde onaylı başka bir izin var');
    }
    const res = await env.DB.prepare(
      `UPDATE leave_requests SET status = ?, decided_by = ?, decided_at = unixepoch(), decision_note = ? WHERE id = ? AND status = 'pending'`
    ).bind(status, c.uid, note, r.id).run();
    if (!res.meta.changes) throw new HttpError(409, 'Bu talep zaten sonuçlandı');
    await audit(env, c, status === 'approved' ? 'leave.approve' : 'leave.reject', 'leave', r.id,
      { employee_id: r.employee_id, type: r.type_name, from: r.start_date, to: r.end_date, note: note ?? undefined });
    ctx.waitUntil(notifyEmployees(env, c.tid, [r.employee_id], {
      title: status === 'approved' ? 'İzniniz onaylandı' : 'İzin talebiniz reddedildi',
      body: `${r.type_name}, ${rangeText(r.start_date, r.end_date)}${note ? ` — ${note.slice(0, 120)}` : ''}`,
      data: { screen: 'Leaves' },
    }).catch((e) => console.error(e)));
    return json(await getRequest(env, c.tid, r.id));
  }

  // İK onaylı bir izni iptal eder (ör. çalışan işe döndü)
  if ((p = match('/leaves/:id/cancel', path)) && request.method === 'POST') {
    requireRole(c, 'admin', 'hr');
    const r = await getRequest(env, c.tid, p.id);
    if (r.status !== 'approved' && r.status !== 'pending') throw new HttpError(409, 'Bu talep iptal edilemez');
    const b = await readJson<{ note?: string }>(request);
    const note = String(b.note ?? '').trim().slice(0, 500);
    if (note.length < 3) throw new HttpError(400, 'İptal nedenini yazın');
    await env.DB.prepare(`UPDATE leave_requests SET status = 'cancelled', decided_by = ?, decided_at = unixepoch(), decision_note = ? WHERE id = ?`)
      .bind(c.uid, note, r.id).run();
    await audit(env, c, 'leave.cancel', 'leave', r.id, { employee_id: r.employee_id, type: r.type_name, from: r.start_date, to: r.end_date, note });
    ctx.waitUntil(notifyEmployees(env, c.tid, [r.employee_id], {
      title: 'İzniniz iptal edildi', body: `${r.type_name}, ${rangeText(r.start_date, r.end_date)} — ${note.slice(0, 120)}`, data: { screen: 'Leaves' },
    }).catch((e) => console.error(e)));
    return json(await getRequest(env, c.tid, r.id));
  }

  // ── Çalışan kartı ─────────────────────────────────────────────────────
  if ((p = match('/employees/:id/leaves', path)) && request.method === 'GET') {
    requireRole(c, 'admin', 'hr', 'manager');
    if (!(await canSeeEmployee(c, env, p.id))) throw new HttpError(403, 'Bu çalışanı görme yetkiniz yok');
    const today = await tenantToday(env, c.tid);
    const [balance, reqs, adj] = await Promise.all([
      balanceFor(env, c.tid, p.id, today),
      env.DB.prepare(`${REQ_SELECT} WHERE r.tenant_id = ? AND r.employee_id = ? ORDER BY r.start_date DESC LIMIT 300`).bind(c.tid, p.id).all<any>(),
      env.DB.prepare(
        `SELECT a.id, a.days, a.note, a.created_at, (e.first_name || ' ' || e.last_name) AS created_by_name
         FROM leave_adjustments a LEFT JOIN users u ON u.id = a.created_by LEFT JOIN employees e ON e.id = u.employee_id
         WHERE a.tenant_id = ? AND a.employee_id = ? ORDER BY a.created_at DESC`
      ).bind(c.tid, p.id).all<any>(),
    ]);
    for (const r of reqs.results) r.can_decide = r.status === 'pending' && (await canDecide(c, env, r.employee_id));
    return json({ today, balance, requests: reqs.results, adjustments: adj.results, can_manage: isHR(c) || (await canDecide(c, env, p.id)) });
  }

  if ((p = match('/employees/:id/leave-adjustments', path)) && request.method === 'POST') {
    requireRole(c, 'admin', 'hr');
    const b = await readJson<{ days?: number; note?: string }>(request);
    const days = Number(b.days);
    if (!Number.isFinite(days) || days === 0 || Math.abs(days) > 365 || Math.round(days * 2) !== days * 2) {
      throw new HttpError(400, 'Gün sayısı yarım gün katı olmalı (ör. 3 veya -1,5)');
    }
    const note = String(b.note ?? '').trim().slice(0, 300);
    if (note.length < 3) throw new HttpError(400, 'Açıklama yazın (ör. 2025’ten devreden izin)');
    const emp = await env.DB.prepare('SELECT 1 FROM employees WHERE id = ? AND tenant_id = ?').bind(p.id, c.tid).first();
    if (!emp) throw new HttpError(404, 'Çalışan bulunamadı');
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO leave_adjustments (id, tenant_id, employee_id, days, note, created_by) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, c.tid, p.id, days, note, c.uid).run();
    await audit(env, c, 'leave.adjust', 'leave', id, { employee_id: p.id, days, note });
    return json({ balance: await balanceFor(env, c.tid, p.id, await tenantToday(env, c.tid)) }, 201);
  }

  throw new HttpError(404, 'Bulunamadı');
}
