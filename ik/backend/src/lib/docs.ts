import type { Env } from '../index.ts';
import { HttpError } from './http.ts';

export const MAX_DOC_BYTES = 10 * 1024 * 1024;

const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Dosyanın gerçek türü: uzantıya/beyana değil ilk baytlara bakılır. Yalnızca PDF ve fotoğraf kabul edilir. */
export function sniffType(b: Uint8Array): string | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x);
  if (at(0, 0x25, 0x50, 0x44, 0x46)) return 'application/pdf';               // %PDF
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (at(4, 0x66, 0x74, 0x79, 0x70)) {                                        // ....ftyp
    const brand = String.fromCharCode(...b.slice(8, 12));
    if (/^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(brand)) return 'image/heic';
  }
  return null;
}

export function safeFileName(name: string, type: string): string {
  const ext = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic' }[type] ?? 'bin';
  const base = (name || 'belge').replace(/\.[^.]*$/, '').replace(/[\u0000-\u001f\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'belge';
  return `${base}.${ext}`;
}

export function requireStorage(env: Env): asserts env is Env & { DOCS: R2Bucket; DOCS_KEY: string } {
  if (!env.DOCS || !env.DOCS_KEY) throw new HttpError(503, 'Belge depolama henüz yapılandırılmadı');
}

/** Her şirket için ayrı anahtar: DOCS_KEY'den HKDF ile türetilir. */
async function tenantKey(env: Env, tid: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.DOCS_KEY!), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode(tid), info: new TextEncoder().encode('rita-docs-v1') },
    raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}

// Belge kimliği "ek veri" olarak bağlanır: şifreli bir dosya başka bir kaydın yerine konamaz.
export async function encryptDoc(env: Env, tid: string, docId: string, data: Uint8Array) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(docId) }, await tenantKey(env, tid), data);
  return { iv: b64u(iv), body: new Uint8Array(ct) };
}

export async function decryptDoc(env: Env, tid: string, docId: string, iv: string, data: ArrayBuffer) {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(iv), additionalData: new TextEncoder().encode(docId) }, await tenantKey(env, tid), data);
}

export async function deleteDocs(env: Env, where: string, ...args: unknown[]): Promise<number> {
  const { results } = await env.DB.prepare(`SELECT id, storage_key FROM employee_documents WHERE ${where}`).bind(...args).all<{ id: string; storage_key: string }>();
  if (!results.length) return 0;
  if (env.DOCS) {
    for (let i = 0; i < results.length; i += 1000) await env.DOCS.delete(results.slice(i, i + 1000).map((r) => r.storage_key));
  }
  await env.DB.prepare(`DELETE FROM employee_documents WHERE ${where}`).bind(...args).run();
  return results.length;
}
