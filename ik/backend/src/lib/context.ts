import type { Env } from '../index.ts';
import { HttpError } from './http.ts';
import { verifyJWT, type Claims, type Role } from './jwt.ts';
import { subscriptionUsable } from './plans.ts';
import { parsePermissions, type Permissions } from './permissions.ts';

// Abonelik bitse de çalışabilen yazma uçları (ödeme/destek/hesap işlemleri)
const ALWAYS_WRITABLE = ['/me/password', '/me/consent', '/me/push-token', '/me/delete', '/tenant/delete'];

export interface Ctx extends Claims {
  email: string;
  tenant_name: string;
  subscription_ok: boolean;
  perms: Permissions;
}

export async function authenticate(request: Request, env: Env): Promise<Ctx> {
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Oturum gerekli');
  let claims: Claims;
  try {
    claims = await verifyJWT(token, env.JWT_SECRET);
  } catch {
    throw new HttpError(401, 'Oturum geçersiz veya süresi dolmuş');
  }
  // Rapor indirme bağlantısı için üretilen kısa ömürlü anahtar oturum yerine kullanılamaz
  if ((claims as Claims & { scope?: string }).scope) throw new HttpError(401, 'Oturum geçersiz veya süresi dolmuş');
  const { row, ctx } = await contextFor(env, claims);
  const subscription_ok = ctx.subscription_ok;
  const path = new URL(request.url).pathname;
  if (!subscription_ok && request.method !== 'GET' && !ALWAYS_WRITABLE.includes(path) && !path.startsWith('/platform/')) {
    throw new HttpError(
      402,
      row.role === 'admin' || row.role === 'hr'
        ? 'Aboneliğiniz sona erdi. Devam etmek için paketinizi yenileyin.'
        : 'Şirketinizin aboneliği sona erdi. Lütfen yöneticinize başvurun.'
    );
  }
  return ctx;
}

/** Doğrulanmış anahtardan güncel bağlam: rol, yetkiler ve abonelik DB'den okunur; pasif hesap reddedilir. */
export async function contextFor(env: Env, claims: Claims): Promise<{ row: any; ctx: Ctx }> {
  // Pasife alınan kullanıcı/çalışan anında erişimini kaybeder; rol de DB'den güncel okunur.
  const row = await env.DB.prepare(
    `SELECT u.role, u.active, u.email, e.status, t.status AS tenant_status, t.name AS tenant_name, t.permissions,
            s.plan, s.status AS sub_status, s.seat_limit, s.trial_ends_at, s.current_period_end
     FROM users u
     JOIN employees e ON e.id = u.employee_id
     JOIN tenants t ON t.id = u.tenant_id
     LEFT JOIN subscriptions s ON s.tenant_id = u.tenant_id
     WHERE u.id = ? AND u.tenant_id = ?`
  )
    .bind(claims.uid, claims.tid)
    .first<any>();
  if (!row || !row.active || row.status !== 'active' || row.tenant_status !== 'active') {
    throw new HttpError(401, 'Hesap etkin değil');
  }
  const subscription_ok = subscriptionUsable(
    row.plan ? { plan: row.plan, status: row.sub_status, seat_limit: row.seat_limit, trial_ends_at: row.trial_ends_at, current_period_end: row.current_period_end } : null,
    Math.floor(Date.now() / 1000)
  );
  const { scope: _s, month: _m, kind: _k, sensitive: _x, ...base } = claims as any;
  return { row, ctx: { ...base, role: row.role, email: row.email, tenant_name: row.tenant_name, subscription_ok, perms: parsePermissions(row.permissions) } };
}

export function requireRole(c: Claims, ...roles: Role[]): void {
  if (!roles.includes(c.role)) throw new HttpError(403, 'Bu işlem için yetkiniz yok');
}

export const isHR = (c: Claims) => c.role === 'admin' || c.role === 'hr';

/** Müdür için: çalışan doğrudan ona bağlı mı? (kendisi hariç) */
export async function isInTeam(c: Claims, env: Env, employeeId: string): Promise<boolean> {
  if (employeeId === c.eid) return false;
  const r = await env.DB.prepare('SELECT 1 FROM employees WHERE id = ? AND tenant_id = ? AND manager_id = ?')
    .bind(employeeId, c.tid, c.eid).first();
  return !!r;
}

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
