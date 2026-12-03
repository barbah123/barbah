import type { Env } from '../index.ts';
import { audit, authenticate, isHR, visibleEmployeeIds } from '../lib/context.ts';
import { can, requirePerm } from '../lib/permissions.ts';
import { HttpError, json, match, readJson, requireFields } from '../lib/http.ts';
import { approversOf, notifyEmployees } from '../lib/push.ts';

export async function deviceRoutes(request: Request, env: Env, path: string, ctx: ExecutionContext): Promise<Response> {
  const c = await authenticate(request, env);
  const url = new URL(request.url);
  let p: Record<string, string> | null;

  // Uygulama her açılışta cihazını bildirir. Çalışanın İLK cihazı otomatik onaylanır;
  // sonraki (yeni telefon / başkasının telefonu) cihazlar yönetici onayı bekler.
  if (path === '/devices/register' && request.method === 'POST') {
    const b = await readJson<Record<string, string>>(request);
    requireFields(b, ['device_uid']);
    const uid = String(b.device_uid).slice(0, 100);
    const existing = await env.DB.prepare(
      `SELECT id, employee_id, status FROM devices WHERE tenant_id = ? AND device_uid = ?`
    )
      .bind(c.tid, uid)
      .first<{ id: string; employee_id: string; status: string }>();
    if (existing) {
      if (existing.employee_id !== c.eid) {
        // Aynı telefon başka bir çalışanın hesabında kayıtlı → arkadaş adına giriş-çıkış şüphesi
        return json({ status: 'conflict', message: 'Bu cihaz başka bir çalışana kayıtlı. İK ile görüşün.' }, 409);
      }
      return json({ id: existing.id, status: existing.status });
    }
    const approved = await env.DB.prepare(
      `SELECT 1 FROM devices WHERE employee_id = ? AND status = 'approved' LIMIT 1`
    )
      .bind(c.eid)
      .first();
    const status = approved ? 'pending' : 'approved';
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO devices (id, tenant_id, employee_id, device_uid, platform, model, status, approved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(id, c.tid, c.eid, uid, b.platform ?? null, b.model ?? null, status, status === 'approved' ? Math.floor(Date.now() / 1000) : null)
      .run();
    if (status === 'pending') {
      ctx.waitUntil(
        approversOf(env, c.tid, c.eid, 'devices')
          .then((ids) => notifyEmployees(env, c.tid, ids, {
            title: 'Yeni cihaz onayı',
            body: 'Bir çalışan yeni telefonundan giriş yapmak istiyor.',
            data: { screen: 'Review' },
          }))
          .catch((e) => console.error(e))
      );
    }
    return json({ id, status }, 201);
  }

  if (path === '/devices' && request.method === 'GET') {
    const status = url.searchParams.get('status');
    // Cihaz onay yetkisi kapalı müdür yalnızca kendi cihazlarını görür
    const visible = c.role === 'manager' && !can(c, 'devices') ? [c.eid] : await visibleEmployeeIds(c, env);
    const where = ['d.tenant_id = ?'];
    const args: unknown[] = [c.tid];
    if (status) { where.push('d.status = ?'); args.push(status); }
    if (visible !== 'all') { where.push(`d.employee_id IN (${visible.map(() => '?').join(',')})`); args.push(...visible); }
    const { results } = await env.DB.prepare(
      `SELECT d.id, d.employee_id, d.platform, d.model, d.status, d.created_at, d.approved_at,
              e.first_name || ' ' || e.last_name AS employee_name
       FROM devices d JOIN employees e ON e.id = d.employee_id
       WHERE ${where.join(' AND ')} ORDER BY d.created_at DESC LIMIT 200`
    )
      .bind(...args)
      .all();
    return json(results);
  }

  if ((p = match('/devices/:id/:action', path)) && request.method === 'POST' && ['approve', 'revoke'].includes(p.action)) {
    const dev = await env.DB.prepare(`SELECT employee_id FROM devices WHERE id = ? AND tenant_id = ?`)
      .bind(p.id, c.tid)
      .first<{ employee_id: string }>();
    if (!dev) throw new HttpError(404, 'Cihaz bulunamadı');
    const visible = await visibleEmployeeIds(c, env);
    const allowed = isHR(c) || (c.role === 'manager' && can(c, 'devices') && visible !== 'all' && visible.includes(dev.employee_id) && dev.employee_id !== c.eid);
    if (!allowed) throw new HttpError(403, 'Bu işlem için yetkiniz yok');
    const stmts = [];
    if (p.action === 'approve') {
      // Bir çalışanın tek aktif cihazı olur: yenisi onaylanınca eskiler iptal edilir.
      stmts.push(
        env.DB.prepare(`UPDATE devices SET status = 'revoked' WHERE employee_id = ? AND id != ? AND status = 'approved'`)
          .bind(dev.employee_id, p.id),
        env.DB.prepare(`UPDATE devices SET status = 'approved', approved_by = ?, approved_at = unixepoch() WHERE id = ?`)
          .bind(c.uid, p.id)
      );
    } else {
      stmts.push(env.DB.prepare(`UPDATE devices SET status = 'revoked' WHERE id = ?`).bind(p.id));
    }
    await env.DB.batch(stmts);
    await audit(env, c, p.action, 'device', p.id);
    return json({ ok: true });
  }

  throw new HttpError(404, 'Bulunamadı');
}
