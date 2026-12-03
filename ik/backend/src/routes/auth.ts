import type { Env } from '../index.ts';
import { clientIp } from '../lib/context.ts';
import { HttpError, json, readJson, requireFields } from '../lib/http.ts';
import { hashInviteCode } from '../lib/invite.ts';
import { signJWT, type Role } from '../lib/jwt.ts';
import { generateSalt, hashPassword, timingSafeEqual, validatePassword } from '../lib/password.ts';
import { TRIAL_DAYS, PLANS } from '../lib/plans.ts';
import { rateLimit } from '../lib/ratelimit.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface InviteRow {
  id: string; tenant_id: string; employee_id: string; role: Role; expires_at: number; used_at: number | null;
  first_name: string; last_name: string; email: string | null; company: string; emp_status: string; tenant_status: string;
  user_id: string | null; user_email: string | null;
}

async function findInvite(env: Env, code: string): Promise<InviteRow> {
  const row = await env.DB.prepare(
    `SELECT i.id, i.tenant_id, i.employee_id, i.role, i.expires_at, i.used_at,
            e.first_name, e.last_name, e.email, e.status AS emp_status, t.name AS company, t.status AS tenant_status,
            u.id AS user_id, u.email AS user_email
     FROM invites i
     JOIN employees e ON e.id = i.employee_id
     JOIN tenants t ON t.id = i.tenant_id
     LEFT JOIN users u ON u.employee_id = i.employee_id
     WHERE i.code_hash = ?`
  )
    .bind(await hashInviteCode(code))
    .first<InviteRow>();
  const now = Math.floor(Date.now() / 1000);
  if (!row || row.used_at || row.expires_at < now || row.emp_status !== 'active' || row.tenant_status !== 'active') {
    throw new HttpError(400, 'Kod geçersiz veya süresi dolmuş. Yöneticinizden yeni kod isteyin.');
  }
  return row;
}

