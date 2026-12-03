const DEFAULT_EXPIRY_SECONDS = 30 * 24 * 3600; // 30 gün (mobil oturum)

export type Role = 'admin' | 'hr' | 'manager' | 'employee';

export interface Claims {
  uid: string; // user id
  tid: string; // tenant id
  eid: string; // employee id
  role: Role;
  exp?: number;
}

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str: string): Uint8Array {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

const enc = new TextEncoder();

async function hmacKey(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

export async function signJWT(payload: Claims, secret: string, expiresIn = DEFAULT_EXPIRY_SECONDS): Promise<string> {
  const header = b64url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = b64url(enc.encode(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + expiresIn })));
  const data = `${header}.${body}`;
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret, 'sign'), enc.encode(data));
  return `${data}.${b64url(new Uint8Array(sig))}`;
}

export async function verifyJWT(token: string, secret: string): Promise<Claims> {
  const [header, body, sig] = token.split('.');
  if (!header || !body || !sig) throw new Error('Malformed token');
  const h = JSON.parse(new TextDecoder().decode(b64urlDecode(header)));
  if (h.alg !== 'HS256') throw new Error('Unexpected token algorithm');
  const ok = await crypto.subtle.verify(
    'HMAC',
    await hmacKey(secret, 'verify'),
    b64urlDecode(sig),
    enc.encode(`${header}.${body}`)
  );
  if (!ok) throw new Error('Invalid token');
  const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(body))) as Claims;
  if (typeof payload.exp !== 'number' || Math.floor(Date.now() / 1000) >= payload.exp) throw new Error('Token expired');
  return payload;
}
