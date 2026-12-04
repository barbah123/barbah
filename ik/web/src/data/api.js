// Rita sunucusu (Cloudflare Workers) istemcisi.
// Önizleme derlemesi (VITE_PREVIEW=1) sunucuya bağlanmaz, bellekteki örnek veriyle çalışır.
import { useSyncExternalStore } from 'react';

export const LIVE = !import.meta.env.VITE_PREVIEW;
export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8787').replace(/\/$/, '');

const KEY = 'rita.token';
let auth = { token: LIVE ? localStorage.getItem(KEY) : 'preview', me: null };
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
const setAuth = (patch) => { auth = { ...auth, ...patch }; emit(); };
export const useAuth = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => auth);

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export async function request(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  if (auth.token) headers.Authorization = `Bearer ${auth.token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(API_URL + path, { method, headers, body: form ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  } catch {
    throw new ApiError(0, 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.');
  }
  const data = res.headers.get('Content-Type')?.includes('json') ? await res.json().catch(() => ({})) : {};
  if (res.status === 401 && auth.token && path !== '/auth/login') logout();
  if (!res.ok) throw new ApiError(res.status, data.error || `İstek başarısız (${res.status})`);
  return data;
}

const PANEL_ONLY = 'Web paneli yönetici ve İK içindir. Rita mobil uygulamasını kullanın.';

export async function login(email, password) {
  const { token } = await request('/auth/login', { method: 'POST', body: { email: email.trim().toLowerCase(), password } });
  // Oturumu kaydetmeden önce rolü kontrol et: çalışan girişinde hata giriş ekranında görünsün
  auth = { ...auth, token };
  const me = await request('/me').catch((e) => { auth = { ...auth, token: null }; throw e; });
  if (me.role !== 'admin' && me.role !== 'hr') {
    auth = { ...auth, token: null };
    throw new ApiError(403, PANEL_ONLY);
  }
  localStorage.setItem(KEY, token);
  setAuth({ token, me });
  return me;
}

export async function loadMe() {
  const me = await request('/me');
  if (me.role !== 'admin' && me.role !== 'hr') {
    logout();
    throw new ApiError(403, PANEL_ONLY);
  }
  setAuth({ me });
  return me;
}

export function logout() {
  if (LIVE) localStorage.removeItem(KEY);
  setAuth({ token: null, me: null });
}

/** Sunucudaki yetki listesi; önizlemede her şey açık. */
export const can = (action) => !LIVE || !!auth.me?.permissions?.includes(action);
