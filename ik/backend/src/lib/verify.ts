// Giriş-çıkış doğrulama kararı (saf fonksiyon — test edilebilir).
//
// Bir kayıt şu sinyallerden EN AZ BİRİ ile "işyerinde" sayılır:
//   - ip:    isteğin geldiği genel IP, işyerinin IP/CIDR listesinde (sunucu tarafından görülür, sahtelenmesi zor)
//   - bssid: telefonun bağlı olduğu Wi-Fi erişim noktasının MAC'i işyeri listesinde (istemci bildirir)
//   - gps:   konum, işyeri yarıçapı içinde
// Ek koşullar: cihaz onaylı olmalı (işyeri istiyorsa) ve sahte konum algılanmamalı.
// Koşullar sağlanmazsa kayıt REDDEDİLMEZ, "flagged" olarak yöneticinin onayına düşer.

import { distanceMeters, normalizeMac } from './geo.ts';
import { ipAllowed } from './ip.ts';

export interface WorkplaceRule {
  id: string;
  lat: number | null;
  lng: number | null;
  radius_m: number;
  allowed_ips: string[];
  wifi_bssids: string[];
  require_device_binding: boolean;
}

export type DeviceStatus = 'approved' | 'pending' | 'revoked' | 'none';

export interface CheckContext {
  ip: string | null;
  bssid: string | null;
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  is_mocked: boolean;
  device_status: DeviceStatus;
  /** Telefonun bölge izleme servisi işyeri bölgesine girişi bildirdi (otomatik giriş). */
  geofence_enter?: boolean;
}

export interface Signals {
  ip_match: boolean;
  bssid_match: boolean;
  gps: { distance_m: number; accuracy_m: number | null; within: boolean } | null;
  device: DeviceStatus;
  mocked: boolean;
}

export type Reason =
  | 'calisma_yeri_tanimsiz'
  | 'konum_dogrulanamadi'
  | 'cihaz_onaysiz'
  | 'sahte_konum';

export interface Decision {
  status: 'accepted' | 'flagged';
  reasons: Reason[];
  signals: Signals;
}

// GPS doğruluğu bundan kötüyse (metre) konum tek başına kanıt sayılmaz.
export const MAX_USABLE_ACCURACY_M = 200;
// Yarıçapa eklenecek en fazla tolerans (doğruluk payı).
export const MAX_ACCURACY_SLACK_M = 50;
// Otomatik girişte telefon işletim sistemi bölgeye girişi zaten tespit etmiştir; o an okunan konum bölge sınırına
// yakın ve binaya girerken doğruluğu düşüktür. Bu yüzden ek pay verilir ve daha kaba doğruluk kabul edilir.
export const GEOFENCE_ENTER_SLACK_M = 150;
export const GEOFENCE_MAX_ACCURACY_M = 500;

export function evaluateCheck(wp: WorkplaceRule | null, ctx: CheckContext): Decision {
  const signals: Signals = {
    ip_match: false,
    bssid_match: false,
    gps: null,
    device: ctx.device_status,
    mocked: ctx.is_mocked,
  };
  const reasons: Reason[] = [];

  if (!wp) {
    return { status: 'flagged', reasons: ['calisma_yeri_tanimsiz'], signals };
  }

  signals.ip_match = ipAllowed(ctx.ip, wp.allowed_ips);

  const bssid = normalizeMac(ctx.bssid);
  signals.bssid_match = !!bssid && wp.wifi_bssids.map(normalizeMac).includes(bssid);

  if (ctx.lat != null && ctx.lng != null && wp.lat != null && wp.lng != null) {
    const d = distanceMeters(ctx.lat, ctx.lng, wp.lat, wp.lng);
    const acc = ctx.accuracy_m;
    const enter = !!ctx.geofence_enter;
    const usable = acc == null || acc <= (enter ? GEOFENCE_MAX_ACCURACY_M : MAX_USABLE_ACCURACY_M);
    const slack = enter ? Math.min(acc ?? 0, GEOFENCE_MAX_ACCURACY_M) + GEOFENCE_ENTER_SLACK_M : Math.min(acc ?? 0, MAX_ACCURACY_SLACK_M);
    signals.gps = { distance_m: Math.round(d), accuracy_m: acc, within: usable && d <= wp.radius_m + slack };
  }

  if (!(signals.ip_match || signals.bssid_match || signals.gps?.within)) reasons.push('konum_dogrulanamadi');
  if (wp.require_device_binding && ctx.device_status !== 'approved') reasons.push('cihaz_onaysiz');
  if (ctx.is_mocked) reasons.push('sahte_konum');

  return { status: reasons.length ? 'flagged' : 'accepted', reasons, signals };
}

// Birden fazla işyeri varsa: çalışanın atanmış yeri yoksa en iyi eşleşeni seç.
export function pickWorkplace(wps: WorkplaceRule[], ctx: CheckContext): { wp: WorkplaceRule | null; decision: Decision } {
  if (!wps.length) return { wp: null, decision: evaluateCheck(null, ctx) };
  let best = { wp: wps[0], decision: evaluateCheck(wps[0], ctx) };
  for (const wp of wps.slice(1)) {
    const d = evaluateCheck(wp, ctx);
    if (d.reasons.length < best.decision.reasons.length) best = { wp, decision: d };
  }
  return best;
}

/**
 * Otomatik giriş-çıkışın zamanı geldi mi?
 *  - Giriş: konum işyeri bölgesinde VE telefon şirket ağında (Wi-Fi BSSID ya da işyeri IP'si) olmalı.
 *    İşyerinde ağ tanımı yoksa konum, konum tanımı yoksa ağ yeterli.
 *  - Çıkış: telefon hem bölgenin dışında hem şirket ağından kopmuş olmalı.
 * Eksik varsa kayıt oluşturulmaz; telefon kısa süre sonra yeniden dener. Dönüş: bekleme nedeni ya da null.
 */
export type AutoWait = 'wifi' | 'location' | 'leave';
export function autoGate(type: 'in' | 'out', wp: WorkplaceRule | null, sig: Signals): AutoWait | null {
  if (!wp) return null;
  const netDefined = wp.wifi_bssids.length > 0 || wp.allowed_ips.length > 0;
  const gpsDefined = wp.lat != null && wp.lng != null;
  const onNet = sig.ip_match || sig.bssid_match;
  const inArea = !!sig.gps?.within;
  if (type === 'in') {
    if (gpsDefined && !inArea) return 'location';
    if (netDefined && !onNet) return 'wifi';
    return null;
  }
  return onNet || inArea ? 'leave' : null;
}

export const REASON_LABELS: Record<Reason, string> = {
  calisma_yeri_tanimsiz: 'Tanımlı çalışma yeri yok',
  konum_dogrulanamadi: 'Şirket ağı / konumu doğrulanamadı',
  cihaz_onaysiz: 'Cihaz onaylı değil',
  sahte_konum: 'Sahte konum algılandı',
};
