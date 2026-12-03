// IPv4 / IPv6 adres ve CIDR eşleştirme (bağımlılıksız).

function parseIPv4(ip: string): bigint | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0n;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = (n << 8n) | BigInt(v);
  }
  return n;
}

function parseIPv6(ip: string): bigint | null {
  let addr = ip.toLowerCase();
  const zone = addr.indexOf('%');
  if (zone >= 0) addr = addr.slice(0, zone);
  // Sonda gömülü IPv4 (::ffff:1.2.3.4)
  const lastColon = addr.lastIndexOf(':');
  const tail = addr.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = parseIPv4(tail);
    if (v4 === null) return null;
    addr = `${addr.slice(0, lastColon + 1)}${(v4 >> 16n).toString(16)}:${(v4 & 0xffffn).toString(16)}`;
  }
  const halves = addr.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = 8 - head.length - rest.length;
  if (halves.length === 1 ? head.length !== 8 : fill < 1) return null;
  const groups = [...head, ...Array(halves.length === 2 ? fill : 0).fill('0'), ...rest];
  let n = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    n = (n << 16n) | BigInt(parseInt(g, 16));
  }
  return n;
}

export function parseIP(ip: string): { v: 4 | 6; n: bigint } | null {
  const s = ip.trim();
  const v4 = parseIPv4(s);
  if (v4 !== null) return { v: 4, n: v4 };
  const v6 = parseIPv6(s);
  if (v6 === null) return null;
  // IPv4-mapped IPv6 → IPv4 olarak karşılaştır
  if (v6 >> 32n === 0xffffn) return { v: 4, n: v6 & 0xffffffffn };
  return { v: 6, n: v6 };
}

export function ipInCidr(ip: string, cidr: string): boolean {
  const [base, bitsStr] = cidr.trim().split('/');
  const a = parseIP(ip);
  const b = parseIP(base);
  if (!a || !b || a.v !== b.v) return false;
  const total = a.v === 4 ? 32 : 128;
  const bits = bitsStr === undefined ? total : Number(bitsStr);
  if (!Number.isInteger(bits) || bits < 0 || bits > total) return false;
  const shift = BigInt(total - bits);
  return a.n >> shift === b.n >> shift;
}

export function ipAllowed(ip: string | null | undefined, list: string[]): boolean {
  if (!ip) return false;
  return list.some((c) => ipInCidr(ip, c));
}

export function isValidCidr(cidr: string): boolean {
  const [base, bits] = cidr.trim().split('/');
  const p = parseIP(base);
  if (!p) return false;
  if (bits === undefined) return true;
  const n = Number(bits);
  return Number.isInteger(n) && n >= 0 && n <= (p.v === 4 ? 32 : 128);
}
