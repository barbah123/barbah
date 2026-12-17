import type { Env } from '../index.ts';
import { audit, authenticate, canSeeEmployee, isHR, isInTeam, requireRole, type Ctx } from '../lib/context.ts';
import { requirePerm } from '../lib/permissions.ts';
import { HttpError, json, match, readJson, requireFields } from '../lib/http.ts';
import type { Role } from '../lib/jwt.ts';
import { inviteEmail, sendEmail } from '../lib/email.ts';
import { generateInviteCode, hashInviteCode, INVITE_TTL_S } from '../lib/invite.ts';
import { isDate } from '../lib/time.ts';
import { matchesQuery } from '../lib/text.ts';

// Çalışanın düzenlenebilir alanları
const FIELDS = [
  'first_name', 'last_name', 'email', 'phone', 'department_id', 'title', 'manager_id', 'workplace_id',
  'hire_date', 'employment_type', 'contract_end_date', 'work_mode', 'birth_date',
] as const;
const DATE_FIELDS = new Set(['hire_date', 'contract_end_date', 'birth_date']);
const ROLES: Role[] = ['admin', 'hr', 'manager', 'employee'];

// Herkesin görebileceği (rehber) alanlar
const PUBLIC_COLS = `e.id, e.first_name, e.last_name, e.email, e.title, e.department_id, e.manager_id, e.status,
  d.name AS department_name`;

async function assertRefs(env: Env, tid: string, b: Record<string, unknown>) {
  const refs: [string, string][] = [
    ['department_id', 'departments'],
    ['manager_id', 'employees'],
    ['workplace_id', 'workplaces'],
  ];
  for (const [field, table] of refs) {
    if (b[field]) {
      const ok = await env.DB.prepare(`SELECT 1 FROM ${table} WHERE id = ? AND tenant_id = ?`).bind(b[field], tid).first();
      if (!ok) throw new HttpError(400, `Geçersiz ${field}`);
    }
  }
  for (const f of DATE_FIELDS) if (b[f] && !isDate(b[f])) throw new HttpError(400, `${f} YYYY-AA-GG olmalı`);
}

async function assertSeat(env: Env, c: Ctx) {
  const r = await env.DB.prepare(
    `SELECT s.seat_limit, (SELECT COUNT(*) FROM employees e WHERE e.tenant_id = ? AND e.status = 'active') AS n
     FROM subscriptions s WHERE s.tenant_id = ?`
  )
    .bind(c.tid, c.tid)
    .first<{ seat_limit: number; n: number }>();
  if (r && r.n >= r.seat_limit) {
    throw new HttpError(402, `Paketinizdeki ${r.seat_limit} çalışan sınırına ulaştınız. Paketinizi yükseltin.`);
  }
}

