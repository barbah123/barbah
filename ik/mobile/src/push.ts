// Bildirim kaydı: Expo push token alınır ve sunucuya kaydedilir.
// Hatırlatmaları (sabah 1 kez, akşam çıkış) sunucu gönderir; böylece gerçek duruma göre
// yalnızca gerekenlere gider (giriş yapmış olana sabah, çıkmış olana akşam bildirimi gitmez).
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from './api';
import { DEMO } from './config';

if (Platform.OS !== 'web') Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let currentToken: string | null = null;

export type PushState = 'granted' | 'denied' | 'unsupported' | 'error';

export async function registerForPush(): Promise<PushState> {
  if (DEMO || Platform.OS === 'web' || !Device.isDevice) return 'unsupported';
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Hatırlatmalar',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return 'denied';
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    currentToken = data;
    await api.account.setPushToken(data, Platform.OS);
    return 'granted';
  } catch (e) {
    console.warn('push kaydı başarısız', e);
    return 'error';
  }
}

export async function unregisterPush() {
  try {
    await api.account.clearPushToken(currentToken ?? undefined);
  } catch {
    // oturum zaten kapanmış olabilir
  }
  currentToken = null;
}

// Bildirime dokunulunca açılacak ekran (sunucu data.screen gönderir)
export function onNotificationTap(handler: (screen: string | undefined, data: Record<string, unknown>) => void) {
  if (Platform.OS === 'web') return () => {};
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    const data = (r.notification.request.content.data ?? {}) as Record<string, unknown>;
    handler(data.screen as string | undefined, data);
  });
  return () => sub.remove();
}
