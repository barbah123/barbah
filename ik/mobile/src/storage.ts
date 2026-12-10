// Güvenli depolama: telefonda SecureStore (Keychain/Keystore), web önizlemesinde localStorage.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const web = Platform.OS === 'web';
// Otomatik giriş-çıkış telefon kilitliyken arka planda çalışır; oturum anahtarının
// cihaz ilk kez açıldıktan sonra okunabilir olması gerekir (iOS Keychain erişim sınıfı).
const OPTS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

export async function getItem(key: string): Promise<string | null> {
  if (!web) return SecureStore.getItemAsync(key, OPTS);
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return memory[key] ?? null;
  }
}

export async function setItem(key: string, value: string): Promise<void> {
  if (!web) return SecureStore.setItemAsync(key, value, OPTS);
  try {
    globalThis.localStorage.setItem(key, value);
  } catch {
    memory[key] = value;
  }
}

export async function deleteItem(key: string): Promise<void> {
  if (!web) return SecureStore.deleteItemAsync(key, OPTS);
  try {
    globalThis.localStorage.removeItem(key);
  } catch {
    delete memory[key];
  }
}

const memory: Record<string, string> = {};

/** Önceki sürümde "yalnızca kilit açıkken" saklanan anahtarları yeni erişim sınıfına taşır (bir kez). */
export async function migrateKeychain(keys: string[]): Promise<void> {
  if (web || (await getItem('ik_kc_v2'))) return;
  for (const k of keys) {
    const v = await getItem(k);
    if (v === null) continue;
    await deleteItem(k); // var olan kaydın güncellenmesi erişim sınıfını değiştirmez; silip yeniden yazılır
    await setItem(k, v);
  }
  await setItem('ik_kc_v2', '1');
}
