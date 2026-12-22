import { deleteDocs } from '../lib/docs.ts';
import type { Env } from '../index.ts';
import { audit, authenticate, clientIp } from '../lib/context.ts';
import { allowedActions } from '../lib/permissions.ts';
import { HttpError, json, readJson, requireFields } from '../lib/http.ts';
import { defaultKvkkText } from '../lib/kvkk.ts';
import { generateSalt, hashPassword, timingSafeEqual, validatePassword } from '../lib/password.ts';
import { notifyEmployees } from '../lib/push.ts';
import { hasConsent } from './attendance.ts';
import { workplacesFor } from './workplaces.ts';
import { highlights } from '../lib/celebrations.ts';
import { tenantToday } from './leaves.ts';
import { isHR } from '../lib/context.ts';

export async function meRoutes(request: Request, env: Env, path: string, ctx: ExecutionContext): Promise<Response> {
  const c = await authenticate(request, env);

  if (path === '/me' && request.method === 'GET') {
    const me = await env.DB.prepare(
      `SELECT e.id, e.first_name, e.last_name, e.email, e.phone, e.title, e.hire_date, e.workplace_id,
              d.name AS department_name, w.name AS workplace_name, t.name AS company_name, t.timezone,
              t.kvkk_version, s.plan, s.status AS subscription_status, s.trial_ends_at, s.current_period_end
       FROM employees e
       JOIN tenants t ON t.id = e.tenant_id
       LEFT JOIN subscriptions s ON s.tenant_id = e.tenant_id
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN workplaces w ON w.id = e.workplace_id
       WHERE e.id = ? AND e.tenant_id = ?`
    )
      .bind(c.eid, c.tid)
      .first<Record<string, unknown>>();
    const platformAdmins = (env.PLATFORM_ADMIN_EMAILS ?? '').toLowerCase().split(',').map((s) => s.trim());
    return json({
      ...me,
      role: c.role,
      user_id: c.uid,
      login_email: c.email,
      subscription_ok: c.subscription_ok,
      kvkk_required: !(await hasConsent(env, c.tid, c.eid)),
      is_platform_admin: platformAdmins.includes(c.email.toLowerCase()),
      // Uygulama menülerini buna göre açar/gizler: review, devices, report, employees, visa, settings
      permissions: allowedActions(c),
    });
  }

  // Otomatik giriş-çıkış için telefonun izleyeceği işyeri bölgeleri (yalnızca merkez ve yarıçap).
  // Telefon bu bölgelere girip çıktığında kayıt gönderir; arada konum toplanmaz.
  if (path === '/me/geofences' && request.method === 'GET') {
    const t = await env.DB.prepare('SELECT auto_attendance_enabled FROM tenants WHERE id = ?').bind(c.tid).first<{ auto_attendance_enabled: number }>();
    if (!t?.auto_attendance_enabled) return json({ enabled: false, regions: [] });
    const results = (await workplacesFor(env, c.tid, c.eid))
      .filter((w) => w.lat != null && w.lng != null)
      .slice(0, 20)
      .map((w) => ({ id: w.id, name: w.name, lat: w.lat as number, lng: w.lng as number, radius_m: w.radius_m }));
    // İşletim sistemi bölge olaylarını ~100 m altında güvenilir veremez
    return json({ enabled: true, regions: results.map((r) => ({ ...r, radius_m: Math.max(r.radius_m, 150) })) });
  }

  // Ana ekran: yaklaşan doğum günleri, iş yıldönümleri ve bugün izinli olanlar (şirket geneli)
  if (path === '/me/highlights' && request.method === 'GET') {
    return json(await highlights(env, c.tid, await tenantToday(env, c.tid), { showLeaveType: isHR(c) }));
  }

  // Uygulamanın sunucuya hangi genel IP'den geldiğini gösterir (işyeri IP'si tanımlarken).
  if (path === '/me/network' && request.method === 'GET') {
    return json({ ip: clientIp(request) });
  }

  // KVKK aydınlatma metni + onay
  if (path === '/me/consent' && request.method === 'GET') {
    const t = await env.DB.prepare('SELECT name, kvkk_text, kvkk_version FROM tenants WHERE id = ?')
      .bind(c.tid)
      .first<{ name: string; kvkk_text: string | null; kvkk_version: number }>();
    return json({ version: t!.kvkk_version, text: t!.kvkk_text ?? defaultKvkkText(t!.name) });
  }
  if (path === '/me/consent' && request.method === 'POST') {
    const b = await readJson<{ version?: number }>(request);
    const t = await env.DB.prepare('SELECT kvkk_version FROM tenants WHERE id = ?').bind(c.tid).first<{ kvkk_version: number }>();
    if (b.version !== t!.kvkk_version) throw new HttpError(409, 'Metin güncellendi; lütfen yeniden okuyun');
    if (!(await hasConsent(env, c.tid, c.eid))) {
      await env.DB.prepare(`INSERT INTO consents (id, tenant_id, employee_id, version, ip) VALUES (?, ?, ?, ?, ?)`)
        .bind(crypto.randomUUID(), c.tid, c.eid, b.version, clientIp(request))
        .run();
    }
    return json({ ok: true });
  }

  // Bildirim anahtarı (Expo push token)
  if (path === '/me/push-token' && request.method === 'PUT') {
    const b = await readJson<Record<string, string>>(request);
    requireFields(b, ['token']);
    if (!/^Expo(nent)?PushToken\[.+\]$/.test(b.token)) throw new HttpError(400, 'Geçersiz bildirim anahtarı');
    await env.DB.prepare(
      `INSERT INTO push_tokens (token, tenant_id, employee_id, user_id, platform) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(token) DO UPDATE SET tenant_id = excluded.tenant_id, employee_id = excluded.employee_id,
         user_id = excluded.user_id, platform = excluded.platform, updated_at = unixepoch()`
    )
      .bind(b.token, c.tid, c.eid, c.uid, b.platform ?? null)
      .run();
    return json({ ok: true });
  }
  if (path === '/me/push-token' && request.method === 'DELETE') {
    const b = await readJson<Record<string, string>>(request).catch(() => ({}) as Record<string, string>);
    if (b.token) await env.DB.prepare('DELETE FROM push_tokens WHERE token = ? AND user_id = ?').bind(b.token, c.uid).run();
    else await env.DB.prepare('DELETE FROM push_tokens WHERE user_id = ?').bind(c.uid).run();
    return json({ ok: true });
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

  // Hesap silme (App Store 5.1.1(v)): uygulama hesabı hemen kapanır, cihaz ve bildirim kayıtları silinir.
  // Çalışma kayıtları işverenin yasal saklama yükümlülüğü (İş Kanunu, SGK) nedeniyle şirkette kalır;
  // İK'ya silme talebi düşer.
  if (path === '/me/delete' && request.method === 'POST') {
    const b = await readJson<Record<string, string>>(request);
    requireFields(b, ['password']);
    const row = await env.DB.prepare('SELECT password_hash, salt FROM users WHERE id = ?')
      .bind(c.uid)
      .first<{ password_hash: string; salt: string }>();
    if (!row || !timingSafeEqual(await hashPassword(b.password, row.salt), row.password_hash)) {
      throw new HttpError(400, 'Parola hatalı');
    }
    if (c.role === 'admin') {
      const others = await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM users WHERE tenant_id = ? AND role = 'admin' AND active = 1 AND id != ?`
      )
        .bind(c.tid, c.uid)
        .first<{ n: number }>();
      if (!others?.n) {
        throw new HttpError(409, 'Şirketin tek yöneticisisiniz. Önce başka bir yönetici atayın ya da şirket hesabını silin.');
      }
    }
    // Belgeleri yalnızca çalışan açabildiği için hesabıyla birlikte silinir.
    await deleteDocs(env, 'tenant_id = ? AND employee_id = ?', c.tid, c.eid);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM users WHERE id = ?').bind(c.uid),
      env.DB.prepare('DELETE FROM push_tokens WHERE user_id = ?').bind(c.uid),
      env.DB.prepare(`DELETE FROM devices WHERE employee_id = ?`).bind(c.eid),
      env.DB.prepare('INSERT INTO deletion_requests (id, tenant_id, employee_id) VALUES (?, ?, ?)')
        .bind(crypto.randomUUID(), c.tid, c.eid),
    ]);
    await audit(env, c, 'delete_account', 'user', c.uid);
    ctx.waitUntil(
      (async () => {
        const { results } = await env.DB.prepare(
          `SELECT employee_id FROM users WHERE tenant_id = ? AND role IN ('admin','hr') AND active = 1`
        )
          .bind(c.tid)
          .all<{ employee_id: string }>();
        await notifyEmployees(env, c.tid, results.map((r) => r.employee_id), {
          title: 'Hesap silme talebi',
          body: 'Bir çalışan uygulama hesabını sildi; kişisel veri silme talebini değerlendirin.',
        });
      })().catch((e) => console.error(e))
    );
    return json({ ok: true });
  }

  throw new HttpError(404, 'Bulunamadı');
}
