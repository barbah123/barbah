// Platform (SaaS sahibi) yönetimi: müşteri şirketler, abonelikler, ülke tatilleri.
// Erişim: PLATFORM_ADMIN_EMAILS ortam değişkenindeki e-postalar.
import type { Env } from '../index.ts';
import { audit, authenticate } from '../lib/context.ts';
import { HttpError, json, match, readJson, requireFields } from '../lib/http.ts';
import { PLANS, type PlanId } from '../lib/plans.ts';
import { isDate } from '../lib/time.ts';

const STATUSES = ['trialing', 'active', 'past_due', 'canceled'];

export async function platformRoutes(request: Request, env: Env, path: string): Promise<Response> {
  const c = await authenticate(request, env);
  const admins = (env.PLATFORM_ADMIN_EMAILS ?? '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  if (!admins.includes(c.email.toLowerCase())) throw new HttpError(403, 'Platform yöneticisi değilsiniz');
  let p: Record<string, string> | null;

  if (path === '/platform/tenants' && request.method === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT t.id, t.name, t.status, t.created_at, s.plan, s.status AS subscription_status, s.seat_limit,
              s.trial_ends_at, s.current_period_end,
              (SELECT COUNT(*) FROM employees e WHERE e.tenant_id = t.id AND e.status = 'active') AS active_employees,
              (SELECT COUNT(*) FROM users u WHERE u.tenant_id = t.id AND u.active = 1) AS users,
              (SELECT MAX(ts) FROM attendance_events a WHERE a.tenant_id = t.id) AS last_activity
       FROM tenants t LEFT JOIN subscriptions s ON s.tenant_id = t.id ORDER BY t.created_at DESC LIMIT 500`
    ).all();
    return json(results);
  }

  // Manuel faturalama: paketi/süreyi elle ayarla (ödeme sağlayıcısı entegrasyonuna kadar)
  if ((p = match('/platform/tenants/:id/subscription', path)) && request.method === 'PUT') {
    const b = await readJson<Record<string, any>>(request);
    const plan = (b.plan ?? 'starter') as PlanId;
    if (!(plan in PLANS)) throw new HttpError(400, 'Geçersiz paket');
    if (b.status && !STATUSES.includes(b.status)) throw new HttpError(400, 'Geçersiz durum');
    const r = await env.DB.prepare(
      `UPDATE subscriptions SET plan = ?, status = COALESCE(?, status), seat_limit = ?,
         trial_ends_at = COALESCE(?, trial_ends_at), current_period_end = COALESCE(?, current_period_end),
         provider = COALESCE(?, provider), updated_at = unixepoch() WHERE tenant_id = ?`
    )
      .bind(
        plan, b.status ?? null, Number(b.seat_limit ?? PLANS[plan].seat_limit),
        b.trial_ends_at ?? null, b.current_period_end ?? null, b.provider ?? 'manual', p.id
      )
      .run();
    if (!r.meta.changes) throw new HttpError(404, 'Şirket bulunamadı');
    await audit(env, c, 'platform_subscription', 'tenant', p.id, b);
    return json({ ok: true });
  }

  // Ülke geneli tatil ekle (ör. yeni yılın dini bayramları)
  if (path === '/platform/holidays' && request.method === 'POST') {
    const b = await readJson<Record<string, any>>(request);
    requireFields(b, ['date', 'name']);
    if (!isDate(b.date)) throw new HttpError(400, 'Tarih YYYY-AA-GG olmalı');
    const id = crypto.randomUUID();
    await env.DB.prepare(`INSERT INTO holidays (id, tenant_id, country, date, name, half_day) VALUES (?, NULL, ?, ?, ?, ?)`)
      .bind(id, b.country ?? 'TR', b.date, b.name, b.half_day ? 1 : 0)
      .run();
    return json({ id }, 201);
  }

  throw new HttpError(404, 'Bulunamadı');
}
