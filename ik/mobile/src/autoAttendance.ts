// Otomatik giriş-çıkış: telefon işyeri bölgesine girince giriş, bölgeden ayrılınca çıkış kaydı.
// iOS uygulamaların arka planda Wi-Fi değişimini izlemesine izin vermez; tetikleyici işletim
// sisteminin bölge izleme (geofence) servisidir. Kayıt anında Wi-Fi ve konum okunup sunucuya
// doğrulama için gönderilir.
//
// Giriş yalnızca konum işyerinde VE telefon şirket Wi-Fi'sindeyken, çıkış ikisinden de ayrılınca
// yazılır (karar sunucuda). Bölge olayı geldiğinde koşul henüz oluşmadıysa (ör. telefon Wi-Fi'ye
// birkaç dakika sonra bağlanır) en fazla WATCH_MIN dakika kısa aralıklarla konum alınıp yeniden
// denenir; kayıt alınınca ya da süre dolunca izleme kapanır. Gün boyu sürekli takip yapılmaz.
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { api } from './api';
import { DEMO } from './config';
import { getDeviceUid, LocationFix, readLocation, readWifi } from './signals';
import * as Store from './storage';
import { hhmm } from './theme';

export const GEOFENCE_TASK = 'rita-geofence';
export const WATCH_TASK = 'rita-auto-watch';
const WATCH_KEY = 'ik_auto_watch';
const LOG_KEY = 'ik_auto_log';
const WATCH_MIN = { in: 20, out: 30 };   // koşul bekleme süresi (dakika)
const RETRY_S = 45;                      // denemeler arası en az süre
const native = Platform.OS !== 'web' && !DEMO;

type GeofenceData = { eventType: Location.GeofencingEventType; region: Location.LocationRegion };

type Watch = { type: 'in' | 'out'; until: number; last: number };
type Outcome = 'done' | 'waiting' | 'stop';

if (native) {
  TaskManager.defineTask<GeofenceData>(GEOFENCE_TASK, async ({ data, error }) => {
    if (error || !data) return;
    const type = data.eventType === Location.GeofencingEventType.Enter ? 'in' : 'out';
    await log(type === 'in' ? 'Bölgeye girildi' : 'Bölgeden çıkıldı');
    await attempt(type);
  });

  // Bekleme sırasında gelen konumlar: koşul oluştu mu diye yeniden dener
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(WATCH_TASK, async ({ data, error }) => {
    if (error) return;
    const w = await readWatch();
    const now = Date.now();
    if (!w) { await stopWatch(); return; }
    if (now > w.until) {
      await stopWatch();
      if (w.type === 'in') {
        await log('Giriş için süre doldu');
        await notify('Giriş otomatik alınamadı', 'Konum ve şirket Wi-Fi\'si birlikte doğrulanamadı. Uygulamayı açıp butonla kaydedin.');
      }
      return;
    }
    if (now - w.last < RETRY_S * 1000) return;
    const p = data?.locations?.[data.locations.length - 1];
    const loc: LocationFix | null = p
      ? { lat: p.coords.latitude, lng: p.coords.longitude, accuracy_m: p.coords.accuracy ?? null, is_mocked: p.mocked === true }
      : null;
    await attempt(w.type, loc);
  });
}

/** Kaydı dener; koşul henüz oluşmadıysa kısa süreli izleme başlatır, sonuç kesinleşince kapatır. */
async function attempt(type: 'in' | 'out', loc?: LocationFix | null) {
  const prev = await readWatch();
  // Ters yönde bekleyen izleme varsa (ör. girişi beklerken bölgeden çıkıldı) iptal edilir
  if (prev && prev.type !== type) await stopWatch();
  const now = Date.now();
  await Store.setItem(WATCH_KEY, JSON.stringify({ type, until: prev?.type === type ? prev.until : now + WATCH_MIN[type] * 60_000, last: now }));
  const r = await autoPunch(type, loc);
  if (r === 'waiting') await startWatch();
  else await stopWatch();
}

async function readWatch(): Promise<Watch | null> {
  try { return JSON.parse((await Store.getItem(WATCH_KEY)) ?? 'null'); } catch { return null; }
}