async function createInvite(env: Env, c: Ctx, employeeId: string, role: Role) {
  const code = generateInviteCode();
  const expires_at = Math.floor(Date.now() / 1000) + INVITE_TTL_S;
  await env.DB.batch([
    // Eski kullanılmamış kodlar geçersiz olur
    env.DB.prepare(`UPDATE invites SET used_at = unixepoch() WHERE employee_id = ? AND used_at IS NULL`).bind(employeeId),
    env.DB.prepare(
      `INSERT INTO invites (id, tenant_id, employee_id, code_hash, role, expires_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(crypto.randomUUID(), c.tid, employeeId, await hashInviteCode(code), role, expires_at, c.uid),
  ]);
  await audit(env, c, 'invite', 'employee', employeeId, { role });
  const emp = await env.DB.prepare(`SELECT first_name FROM employees WHERE id = ?`).bind(employeeId).first<{ first_name: string }>();
  return {
    code,
    expires_at,
    share_text:
      `Merhaba ${emp?.first_name ?? ''}, ${c.tenant_name} adına Rita uygulamasına davet edildin.\n` +
      `1) Uygulamayı App Store / Google Play'den indir\n2) "Aktivasyon kodum var" seçeneğine dokun\n` +
      `3) Kodun: ${code} (7 gün geçerli)`,
  };
}

export async function employeeRoutes(request: Request, env: Env, path: string): Promise<Response> {
  const c = await authenticate(request, env);
  const url = new URL(request.url);
  let p: Record<string, string> | null;

  if (path === '/employees' && request.method === 'GET') {
    const status = url.searchParams.get('status') ?? 'active';
    const q = url.searchParams.get('q')?.trim();
    const dept = url.searchParams.get('department_id');
    const where = ['e.tenant_id = ?'];
    const args: unknown[] = [c.tid];
    if (status !== 'all') { where.push('e.status = ?'); args.push(status); }
    if (dept) { where.push('e.department_id = ?'); args.push(dept); }
    const cols = isHR(c)
      ? `${PUBLIC_COLS}, e.phone, e.hire_date, e.birth_date, e.employment_type, e.work_mode, e.workplace_id, u.role, u.id IS NOT NULL AS has_account,
         EXISTS (SELECT 1 FROM invites i WHERE i.employee_id = e.id AND i.used_at IS NULL AND i.expires_at > unixepoch()) AS invite_pending`
      : PUBLIC_COLS;
    const { results } = await env.DB.prepare(
      `SELECT ${cols} FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN users u ON u.employee_id = e.id
       WHERE ${where.join(' AND ')} ORDER BY e.first_name, e.last_name`
    )
      .bind(...args)
      .all<Record<string, any>>();
    // SQLite LIKE Türkçe harfleri (ş/ı/ğ…) ayırt edemediği için arama burada yapılır.
    return json(q ? results.filter((r) => matchesQuery(q, [r.first_name, r.last_name, r.email, r.title, r.department_name])) : results);
  }

  if (path === '/employees' && request.method === 'POST') {
    requirePerm(c, 'employees');
    const b = await readJson<Record<string, any>>(request);
    if (!isHR(c)) {
      // Müdür yalnızca kendi ekibine, yalnızca "çalışan" rolüyle ekler.
      if (b.role !== undefined && b.role !== 'employee') throw new HttpError(403, 'Müdürler yalnızca çalışan rolüyle ekleyebilir');
      b.manager_id = c.eid;
    }
    requireFields(b, ['first_name', 'last_name']);
    await assertRefs(env, c.tid, b);
    await assertSeat(env, c);
    if (b.role !== undefined && !ROLES.includes(b.role)) throw new HttpError(400, 'Geçersiz rol');
    if (b.role === 'admin' && c.role !== 'admin') throw new HttpError(403, 'Yalnızca yönetici admin atayabilir');
    const id = crypto.randomUUID();
    const cols = FIELDS.filter((f) => b[f] !== undefined && b[f] !== '');
    await env.DB.prepare(
      `INSERT INTO employees (id, tenant_id, ${cols.join(', ')}) VALUES (?, ?, ${cols.map(() => '?').join(', ')})`
    )
      .bind(id, c.tid, ...cols.map((f) => (f === 'email' ? String(b[f]).trim().toLowerCase() : b[f])))
      .run();
    await audit(env, c, 'create', 'employee', id, b);
    // Varsayılan: uygulama hesabı için aktivasyon kodu üret (yönetici kodu çalışana iletir)
    const invite = b.invite === false ? null : await createInvite(env, c, id, b.role ?? 'employee');
    return json({ id, invite }, 201);
  }

  // Aktivasyon kodu (ilk giriş) / parola sıfırlama kodu üret
  if ((p = match('/employees/:id/invite', path)) && request.method === 'POST') {
    await requireEmployeeManage(c, env, p.id);
    const b = await readJson<Record<string, any>>(request).catch(() => ({}) as Record<string, any>);
    if (!isHR(c) && b.role !== undefined && b.role !== 'employee') throw new HttpError(403, 'Müdürler yalnızca çalışan rolü verebilir');
    const emp = await env.DB.prepare(`SELECT status FROM employees WHERE id = ? AND tenant_id = ?`)
      .bind(p.id, c.tid)
      .first<{ status: string }>();
    if (!emp) throw new HttpError(404, 'Çalışan bulunamadı');
    if (emp.status !== 'active') throw new HttpError(409, 'Pasif çalışana kod üretilemez');
    if (b.role !== undefined && !ROLES.includes(b.role)) throw new HttpError(400, 'Geçersiz rol');
    if (b.role === 'admin' && c.role !== 'admin') throw new HttpError(403, 'Yalnızca yönetici admin atayabilir');
    const inv = await createInvite(env, c, p.id, b.role ?? 'employee');
    if (b.send_email !== true) return json(inv, 201);
    // Kod üretildi; e-posta gitmese de kod geçerli kalır ve ekranda gösterilir
    const to = await env.DB.prepare(
      `SELECT e.first_name, COALESCE(u.email, e.email) AS email, u.id AS uid
       FROM employees e LEFT JOIN users u ON u.employee_id = e.id WHERE e.id = ? AND e.tenant_id = ?`
    ).bind(p.id, c.tid).first<{ first_name: string; email: string | null; uid: string | null }>();
    try {
      if (!to?.email) throw new HttpError(422, 'Çalışanın kayıtlı e-posta adresi yok');
      const m = inviteEmail({ firstName: to.first_name, company: c.tenant_name, code: inv.code, reset: !!to.uid, days: Math.round(INVITE_TTL_S / 86400) });
      await sendEmail(env, { to: to.email, ...m, fromName: `${c.tenant_name} · Rita` });
      await audit(env, c, 'invite_email', 'employee', p.id, {});
      return json({ ...inv, emailed_to: to.email }, 201);
    } catch (x) {
      return json({ ...inv, email_error: x instanceof HttpError ? x.message : 'E-posta gönderilemedi' }, 201);
    }
  }

  if ((p = match('/employees/:id', path)) && request.method === 'GET') {
    if (!(await canSeeEmployee(c, env, p.id))) throw new HttpError(403, 'Bu çalışanı görme yetkiniz yok');
    const row = await env.DB.prepare(
      `SELECT e.*, d.name AS department_name, w.name AS workplace_name,
              m.first_name || ' ' || m.last_name AS manager_name, u.role, u.email AS login_email
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN workplaces w ON w.id = e.workplace_id
       LEFT JOIN employees m ON m.id = e.manager_id
       LEFT JOIN users u ON u.employee_id = e.id
       WHERE e.id = ? AND e.tenant_id = ?`
    )
      .bind(p.id, c.tid)
      .first();
    if (!row) throw new HttpError(404, 'Çalışan bulunamadı');
    return json(row);
  }

  if ((p = match('/employees/:id', path)) && request.method === 'PUT') {
    await requireEmployeeManage(c, env, p.id);
    const b = await readJson<Record<string, any>>(request);
    if (!isHR(c)) {
      // Müdür ekibinden birini başka birine bağlayamaz, rol veremez.
      if (b.role !== undefined) throw new HttpError(403, 'Rol değişikliği için İK yetkisi gerekli');
      if (b.manager_id !== undefined && b.manager_id !== c.eid) throw new HttpError(403, 'Çalışanı başka bir yöneticiye bağlamak için İK yetkisi gerekli');
    }
    await assertRefs(env, c.tid, b);
    if (b.manager_id === p.id) throw new HttpError(400, 'Çalışan kendi yöneticisi olamaz');
    const cols = FIELDS.filter((f) => b[f] !== undefined);
    const stmts = [];
    if (cols.length) {
      stmts.push(
        env.DB.prepare(
          `UPDATE employees SET ${cols.map((f) => `${f} = ?`).join(', ')}, updated_at = unixepoch()
           WHERE id = ? AND tenant_id = ?`
        ).bind(...cols.map((f) => b[f]), p.id, c.tid)
      );
    }
    if (b.role !== undefined) {
      if (!ROLES.includes(b.role)) throw new HttpError(400, 'Geçersiz rol');
      if ((b.role === 'admin' || p.id === c.eid) && c.role !== 'admin') throw new HttpError(403, 'Rol değişikliği için yönetici yetkisi gerekli');
      stmts.push(env.DB.prepare('UPDATE users SET role = ? WHERE employee_id = ? AND tenant_id = ?').bind(b.role, p.id, c.tid));
    }
    if (!stmts.length) throw new HttpError(400, 'Güncellenecek alan yok');
    await env.DB.batch(stmts);
    await audit(env, c, 'update', 'employee', p.id, b);
    return json({ ok: true });
  }

  // İşten çıkış: çalışan pasife alınır, girişi kapanır, cihazları iptal edilir.
  if ((p = match('/employees/:id/terminate', path)) && request.method === 'POST') {
    requireRole(c, 'admin', 'hr');
    if (p.id === c.eid) throw new HttpError(400, 'Kendi hesabınızı pasife alamazsınız');
    const b = await readJson<Record<string, string>>(request);
    requireFields(b, ['date']);
    if (!isDate(b.date)) throw new HttpError(400, 'date YYYY-AA-GG olmalı');
    const res = await env.DB.batch([
      env.DB.prepare(
        `UPDATE employees SET status = 'passive', termination_date = ?, termination_reason = ?, updated_at = unixepoch()
         WHERE id = ? AND tenant_id = ?`
      ).bind(b.date, b.reason ?? null, p.id, c.tid),
      env.DB.prepare(`UPDATE users SET active = 0 WHERE employee_id = ? AND tenant_id = ?`).bind(p.id, c.tid),
      env.DB.prepare(`UPDATE devices SET status = 'revoked' WHERE employee_id = ? AND tenant_id = ?`).bind(p.id, c.tid),
      env.DB.prepare(`DELETE FROM push_tokens WHERE employee_id = ? AND tenant_id = ?`).bind(p.id, c.tid),
      env.DB.prepare(`UPDATE invites SET used_at = unixepoch() WHERE employee_id = ? AND used_at IS NULL`).bind(p.id),
    ]);
    if (!res[0].meta.changes) throw new HttpError(404, 'Çalışan bulunamadı');
    await audit(env, c, 'terminate', 'employee', p.id, b);
    return json({ ok: true });
  }

  throw new HttpError(404, 'Bulunamadı');
}

// İK her çalışanı düzenler; müdür yalnızca "manager.employees" açıksa ve yalnızca kendi ekibini.
async function requireEmployeeManage(c: Ctx, env: Env, employeeId: string): Promise<void> {
  requirePerm(c, 'employees');
  if (isHR(c)) return;
  if (!(await isInTeam(c, env, employeeId))) throw new HttpError(403, 'Yalnızca kendi ekibinizi düzenleyebilirsiniz');
}
