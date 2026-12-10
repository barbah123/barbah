// Saat dilimi yardımcıları. Kayıtlar UTC saniye; günler şirketin saat diliminde hesaplanır.

export function tzOffsetSeconds(ts: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(ts * 1000));
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUTC = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round(asUTC / 1000 - ts);
}

export function localDate(ts: number, tz: string): string {
  const d = new Date((ts + tzOffsetSeconds(ts, tz)) * 1000);
  return d.toISOString().slice(0, 10);
}

export function isDate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}

// Yerel gün [başlangıç, bitiş) UTC saniye
export function dayRange(date: string, tz: string): [number, number] {
  const guess = Date.parse(`${date}T00:00:00Z`) / 1000;
  const start = guess - tzOffsetSeconds(guess, tz);
  const next = guess + 86400;
  const end = next - tzOffsetSeconds(next, tz);
  return [start, end];
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export interface PunchEvent {
  type: 'in' | 'out';
  ts: number;
}

export interface DaySummary {
  first_in: number | null;
  last_out: number | null;
  worked_seconds: number;
  open: boolean;          // içeride (çıkış yapılmamış)
  missing_out: boolean;   // geçmiş günde çıkış eksik
}

// Günün özeti: süre = son çıkış − ilk giriş. Gün içindeki ara çıkışlar (öğle, kısa dışarı çıkış)
// kayıtta görünür ama süreden düşülmez. Gün çıkışsız biterse "çıkış eksik" işaretlenir; süre o güne kadar
// alınmış son çıkışa göre hesaplanır (hiç çıkış yoksa 0) ve ertesi güne taşınmaz.
export function summarizeDay(events: PunchEvent[], dayEnd: number, now: number): DaySummary {
  const sorted = [...events].sort((a, b) => a.ts - b.ts);
  const firstIn = sorted.find((e) => e.type === 'in')?.ts ?? null;
  let lastOut: number | null = null;
  if (firstIn !== null) for (const e of sorted) if (e.type === 'out' && e.ts > firstIn) lastOut = e.ts;
  const lastEv = sorted.at(-1);
  const inside = firstIn !== null && lastEv?.type === 'in';
  const ongoing = inside && now < dayEnd;
  let worked = 0;
  if (firstIn !== null) {
    if (ongoing) worked = Math.max(0, now - firstIn);
    else if (lastOut !== null) worked = lastOut - firstIn;
  }
  return {
    first_in: firstIn,
    last_out: lastOut,
    worked_seconds: worked,
    open: ongoing,
    missing_out: inside && !ongoing,
  };
}
