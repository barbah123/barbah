import type { Env } from '../index.ts';
import { audit, authenticate, requireRole } from '../lib/context.ts';
import { HttpError, json, match, readJson, requireFields } from '../lib/http.ts';

export async function departmentRoutes(request: Request, env: Env, path: string): Promise<Response> {
  const c = await authenticate(request, env);
  let p: Record<string, string> | null;

  if (path === '/departments' && request.method === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT d.*, (SELECT COUNT(*) FROM employees e WHERE e.department_id = d.id AND e.status = 'active') AS employee_count
       FROM departments d WHERE d.tenant_id = ? ORDER BY d.name`
    )
      .bind(c.tid)
      .all();
    return json(results);
  }

  if (path === '/departments' && request.method === 'POST') {
    requireRole(c, 'admin', 'hr');
    const b = await readJson<Record<string, string>>(request);
    requireFields(b, ['name']);
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO departments (id, tenant_id, name, parent_id, manager_employee_id) VALUES (?, ?, ?, ?, ?)`
    )
      .bind(id, c.tid, b.name.trim(), b.parent_id ?? null, b.manager_employee_id ?? null)
      .run();
    await audit(env, c, 'create', 'department', id, b);
    return json({ id }, 201);
  }

  if ((p = match('/departments/:id', path)) && request.method === 'PUT') {
    requireRole(c, 'admin', 'hr');
    const b = await readJson<Record<string, string>>(request);
    requireFields(b, ['name']);
    const r = await env.DB.prepare(
      `UPDATE departments SET name = ?, parent_id = ?, manager_employee_id = ? WHERE id = ? AND tenant_id = ?`
    )
      .bind(b.name.trim(), b.parent_id ?? null, b.manager_employee_id ?? null, p.id, c.tid)
      .run();
    if (!r.meta.changes) throw new HttpError(404, 'Birim bulunamadı');
    await audit(env, c, 'update', 'department', p.id, b);
    return json({ ok: true });
  }

  if ((p = match('/departments/:id', path)) && request.method === 'DELETE') {
    requireRole(c, 'admin', 'hr');
    const used = await env.DB.prepare(`SELECT 1 FROM employees WHERE department_id = ? AND tenant_id = ? LIMIT 1`)
      .bind(p.id, c.tid)
      .first();
    if (used) throw new HttpError(409, 'Bu birimde çalışan var; önce çalışanları taşıyın');
    await env.DB.prepare(`DELETE FROM departments WHERE id = ? AND tenant_id = ?`).bind(p.id, c.tid).run();
    await audit(env, c, 'delete', 'department', p.id);
    return json({ ok: true });
  }

  throw new HttpError(404, 'Bulunamadı');
}