export async function authRoutes(request: Request, env: Env, path: string): Promise<Response> {
  const ip = clientIp(request) ?? 'unknown';

  // Yeni şirket + ilk yönetici hesabı + 30 günlük deneme
  if (path === '/auth/setup' && request.method === 'POST') {
    await rateLimit(env, `setup:${ip}`, 5, 3600);
    const b = await readJson<Record<string, string>>(request);
    requireFields(b, ['company_name', 'first_name', 'last_name', 'email', 'password']);
    const pwErr = validatePassword(b.password);
    if (pwErr) throw new HttpError(400, pwErr);
    const email = b.email.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Geçerli bir e-posta girin');
    if (b.accept_terms !== 'true' && (b as any).accept_terms !== true) {
      throw new HttpError(400, 'Kullanım koşullarını ve gizlilik politikasını onaylamanız gerekiyor');
    }
    const exists = await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first();
    if (exists) throw new HttpError(409, 'Bu e-posta zaten kayıtlı');

    const tid = crypto.randomUUID();
    const eid = crypto.randomUUID();
    const uid = crypto.randomUUID();
    const salt = generateSalt();
    const hash = await hashPassword(b.password, salt);
    const now = Math.floor(Date.now() / 1000);
    await env.DB.batch([
      env.DB.prepare('INSERT INTO tenants (id, name) VALUES (?, ?)').bind(tid, b.company_name.trim()),
      env.DB.prepare(
        `INSERT INTO subscriptions (tenant_id, plan, status, seat_limit, trial_ends_at, provider) VALUES (?, 'trial', 'trialing', ?, ?, 'manual')`
      ).bind(tid, PLANS.trial.seat_limit, now + TRIAL_DAYS * 86400),
      env.DB.prepare(
        `INSERT INTO employees (id, tenant_id, first_name, last_name, email, phone, title, hire_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, date('now'))`
      ).bind(eid, tid, b.first_name.trim(), b.last_name.trim(), email, b.phone ?? null, b.title ?? null),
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
    const email = String(b.email).trim().toLowerCase();
    await rateLimit(env, `login:ip:${ip}`, 30, 900);
    await rateLimit(env, `login:email:${email}`, 10, 900);
    const row = await env.DB.prepare(
      `SELECT u.id, u.tenant_id, u.employee_id, u.password_hash, u.salt, u.role, u.active, e.status, t.status AS tenant_status
       FROM users u JOIN employees e ON e.id = u.employee_id JOIN tenants t ON t.id = u.tenant_id WHERE u.email = ?`
    )
      .bind(email)
      .first<{
        id: string; tenant_id: string; employee_id: string; password_hash: string;
        salt: string; role: Role; active: number; status: string; tenant_status: string;
      }>();
    // Kullanıcı yoksa da hash hesapla: yanıt süresinden e-posta varlığı anlaşılmasın.
    const candidate = await hashPassword(String(b.password), row?.salt ?? generateSalt());
    if (!row || !timingSafeEqual(candidate, row.password_hash)) throw new HttpError(401, 'E-posta veya parola hatalı');
    if (!row.active || row.status !== 'active' || row.tenant_status !== 'active') {
      throw new HttpError(403, 'Hesabınız etkin değil');
    }
    const token = await signJWT(
      { uid: row.id, tid: row.tenant_id, eid: row.employee_id, role: row.role },
      env.JWT_SECRET
    );
    return json({ token });
  }

  // Kodu doğrula, kime ait olduğunu göster (çalışan "evet, benim" desin)
  if (path === '/auth/invite-info' && request.method === 'POST') {
    await rateLimit(env, `invite:ip:${ip}`, 20, 900);
    const b = await readJson<Record<string, string>>(request);
    requireFields(b, ['code']);
    const inv = await findInvite(env, b.code);
    return json({
      company: inv.company,
      first_name: inv.first_name,
      last_name: inv.last_name,
      email: inv.user_email ?? inv.email,
      is_reset: !!inv.user_id,
    });
  }

  // Aktivasyon: hesap aç (ilk kez) veya parola sıfırla (hesap varsa)
  if (path === '/auth/accept-invite' && request.method === 'POST') {
    await rateLimit(env, `invite:ip:${ip}`, 20, 900);
    const b = await readJson<Record<string, string>>(request);
    requireFields(b, ['code', 'password']);
    const pwErr = validatePassword(b.password);
    if (pwErr) throw new HttpError(400, pwErr);
    const inv = await findInvite(env, b.code);
    const salt = generateSalt();
    const hash = await hashPassword(b.password, salt);
    let uid = inv.user_id;
    let role: Role = inv.role;
    const stmts = [env.DB.prepare('UPDATE invites SET used_at = unixepoch() WHERE id = ? AND used_at IS NULL').bind(inv.id)];
    if (uid) {
      const u = await env.DB.prepare('SELECT role FROM users WHERE id = ?').bind(uid).first<{ role: Role }>();
      role = u!.role;
      stmts.push(env.DB.prepare('UPDATE users SET password_hash = ?, salt = ?, active = 1 WHERE id = ?').bind(hash, salt, uid));
    } else {
      const email = String(b.email ?? inv.email ?? '').trim().toLowerCase();
      if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Geçerli bir e-posta girin');
      if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first()) {
        throw new HttpError(409, 'Bu e-posta ile bir hesap zaten var');
      }
      uid = crypto.randomUUID();
      stmts.push(
        env.DB.prepare(
          `INSERT INTO users (id, tenant_id, employee_id, email, password_hash, salt, role) VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).bind(uid, inv.tenant_id, inv.employee_id, email, hash, salt, role),
        env.DB.prepare(`UPDATE employees SET email = COALESCE(email, ?) WHERE id = ?`).bind(email, inv.employee_id)
      );
    }
    const res = await env.DB.batch(stmts);
    if (!res[0].meta.changes) throw new HttpError(409, 'Kod zaten kullanıldı');
    const token = await signJWT({ uid, tid: inv.tenant_id, eid: inv.employee_id, role }, env.JWT_SECRET);
    return json({ token });
  }

  throw new HttpError(404, 'Bulunamadı');
}
