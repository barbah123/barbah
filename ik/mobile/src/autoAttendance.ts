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
    // Önce konum (en fazla birkaç saniye), sonra Wi-Fi: binaya girerken telefon şirket ağına bu sürede bağlanır.
    const loc = await readLocation(true);
    const [w, device_uid] = await Promise.all([readWifi(), getDeviceUid()]);
    const body = { type, trigger: 'geofence' as const, device_uid, ssid: w.ssid, bssid: w.bssid, ...(loc ?? {}) };
    let r;
    try {
      r = await api.attendance.punch(body);
    } catch (e: any) {
      // Ağ değişimi (hücreselden Wi-Fi'ya geçiş) sırasında istek düşebilir: kısa bekleyip bir kez daha dene
      if (e?.status !== 0) throw e;
      await new Promise((res) => setTimeout(res, 3000));
      r = await api.attendance.punch(body);
    }
    if ('skipped' in r && r.skipped) {
      if (r.disabled) await stopAutoAttendance();
      else if (r.unverified) await notify(type === 'in' ? 'Giriş otomatik alınamadı' : 'Çıkış otomatik alınamadı', 'Konum / şirket ağı doğrulanamadı. Uygulamayı açıp butonla kaydedin.');
      else if (r.resumed) await notify('Tekrar hoş geldin', 'Kısa çıkış yok sayıldı, günün devam ediyor.');
      return; // diğerleri beklenen durum (zaten içeride, kısa süre önce kayıt vb.) — bildirim yok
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
    else if (e?.status !== 401) {
      // Sessiz kalmak yerine haber ver: kullanıcı kaydın alınmadığını ancak böyle anlar
      await notify(type === 'in' ? 'Giriş otomatik alınamadı' : 'Çıkış otomatik alınamadı',
        e?.status === 0 ? 'İnternet bağlantısı yoktu. Uygulamayı açıp butonla kaydedin.' : 'Uygulamayı açıp butonla kaydedin.');
    }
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
