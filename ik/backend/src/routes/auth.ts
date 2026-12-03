import type { Env } from '../index.ts';
import { HttpError, json, readJson, requireFields } from '../lib/http.ts';
import { signJWT, type Role } from '../lib/jwt.ts';
import { generateSalt, hashPassword, timingSafeEqual, validatePassword } from '../lib/password.ts';

export async function authRoutes(request: Request, env: Env, path: string): Promise<Response> {
  // Yeni şirket + ilk yönetici hesabı
  if (path === '/auth/setup' && request.method === 'POST') {
    const b = await readJson<Record<string, string>>(request);
    requireFields(b, ['company_name', 'first_name', 'last_name', 'email', 'password']);
    const pwErr = validatePassword(b.password);
    if (pwErr) throw new HttpError(400, pwErr);
    const email = b.email.trim().toLowerCase();

    const exists = await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first();
    if (exists) throw new HttpError(409, 'Bu e-posta zaten kayıtlı');

    const tid = crypto.randomUUID();
    const eid = crypto.randomUUID();
    const uid = crypto.randomUUID();
    const salt = generateSalt();
    const hash = await hashPassword(b.password, salt);
    await env.DB.batch([
      env.DB.prepare('INSERT INTO tenants (id, name) VALUES (?, ?)').bind(tid, b.company_name.trim()),
      env.DB.prepare(
        `INSERT INTO employees (id, tenant_id, first_name, last_name, email, title, hire_date)
         VALUES (?, ?, ?, ?, ?, ?, date('now'))`
      ).bind(eid, tid, b.first_name.trim(), b.last_name.trim(), email, b.title ?? null),
      env.DB.prepare(
        `INSERT INTO users (id, tenant_id, employee_id, email, password_hash, salt, role) VALUES (?, ?, ?, ?, ?, ?, 'admin')`
      ).bind(uid, tid, eid, email, hash, salt),
    ]);
    const token = await signJWT({ uid, tid, eid, role: 'admin' }, env.JWT_SECRET);
    return json({ token }, 201);
  }

  if (path === '/auth/login' && request.method === 'POST') {
    const b = await readJson<Record<string, string>>(request);
    requireFields(b, ['email', 'password']);
    const row = await env.DB.prepare(
      `SELECT u.id, u.tenant_id, u.employee_id, u.password_hash, u.salt, u.role, u.active, e.status
       FROM users u JOIN employees e ON e.id = u.employee_id WHERE u.email = ?`
    )
      .bind(String(b.email).trim().toLowerCase())
      .first<{
        id: string; tenant_id: string; employee_id: string; password_hash: string;
        salt: string; role: Role; active: number; status: string;
      }>();
    // Kullanıcı yoksa da hash hesapla: yanıt süresinden e-posta varlığı anlaşılmasın.
    const candidate = await hashPassword(String(b.password), row?.salt ?? generateSalt());
    if (!row || !timingSafeEqual(candidate, row.password_hash)) throw new HttpError(401, 'E-posta veya parola hatalı');
    if (!row.active || row.status !== 'active') throw new HttpError(403, 'Hesabınız etkin değil');
    const token = await signJWT(
      { uid: row.id, tid: row.tenant_id, eid: row.employee_id, role: row.role },
      env.JWT_SECRET
    );
    return json({ token });
  }

  throw new HttpError(404, 'Bulunamadı');
}
