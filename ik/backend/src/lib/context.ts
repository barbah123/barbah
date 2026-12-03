import type { Env } from '../index.ts';
import { HttpError } from './http.ts';
import { verifyJWT, type Claims, type Role } from './jwt.ts';

export async function authenticate(request: Request, env: Env): Promise<Claims> {
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Oturum gerekli');
  let claims: Claims;
  try {
    claims = await verifyJWT(token, env.JWT_SECRET);
  } catch {
    throw new HttpError(401, 'Oturum geçersiz veya süresi dolmuş');
  }
  // Pasife alınan kullanıcı/çalışan anında erişimini kaybeder; rol de DB'den güncel okunur.
  const row = await env.DB.prepare(
    `SELECT u.role, u.active, e.status FROM users u JOIN employees e ON e.id = u.employee_id
     WHERE u.id = ? AND u.tenant_id = ?`
  )
    .bind(claims.uid, claims.tid)
    .first<{ role: Role; active: number; status: string }>();
  if (!row || !row.active || row.status !== 'active') throw new HttpError(401, 'Hesap etkin değil');
  return { ...claims, role: row.role };
}

export function requireRole(c: Claims, ...roles: Role[]): void {
  if (!roles.includes(c.role)) throw new HttpError(403, 'Bu işlem için yetkiniz yok');
}

export const isHR = (c: Claims) => c.role === 'admin' || c.role === 'hr';

// Yöneticinin görebileceği çalışanlar: kendisine doğrudan bağlı olanlar (+ kendisi).
export async function visibleEmployeeIds(c: Claims, env: Env): Promise<string[] | 'all'> {
  if (isHR(c)) return 'all';
  if (c.role === 'manager') {
    const { results } = await env.DB.prepare(
      `SELECT id FROM employees WHERE tenant_id = ? AND manager_id = ?`
    )
      .bind(c.tid, c.eid)
      .all<{ id: string }>();
    return [c.eid, ...results.map((r) => r.id)];
  }
  return [c.eid];
}

export async function canSeeEmployee(c: Claims, env: Env, employeeId: string): Promise<boolean> {
  const v = await visibleEmployeeIds(c, env);
  return v === 'all' || v.includes(employeeId);
}

export async function audit(
  env: Env,
  c: Claims,
  action: string,
  entity: string,
  entityId: string | null,
  data?: unknown
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO audit_log (id, tenant_id, user_id, action, entity, entity_id, data) VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(crypto.randomUUID(), c.tid, c.uid, action, entity, entityId, data === undefined ? null : JSON.stringify(data))
    .run();
}

export function clientIp(request: Request): string | null {
  return request.headers.get('CF-Connecting-IP');
}
