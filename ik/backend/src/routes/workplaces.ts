import type { Env } from '../index.ts';
import { audit, authenticate, requireRole } from '../lib/context.ts';
import { requirePerm } from '../lib/permissions.ts';
import { HttpError, json, match, readJson, requireFields } from '../lib/http.ts';
import { normalizeMac } from '../lib/geo.ts';
import { isValidCidr } from '../lib/ip.ts';

interface WorkplaceRow {
  id: string; name: string; address: string | null; lat: number | null; lng: number | null;
  radius_m: number; allowed_ips: string; wifi_bssids: string; require_device_binding: number;
}

export function parseWorkplace(r: WorkplaceRow) {
  return {
    ...r,
    allowed_ips: JSON.parse(r.allowed_ips) as string[],
    wifi_bssids: JSON.parse(r.wifi_bssids) as string[],
    require_device_binding: !!r.require_device_binding,
  };
}

/** İşyerinde doğrulama için en az bir tanım (konum, IP ya da Wi-Fi) var mı */
export function isConfigured(w: { lat: number | null; lng: number | null; allowed_ips: string[]; wifi_bssids: string[] }) {
  return (w.lat != null && w.lng != null) || w.allowed_ips.length > 0 || w.wifi_bssids.length > 0;
}

/**
 * Çalışanın giriş-çıkışta eşleşeceği işyerleri. Atandığı işyerinde hiç tanım yoksa (ör. dışarıdan
 * aktarımla adı gelip konum/Wi-Fi girilmemiş) şirketin tanımlı işyerlerine düşülür; yoksa kişi hiçbir
 * yerde doğrulanamaz ve "işyeri tanımlı değil" görür.
 */
export async function workplacesFor(env: Env, tid: string, eid: string) {
  const emp = await env.DB.prepare('SELECT workplace_id FROM employees WHERE id = ? AND tenant_id = ?').bind(eid, tid).first<{ workplace_id: string | null }>();
  const { results } = await env.DB.prepare('SELECT * FROM workplaces WHERE tenant_id = ? ORDER BY created_at').bind(tid).all<WorkplaceRow>();
  const all = results.map(parseWorkplace);
  const own = all.find((w) => w.id === emp?.workplace_id);
  if (own && isConfigured(own)) return [own];
  const configured = all.filter(isConfigured);
  return configured.length ? configured : all;
}

function clean(b: Record<string, any>) {
  const ips: string[] = Array.isArray(b.allowed_ips) ? b.allowed_ips.map((s: string) => String(s).trim()).filter(Boolean) : [];
  const bad = ips.filter((s) => !isValidCidr(s));
  if (bad.length) throw new HttpError(400, `Geçersiz IP/CIDR: ${bad.join(', ')}`);
  const rawMacs: string[] = Array.isArray(b.wifi_bssids) ? b.wifi_bssids : [];
  const macs = rawMacs.map((m) => normalizeMac(m));
  if (macs.some((m) => !m)) throw new HttpError(400, 'Geçersiz BSSID (aa:bb:cc:dd:ee:ff biçiminde olmalı)');
  const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
  const lat = num(b.lat), lng = num(b.lng);
  if ((lat !== null && (lat < -90 || lat > 90)) || (lng !== null && (lng < -180 || lng > 180))) {
    throw new HttpError(400, 'Geçersiz koordinat');
  }
  const radius = Math.round(Number(b.radius_m ?? 150));
  if (!(radius >= 20 && radius <= 5000)) throw new HttpError(400, 'Yarıçap 20–5000 m arası olmalı');
  return {
    name: String(b.name).trim(),
    address: b.address ?? null,
    lat, lng, radius,
    ips: JSON.stringify([...new Set(ips)]),
    macs: JSON.stringify([...new Set(macs)]),
    binding: b.require_device_binding === false ? 0 : 1,
  };
}

export async function workplaceRoutes(request: Request, env: Env, path: string): Promise<Response> {
  const c = await authenticate(request, env);
  requireRole(c, 'admin', 'hr');
  if (request.method !== 'GET') requirePerm(c, 'settings');
  let p: Record<string, string> | null;

  if (path === '/workplaces' && request.method === 'GET') {
    const { results } = await env.DB.prepare(`SELECT * FROM workplaces WHERE tenant_id = ? ORDER BY name`)
      .bind(c.tid)
      .all<WorkplaceRow>();
    return json(results.map(parseWorkplace));
  }

  if (path === '/workplaces' && request.method === 'POST') {
    const b = await readJson<Record<string, any>>(request);
    requireFields(b, ['name']);
    const v = clean(b);
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO workplaces (id, tenant_id, name, address, lat, lng, radius_m, allowed_ips, wifi_bssids, require_device_binding)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(id, c.tid, v.name, v.address, v.lat, v.lng, v.radius, v.ips, v.macs, v.binding)
      .run();
    // İlk işyeri: atanmamış tüm çalışanlara varsayılan olarak bağla.
    await env.DB.prepare(`UPDATE employees SET workplace_id = ? WHERE tenant_id = ? AND workplace_id IS NULL`)
      .bind(id, c.tid)
      .run();
    await audit(env, c, 'create', 'workplace', id, b);
    return json({ id }, 201);
  }

  if ((p = match('/workplaces/:id', path)) && request.method === 'PUT') {
    const b = await readJson<Record<string, any>>(request);
    requireFields(b, ['name']);
    const v = clean(b);
    const r = await env.DB.prepare(
      `UPDATE workplaces SET name = ?, address = ?, lat = ?, lng = ?, radius_m = ?, allowed_ips = ?, wifi_bssids = ?,
       require_device_binding = ? WHERE id = ? AND tenant_id = ?`
    )
      .bind(v.name, v.address, v.lat, v.lng, v.radius, v.ips, v.macs, v.binding, p.id, c.tid)
      .run();
    if (!r.meta.changes) throw new HttpError(404, 'İşyeri bulunamadı');
    await audit(env, c, 'update', 'workplace', p.id, b);
    return json({ ok: true });
  }

  if ((p = match('/workplaces/:id', path)) && request.method === 'DELETE') {
    requireRole(c, 'admin');
    await env.DB.batch([
      env.DB.prepare(`UPDATE employees SET workplace_id = NULL WHERE workplace_id = ? AND tenant_id = ?`).bind(p.id, c.tid),
      env.DB.prepare(`DELETE FROM workplaces WHERE id = ? AND tenant_id = ?`).bind(p.id, c.tid),
    ]);
    await audit(env, c, 'delete', 'workplace', p.id);
    return json({ ok: true });
  }

  throw new HttpError(404, 'Bulunamadı');
}
