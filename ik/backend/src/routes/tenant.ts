import type { Env } from '../index.ts';
import { audit, authenticate, requireRole } from '../lib/context.ts';
import { parsePermissions, requirePerm, validatePermissions } from '../lib/permissions.ts';
import { fixedHoliday, parseHHMM } from '../lib/calendar.ts';
import { HttpError, json, match, readJson, requireFields } from '../lib/http.ts';
import { defaultKvkkText } from '../lib/kvkk.ts';
import { hashPassword, timingSafeEqual } from '../lib/password.ts';
import { PLANS } from '../lib/plans.ts';
import { isDate } from '../lib/time.ts';

const SETTINGS = [
  'name', 'timezone', 'workdays', 'work_start', 'work_end', 'late_tolerance_min',
  'morning_reminder_enabled', 'morning_reminder_time', 'evening_reminder_enabled', 'evening_reminder_time',
  'unverified_policy', 'visa_expiry_enabled', 'visa_expiry_days', 'auto_attendance_enabled',
  'legal_name', 'tax_office', 'tax_no', 'phone', 'website', 'address',
] as const;
// Serbest metin alanları ve üst sınırları (boş bırakılırsa NULL)
const TEXT_FIELDS: Record<string, number> = { legal_name: 200, tax_office: 80, tax_no: 20, phone: 30, website: 200, address: 500 };

