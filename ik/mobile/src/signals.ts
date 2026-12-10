// Giriş-çıkış anında toplanan doğrulama sinyalleri: cihaz kimliği, Wi-Fi (BSSID), konum.
// Sürekli konum takibi YOK — konum yalnızca kayıt anında (butona basınca ya da işyeri bölgesine
// girip çıkınca) bir kez okunur.
import NetInfo, { NetInfoStateType } from '@react-native-community/netinfo';
import * as Device from 'expo-device';
import * as Location from 'expo-location';
import * as SecureStore from './storage';
import { Platform } from 'react-native';
import { DEMO } from './config';

const DEVICE_KEY = 'ik_device_uid';

// iOS'ta (B)SSID okumak için "Access WiFi Information" yetkisi + konum izni gerekir.
if (Platform.OS !== 'web') NetInfo.configure({ shouldFetchWiFiSSID: true });

function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// Uygulama kurulumuna özgü kalıcı kimlik (telefonun MAC'i değil; işletim sistemleri MAC'i uygulamalara vermez).
export async function getDeviceUid(): Promise<string> {
  let id = await SecureStore.getItem(DEVICE_KEY);
  if (!id) {
    id = uuid();
    await SecureStore.setItem(DEVICE_KEY, id);
  }
  return id;
}

export function deviceInfo() {
  return {
    platform: Platform.OS,
    model: [Device.manufacturer, Device.modelName].filter(Boolean).join(' ') || null,
  };
}

export interface WifiInfo {
  connected: boolean;
  ssid: string | null;
  bssid: string | null;
}

export async function readWifi(): Promise<WifiInfo> {
  if (DEMO) return { connected: true, ssid: 'Arita-Ofis', bssid: 'a4:2b:b0:11:22:33' };
  const s = await NetInfo.fetch('wifi');
  if (s.type !== NetInfoStateType.wifi || !s.isConnected) return { connected: false, ssid: null, bssid: null };
  const bssid = s.details?.bssid ?? null;
  return {
    connected: true,
    ssid: s.details?.ssid ?? null,
    bssid: bssid && bssid !== '02:00:00:00:00:00' ? bssid : null,
  };
}

export interface LocationFix {
  lat: number;
  lng: number;
  accuracy_m: number | null;
  is_mocked: boolean;
}

export async function ensureLocationPermission(): Promise<boolean> {
  const cur = await Location.getForegroundPermissionsAsync();
  if (cur.granted) return true;
  if (!cur.canAskAgain) return false;
  return (await Location.requestForegroundPermissionsAsync()).granted;
}

/** background: arka plan görevinde (bölge girişi/çıkışı) — izin istenmez, kısa sürede yanıt gerekir */
export async function readLocation(background = false): Promise<LocationFix | null> {
  if (DEMO) return { lat: 40.9904, lng: 29.0289, accuracy_m: 12, is_mocked: false };
  if (background ? !(await Location.getForegroundPermissionsAsync()).granted : !(await ensureLocationPermission())) return null;
  try {
    let pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: background ? Location.Accuracy.Balanced : Location.Accuracy.High }),
      new Promise<null>((r) => setTimeout(() => r(null), background ? 7_000 : 10_000)),
    ]);
    if (!pos && background) pos = await Location.getLastKnownPositionAsync({ maxAge: 120_000 });
    if (!pos) return null;
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy_m: pos.coords.accuracy ?? null,
      is_mocked: pos.mocked === true, // Android: sahte konum uygulaması
    };
  } catch {
    return null;
  }
}
