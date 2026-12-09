// Aktivasyon kodu: 10 karakter, karıştırılabilir harfler (0/O, 1/I/L) yok → "K7QM-4XPR-T2".
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // 31 sembol → 31^10 ≈ 8·10^14
export const INVITE_TTL_S = 7 * 86400;

export function generateInviteCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  let s = '';
  for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

export function normalizeInviteCode(code: string): string {
  return code.toUpperCase().replace(/[^0-9A-Z]/g, '');
}

export async function hashInviteCode(code: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalizeInviteCode(code)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
