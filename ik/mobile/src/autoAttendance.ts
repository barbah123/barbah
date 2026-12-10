// Otomatik giriş-çıkış: telefon işyeri bölgesine girince giriş, bölgeden ayrılınca çıkış kaydı.
// iOS uygulamaların arka planda Wi-Fi değişimini izlemesine izin vermez; tetikleyici işletim
// sisteminin bölge izleme (geofence) servisidir. Kayıt anında Wi-Fi ve konum bir kez okunup
// sunucuya doğrulama için gönderilir. Sürekli konum takibi yapılmaz.
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { api } from './api';
import { DEMO } from './config';
import { getDeviceUid, readLocation, readWifi } from './signals';
import { hhmm } from './theme';

export const GEOFENCE_TASK = 'rita-geofence';
const native = Platform.OS !== 'web' && !DEMO;

type GeofenceData = { eventType: Location.GeofencingEventType; region: Location.LocationRegion };

if (native) {
  TaskManager.defineTask<GeofenceData>(GEOFENCE_TASK, async ({ data, error }) => {
    if (error || !data) return;
    const type = data.eventType === Location.GeofencingEventType.Enter ? 'in' : 'out';
    await autoPunch(type);
  });
}

/** Arka planda kayıt gönderir ve sonucu yerel bildirimle haber verir. */
export async function autoPunch(type: 'in' | 'out'): Promise<void> {
  try {
    if (!(await api.auth.hasSession())) return;
    const [loc, w, device_uid] = await Promise.all([readLocation(true), readWifi(), getDeviceUid()]);
    const r = await api.attendance.punch({
      type, trigger: 'geofence', device_uid, ssid: w.ssid, bssid: w.bssid, ...(loc ?? {}),
    });
    if ('skipped' in r && r.skipped) {
      if (r.disabled) await stopAutoAttendance();
      return; // beklenen durum (zaten içeride, kısa süre önce kayıt vb.) — bildirim yok
    }
    const ev = r as Exclude<typeof r, { skipped: true }>;
    const what = type === 'in' ? 'Girişin' : 'Çıkışın';
    await notify(
      ev.status === 'flagged' ? `${what} onaya gönderildi` : `${what} alındı · ${hhmm(ev.ts)}`,
      ev.status === 'flagged'
        ? `${ev.reason_labels.join(', ')}. Yöneticin onaylayınca geçerli olur.`
        : type === 'in' ? 'İyi çalışmalar! Kayıt otomatik alındı.' : 'Kayıt otomatik alındı. Yemeğe çıktıysan dönüşte giriş yine otomatik alınır.'
    );
  } catch (e: any) {
    if (e?.status === 428) await notify('Giriş-çıkış alınamadı', 'Uygulamayı açıp aydınlatma metnini onaylayın.');
    // Ağ yoksa ya da başka bir hata varsa sessiz kalınır; uygulama açılınca durum görünür.
  }
}

async function notify(title: string, body: string) {
  try {
    await Notifications.scheduleNotificationAsync({ content: { title, body, data: { screen: 'Home' } }, trigger: null });
  } catch {
    // bildirim izni yoksa yok sayılır
  }
}

export type AutoState =
  | 'active'          // bölgeler izleniyor
  | 'disabled'        // şirket ayarı kapalı
  | 'no_workplace'    // konumlu işyeri tanımlı değil
  | 'need_permission' // "Her zaman" konum izni yok
  | 'unsupported';

/** Sunucudaki işyeri bölgelerini alır ve izlemeyi başlatır/günceller. Uygulama her açılışta çağırır. */
export async function syncAutoAttendance(ask = false): Promise<AutoState> {
  if (!native) return 'unsupported';
  try {
    const g = await api.attendance.geofences();
    if (!g.enabled) { await stopAutoAttendance(); return 'disabled'; }
    if (!g.regions.length) { await stopAutoAttendance(); return 'no_workplace'; }
    if (!(await ensureBackgroundPermission(ask))) return 'need_permission';
    await Location.startGeofencingAsync(
      GEOFENCE_TASK,
      g.regions.map((r) => ({ identifier: r.id, latitude: r.lat, longitude: r.lng, radius: r.radius_m, notifyOnEnter: true, notifyOnExit: true }))
    );
    return 'active';
  } catch {
    return (await isAutoRunning()) ? 'active' : 'unsupported';
  }
}

export async function stopAutoAttendance() {
  if (!native) return;
  try {
    if (await Location.hasStartedGeofencingAsync(GEOFENCE_TASK)) await Location.stopGeofencingAsync(GEOFENCE_TASK);
  } catch {
    // görev zaten durmuş
  }
}

async function isAutoRunning() {
  try { return await Location.hasStartedGeofencingAsync(GEOFENCE_TASK); } catch { return false; }
}

/** Önce "uygulamayı kullanırken", sonra "her zaman" izni (işletim sistemi sırasıyla ister). */
async function ensureBackgroundPermission(ask: boolean): Promise<boolean> {
  const bg = await Location.getBackgroundPermissionsAsync();
  if (bg.granted) return true;
  if (!ask) return false;
  let fg = await Location.getForegroundPermissionsAsync();
  if (!fg.granted && fg.canAskAgain) fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return false;
  if (!bg.canAskAgain) return false;
  return (await Location.requestBackgroundPermissionsAsync()).granted;
}