function validTz(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

async function tenantView(env: Env, tid: string) {
  const t = await env.DB.prepare(
    `SELECT t.id, t.name, t.country, t.timezone, t.workdays, t.work_start, t.work_end, t.late_tolerance_min,
            t.morning_reminder_enabled, t.morning_reminder_time, t.evening_reminder_enabled, t.evening_reminder_time,
            COALESCE(t.punch_policy, t.unverified_policy) AS unverified_policy, t.visa_expiry_enabled, t.visa_expiry_days, t.auto_attendance_enabled, t.permissions,
            t.legal_name, t.tax_office, t.tax_no, t.phone, t.website, t.address,
            t.kvkk_version, t.kvkk_text IS NOT NULL AS kvkk_custom, t.created_at,
            s.plan, s.status AS subscription_status, s.seat_limit, s.trial_ends_at, s.current_period_end,
            (SELECT COUNT(*) FROM employees e WHERE e.tenant_id = t.id AND e.status = 'active') AS active_employees
     FROM tenants t LEFT JOIN subscriptions s ON s.tenant_id = t.id WHERE t.id = ?`
  )
    .bind(tid)
    .first<any>();
  return {
    ...t,
    workdays: JSON.parse(t.workdays),
    morning_reminder_enabled: !!t.morning_reminder_enabled,
    evening_reminder_enabled: !!t.evening_reminder_enabled,
    visa_expiry_enabled: !!t.visa_expiry_enabled,
    auto_attendance_enabled: !!t.auto_attendance_enabled,
    permissions: parsePermissions(t.permissions),
    kvkk_custom: !!t.kvkk_custom,
    plan_name: PLANS[t.plan as keyof typeof PLANS]?.name ?? t.plan,
  };
}

export async function tenantRoutes(request: Request, env: Env, path: string): Promise<Response> {
  const c = await authenticate(request, env);
  const url = new URL(request.url);
  let p: Record<string, string> | null;

  if (path === '/tenant' && request.method === 'GET') {
    requireRole(c, 'admin', 'hr');
    return json(await tenantView(env, c.tid));
  }

  if (path === '/tenant' && request.method === 'PUT') {
    requireRole(c, 'admin', 'hr');
    requirePerm(c, 'settings');
    const b = await readJson<Record<string, any>>(request);
    const sets: string[] = [];
    const args: unknown[] = [];
    if (b.permissions !== undefined) {
      // Yetkileri yalnızca yönetici değiştirir (İK kendi yetkisini açamasın).
      requireRole(c, 'admin');
      sets.push('permissions = ?');
      args.push(JSON.stringify(validatePermissions(b.permissions)));
    }
    for (const k of SETTINGS) {
      if (b[k] === undefined) continue;
      let v = b[k];
      if (k === 'name') {
        v = String(v).trim();
        if (!v) throw new HttpError(400, 'Şirket adı boş olamaz');
      }
      if (k === 'timezone' && !validTz(String(v))) throw new HttpError(400, 'Geçersiz saat dilimi');
      if (k.endsWith('_time') || k === 'work_start' || k === 'work_end') {
        if (parseHHMM(String(v)) === null) throw new HttpError(400, `${k} SS:DD biçiminde olmalı`);
      }
      if (k === 'workdays') {
        if (!Array.isArray(v) || !v.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)) {
          throw new HttpError(400, 'workdays: 1 (Pzt) – 7 (Paz) arası gün listesi');
        }
        v = JSON.stringify([...new Set(v as number[])].sort());
      }
      if (k === 'late_tolerance_min') {
        v = Math.round(Number(v));
        if (!(v >= 0 && v <= 180)) throw new HttpError(400, 'Tolerans 0–180 dk olmalı');
      }
      if (k === 'unverified_policy') {
        if (v !== 'accept' && v !== 'review' && v !== 'reject') throw new HttpError(400, "unverified_policy: 'accept' | 'review' | 'reject'");
        sets.push('punch_policy = ?');
        args.push(v);
        if (v === 'accept') continue; // eski sütun yalnızca review/reject alır
      }
      if (k === 'visa_expiry_days') {
        v = Math.round(Number(v));
        if (!(v >= 1 && v <= 180)) throw new HttpError(400, 'Vize uyarısı 1–180 gün önce olmalı');
      }
      if (k in TEXT_FIELDS) {
        v = v === null ? null : String(v).trim().slice(0, TEXT_FIELDS[k]) || null;
        if (k === 'tax_no' && v && !/^\d{10,11}$/.test(v)) throw new HttpError(400, 'Vergi/TC kimlik no 10 veya 11 haneli olmalı');
        if (k === 'website' && v && !/^https?:\/\/\S+\.\S+$/.test(v)) throw new HttpError(400, 'Web sitesi http(s):// ile başlamalı');
      }
      if (k.endsWith('_enabled')) v = v ? 1 : 0;
      sets.push(`${k} = ?`);
      args.push(v);
    }
    if (!sets.length) throw new HttpError(400, 'Güncellenecek alan yok');
    const ws = b.work_start ?? null, we = b.work_end ?? null;
    if (ws && we && parseHHMM(ws)! >= parseHHMM(we)!) throw new HttpError(400, 'Mesai bitişi başlangıçtan sonra olmalı');
    await env.DB.prepare(`UPDATE tenants SET ${sets.join(', ')} WHERE id = ?`).bind(...args, c.tid).run();
    await audit(env, c, 'update', 'tenant', c.tid, b);
    return json(await tenantView(env, c.tid));
  }

  // Denetim kaydı: kim, ne zaman, ne yaptı (en yeni önce, sayfalı)
  if (path === '/tenant/audit' && request.method === 'GET') {
    requireRole(c, 'admin', 'hr');
    const before = Number(url.searchParams.get('before')) || 2 ** 31;
    const action = url.searchParams.get('action');
    const args: unknown[] = [c.tid, before];
    let extra = '';
    if (action) { extra = ' AND a.action LIKE ?'; args.push(`${action.replace(/[%_]/g, '')}%`); }
    const { results } = await env.DB.prepare(
      `SELECT a.id, a.action, a.entity, a.entity_id, a.data, a.created_at,
              (e.first_name || ' ' || e.last_name) AS user_name
       FROM audit_log a LEFT JOIN users u ON u.id = a.user_id LEFT JOIN employees e ON e.id = u.employee_id
       WHERE a.tenant_id = ? AND a.created_at < ?${extra}
       ORDER BY a.created_at DESC LIMIT 100`
    ).bind(...args).all<Record<string, any>>();
    return json(results.map((r) => ({ ...r, data: r.data ? JSON.parse(r.data) : null })));
  }

  // Şirkete özel KVKK metni; metin değişince sürüm artar ve herkesten yeniden onay istenir.
  if (path === '/tenant/kvkk' && request.method === 'GET') {
    requireRole(c, 'admin', 'hr');
    const t = await env.DB.prepare('SELECT name, kvkk_text, kvkk_version FROM tenants WHERE id = ?').bind(c.tid).first<any>();
    return json({ version: t.kvkk_version, custom: t.kvkk_text !== null, text: t.kvkk_text ?? defaultKvkkText(t.name) });
  }
  if (path === '/tenant/kvkk' && request.method === 'PUT') {
    requireRole(c, 'admin');
    const b = await readJson<{ text?: string | null }>(request);
    const text = b.text?.trim() || null;
    if (text && text.length > 20000) throw new HttpError(400, 'Metin çok uzun');
    await env.DB.prepare('UPDATE tenants SET kvkk_text = ?, kvkk_version = kvkk_version + 1 WHERE id = ?').bind(text, c.tid).run();
    await audit(env, c, 'update_kvkk', 'tenant', c.tid);
    return json({ ok: true });
  }

  // Tatil takvimi: resmi (sabit + DB) + şirkete özel
  if (path === '/tenant/holidays' && request.method === 'GET') {
    const year = url.searchParams.get('year') ?? String(new Date().getUTCFullYear());
    if (!/^\d{4}$/.test(year)) throw new HttpError(400, 'Geçersiz yıl');
    const { results } = await env.DB.prepare(
      `SELECT id, tenant_id IS NOT NULL AS custom, date, name, half_day FROM holidays
       WHERE date LIKE ? AND ((tenant_id IS NULL AND country = (SELECT country FROM tenants WHERE id = ?)) OR tenant_id = ?)`
    )
      .bind(`${year}-%`, c.tid, c.tid)
      .all<any>();
    const list = results.map((r) => ({ ...r, custom: !!r.custom, half_day: !!r.half_day }));
    for (let m = 1; m <= 12; m++) {
      for (let d = 1; d <= 31; d++) {
        const date = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const f = fixedHoliday(date);
        if (f) list.push({ id: `fixed-${date}`, custom: false, date, name: f.name, half_day: f.half_day });
      }
    }
    list.sort((a, b) => a.date.localeCompare(b.date));
    return json(list);
  }
  if (path === '/tenant/holidays' && request.method === 'POST') {
    requireRole(c, 'admin', 'hr');
    requirePerm(c, 'settings');
    const b = await readJson<Record<string, any>>(request);
    requireFields(b, ['date', 'name']);
    if (!isDate(b.date)) throw new HttpError(400, 'Tarih YYYY-AA-GG olmalı');
    const id = crypto.randomUUID();
    await env.DB.prepare(`INSERT INTO holidays (id, tenant_id, date, name, half_day) VALUES (?, ?, ?, ?, ?)`)
      .bind(id, c.tid, b.date, String(b.name).slice(0, 100), b.half_day ? 1 : 0)
      .run();
    await audit(env, c, 'create', 'holiday', id, { date: b.date, name: b.name });
    return json({ id }, 201);
  }
  if ((p = match('/tenant/holidays/:id', path)) && request.method === 'DELETE') {
    requireRole(c, 'admin', 'hr');
    requirePerm(c, 'settings');
    const h = await env.DB.prepare('SELECT date, name FROM holidays WHERE id = ? AND tenant_id = ?').bind(p.id, c.tid).first();
    await env.DB.prepare('DELETE FROM holidays WHERE id = ? AND tenant_id = ?').bind(p.id, c.tid).run();
    if (h) await audit(env, c, 'delete', 'holiday', p.id, h);
    return json({ ok: true });
  }

  // Şirket hesabını sil: anında erişim kapanır, veriler 30 gün sonra kalıcı silinir (cron).
  if (path === '/tenant/delete' && request.method === 'POST') {
    requireRole(c, 'admin');
    const b = await readJson<Record<string, string>>(request);
    requireFields(b, ['password', 'confirm_name']);
    const t = await env.DB.prepare('SELECT name FROM tenants WHERE id = ?').bind(c.tid).first<{ name: string }>();
    if (b.confirm_name.trim() !== t!.name) throw new HttpError(400, 'Onay için şirket adını aynen yazın');
    const u = await env.DB.prepare('SELECT password_hash, salt FROM users WHERE id = ?').bind(c.uid).first<any>();
    if (!timingSafeEqual(await hashPassword(b.password, u.salt), u.password_hash)) throw new HttpError(400, 'Parola hatalı');
    await env.DB.batch([
      env.DB.prepare(`UPDATE tenants SET status = 'deleted', deleted_at = unixepoch() WHERE id = ?`).bind(c.tid),
      env.DB.prepare(`UPDATE users SET active = 0 WHERE tenant_id = ?`).bind(c.tid),
      env.DB.prepare(`DELETE FROM push_tokens WHERE tenant_id = ?`).bind(c.tid),
      env.DB.prepare(`UPDATE subscriptions SET status = 'canceled', updated_at = unixepoch() WHERE tenant_id = ?`).bind(c.tid),
    ]);
    await audit(env, c, 'delete', 'tenant', c.tid);
    return json({ ok: true, purge_after_days: 30 });
  }

  throw new HttpError(404, 'Bulunamadı');
}
