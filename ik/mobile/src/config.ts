export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'https://ik-api.barbah.workers.dev';
export const APP_NAME = 'Rita';
export const APP_VERSION = 'v1.0.0';
export const LEGAL = {
  privacy: `${API_URL}/legal/privacy`,
  terms: `${API_URL}/legal/terms`,
  support: `${API_URL}/legal/support`,
};

// Demo modu: sunucuya bağlanmadan, örnek verilerle çalışan önizleme (EXPO_PUBLIC_DEMO=1).
export const DEMO = process.env.EXPO_PUBLIC_DEMO === '1';
