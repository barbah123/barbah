import type { Env } from '../index.ts';
import { authenticate, clientIp } from '../lib/context.ts';
import { HttpError, json, readJson, requireFields } from '../lib/http.ts';
import { generateSalt, hashPassword, timingSafeEqual, validatePassword } from '../lib/password.ts';

export async function meRoutes(request: Request, env: Env, path: string): Promise<Response> {
  const c = await authenticate(request, env);

  if (path === '/me' && request.method === 'GET') {
    const me = await env.DB.prepare(
      `SELECT e.id, e.first_name, e.last_name, e.email, e.title, e.hire_date, e.workplace_id,
              d.name AS department_name, w.name AS workplace_name, t.name AS company_name, t.timezone
       FROM employees e
       JOIN tenants t ON t.id = e.tenant_id
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN workplaces w ON w.id = e.workplace_id
       WHERE e.id = ? AND e.tenant_id = ?`
    )
      .bind(c.eid, c.tid)
      .first();
    return json({ ...me, role: c.role, user_id: c.uid });
  }

  // Uygulamanın sunucuya hangi genel IP'den geldiğini gösterir (işyeri IP'si tanımlarken).
  if (path === '/me/network' && request.method === 'GET') {
    return json({ ip: clientIp(request) });
  }

  if (path === '/me/password' && request.method === 'PUT') {
    const b = await readJson<Record<string, string>>(request);
    requireFields(b, ['current_password', 'new_password']);
    const pwErr = validatePassword(b.new_password);
    if (pwErr) throw new HttpError(400, pwErr);
    const row = await env.DB.prepare('SELECT password_hash, salt FROM users WHERE id = ?')
      .bind(c.uid)
      .first<{ password_hash: string; salt: string }>();
    if (!row || !timingSafeEqual(await hashPassword(b.current_password, row.salt), row.password_hash)) {
      throw new HttpError(400, 'Mevcut parola hatalı');
    }
    const salt = generateSalt();
    await env.DB.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?')
      .bind(await hashPassword(b.new_password, salt), salt, c.uid)
      .run();
    return json({ ok: true });
  }

  throw new HttpError(404, 'Bulunamadı');
}
