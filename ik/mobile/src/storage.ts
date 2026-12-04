// Güvenli depolama: telefonda SecureStore (Keychain/Keystore), web önizlemesinde localStorage.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const web = Platform.OS === 'web';

export async function getItem(key: string): Promise<string | null> {
  if (!web) return SecureStore.getItemAsync(key);
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return memory[key] ?? null;
  }
}

export async function setItem(key: string, value: string): Promise<void> {
  if (!web) return SecureStore.setItemAsync(key, value);
  try {
    globalThis.localStorage.setItem(key, value);
  } catch {
    memory[key] = value;
  }
}

export async function deleteItem(key: string): Promise<void> {
  if (!web) return SecureStore.deleteItemAsync(key);
  try {
    globalThis.localStorage.removeItem(key);
  } catch {
    delete memory[key];
  }
}

const memory: Record<string, string> = {};