async function startWatch() {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(WATCH_TASK)) return;
    await Location.startLocationUpdatesAsync(WATCH_TASK, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: RETRY_S * 1000,
      distanceInterval: 0,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: false,
      activityType: Location.ActivityType.Other,
    });
  } catch {
    // izin yok ya da sistem izin vermedi: bir sonraki bölge olayında yeniden denenir
  }
}

async function stopWatch() {
  await Store.deleteItem(WATCH_KEY).catch(() => {});
  try {
    if (await Location.hasStartedLocationUpdatesAsync(WATCH_TASK)) await Location.stopLocationUpdatesAsync(WATCH_TASK);
  } catch {
    // zaten durmuş
  }
}

/** Son otomatik giriş-çıkış olayları (telefonda, sorun ararken görmek için) */
export type AutoLogItem = { ts: number; text: string };
async function log(text: string) {
  try {
    const items: AutoLogItem[] = JSON.parse((await Store.getItem(LOG_KEY)) ?? '[]');
    items.unshift({ ts: Date.now(), text });
    await Store.setItem(LOG_KEY, JSON.stringify(items.slice(0, 20)));
  } catch {
    // günlük tutulamazsa önemli değil
  }
}
export async function autoLog(): Promise<AutoLogItem[]> {
  try { return JSON.parse((await Store.getItem(LOG_KEY)) ?? '[]'); } catch { return []; }
}

/** Arka planda kayıt gönderir ve sonucu yerel bildirimle haber verir. */
export async function autoPunch(type: 'in' | 'out', known?: LocationFix | null): Promise<Outcome> {
  try {
    if (!(await api.auth.hasSession())) return 'stop';
    // Önce konum (en fazla birkaç saniye), sonra Wi-Fi: binaya girerken telefon şirket ağına bu sürede bağlanır.
    const loc = known ?? (await readLocation(true));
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
      await log(`${type === 'in' ? 'Giriş' : 'Çıkış'}: ${r.message}`);
      if (r.waiting) return 'waiting';
      if (r.disabled) await stopAutoAttendance();
      else if (r.unverified) await notify(type === 'in' ? 'Giriş otomatik alınamadı' : 'Çıkış otomatik alınamadı', 'Konum / şirket ağı doğrulanamadı. Uygulamayı açıp butonla kaydedin.');
      else if (r.resumed) await notify('Tekrar hoş geldin', 'Kısa çıkış yok sayıldı, günün devam ediyor.');
      return 'stop'; // diğerleri beklenen durum (zaten içeride, kısa süre önce kayıt vb.) — bildirim yok
    }
    const ev = r as Exclude<typeof r, { skipped: true }>;
    const what = type === 'in' ? 'Girişin' : 'Çıkışın';
    await log(`${type === 'in' ? 'Giriş' : 'Çıkış'} yazıldı (${ev.status === 'flagged' ? 'onay bekliyor' : 'doğrulandı'})`);
    await notify(
      ev.status === 'flagged' ? `${what} onaya gönderildi` : `${what} alındı · ${hhmm(ev.ts)}`,
      ev.status === 'flagged'
        ? `${ev.reason_labels.join(', ')}. Yöneticin onaylayınca geçerli olur.`
        : type === 'in' ? 'İyi çalışmalar! Kayıt otomatik alındı.' : 'Kayıt otomatik alındı. Yemeğe çıktıysan dönüşte giriş yine otomatik alınır.'
    );
    return 'done';
  } catch (e: any) {
    await log(`${type === 'in' ? 'Giriş' : 'Çıkış'} hatası: ${e?.message ?? 'bilinmiyor'}`);
    if (e?.status === 428) await notify('Giriş-çıkış alınamadı', 'Uygulamayı açıp aydınlatma metnini onaylayın.');
    else if (e?.status !== 401) {
      // Sessiz kalmak yerine haber ver: kullanıcı kaydın alınmadığını ancak böyle anlar
      await notify(type === 'in' ? 'Giriş otomatik alınamadı' : 'Çıkış otomatik alınamadı',
        e?.status === 0 ? 'İnternet bağlantısı yoktu. Uygulamayı açıp butonla kaydedin.' : 'Uygulamayı açıp butonla kaydedin.');
    }
    return 'stop';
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
  await stopWatch();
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
