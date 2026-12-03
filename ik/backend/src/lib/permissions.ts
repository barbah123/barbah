import { HttpError } from './http.ts';
import type { Role } from './jwt.ts';

/**
 * Şirketin açıp kapatabildiği yetkiler (Ayarlar → Roller ve yetkiler).
 * Yönetici (admin) her şeyi yapar; İK yalnızca "şirket ayarları" kapatılabilir; müdür yalnızca kendi ekibi için yetkilidir.
 */
export const DEFAULT_PERMISSIONS = {
  'manager.review': true,      // doğrulanamayan kayıtları onaylar
  'manager.devices': true,     // yeni cihaz onaylar
  'manager.report': false,     // puantajı Excel olarak indirir
  'manager.employees': false,  // ekibine çalışan ekler, düzenler, davet kodu üretir
  'manager.visa': false,       // ekibine vize belgesi yükler / siler
  'manager.leaves': true,      // ekibinin izin taleplerini onaylar / reddeder
  'hr.settings': true,         // İK şirket ayarlarını değiştirir
};
export type PermKey = keyof typeof DEFAULT_PERMISSIONS;
export type Permissions = Record<PermKey, boolean>;
export type Action = 'review' | 'devices' | 'report' | 'employees' | 'visa' | 'settings' | 'leaves';
export const ACTIONS: Action[] = ['review', 'devices', 'report', 'employees', 'visa', 'settings', 'leaves'];

export function parsePermissions(raw: string | null | undefined): Permissions {
  let o: Record<string, unknown> = {};
  try { o = JSON.parse(raw || '{}'); } catch { /* bozuk kayıt: varsayılanlar */ }
  const out = { ...DEFAULT_PERMISSIONS };
  for (const k of Object.keys(out) as PermKey[]) if (typeof o[k] === 'boolean') out[k] = o[k] as boolean;
  return out;
}

/** Yalnızca bilinen anahtarlar ve boolean değerler kabul edilir. */
export function validatePermissions(v: unknown): Permissions {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'permissions bir nesne olmalı');
  const out = { ...DEFAULT_PERMISSIONS };
  for (const [k, val] of Object.entries(v)) {
    if (!(k in out)) throw new HttpError(400, `Bilinmeyen yetki: ${k}`);
    if (typeof val !== 'boolean') throw new HttpError(400, `${k} true/false olmalı`);
    out[k as PermKey] = val;
  }
  return out;
}

export function can(c: { role: Role; perms: Permissions }, a: Action): boolean {
  if (c.role === 'admin') return true;
  if (c.role === 'hr') return a === 'settings' ? c.perms['hr.settings'] : true;
  if (c.role === 'manager') return a === 'settings' ? false : c.perms[`manager.${a}` as PermKey];
  return false;
}

export function requirePerm(c: { role: Role; perms: Permissions }, a: Action): void {
  if (!can(c, a)) throw new HttpError(403, 'Bu işlem için yetkiniz yok');
}

export const allowedActions = (c: { role: Role; perms: Permissions }) => ACTIONS.filter((a) => can(c, a));
