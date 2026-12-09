// İş günü / tatil hesabı ve şirketin yerel saati.
import { tzOffsetSeconds } from './time.ts';

export interface HolidayInfo {
  name: string;
  half_day: boolean; // arife: öğleden sonra tatil (13:00)
}

// Türkiye'de tarihi sabit resmi tatiller (2429 sayılı kanun). Dini bayramlar DB'de.
const TR_FIXED: Record<string, HolidayInfo> = {
  '01-01': { name: 'Yılbaşı', half_day: false },
  '04-23': { name: 'Ulusal Egemenlik ve Çocuk Bayramı', half_day: false },
  '05-01': { name: 'Emek ve Dayanışma Günü', half_day: false },
  '05-19': { name: 'Atatürk’ü Anma, Gençlik ve Spor Bayramı', half_day: false },
  '07-15': { name: 'Demokrasi ve Millî Birlik Günü', half_day: false },
  '08-30': { name: 'Zafer Bayramı', half_day: false },
  '10-28': { name: 'Cumhuriyet Bayramı Arifesi', half_day: true },
  '10-29': { name: 'Cumhuriyet Bayramı', half_day: false },
};

export function fixedHoliday(date: string, country = 'TR'): HolidayInfo | null {
  if (country !== 'TR') return null;
  return TR_FIXED[date.slice(5)] ?? null;
}

export interface LocalClock {
  date: string;     // YYYY-MM-DD
  minutes: number;  // gün içindeki dakika (0–1439)
  isoDow: number;   // 1=Pzt … 7=Paz
}

export function localClock(ts: number, tz: string): LocalClock {
  const d = new Date((ts + tzOffsetSeconds(ts, tz)) * 1000);
  const dow = d.getUTCDay();
  return {
    date: d.toISOString().slice(0, 10),
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
    isoDow: dow === 0 ? 7 : dow,
  };
}

export function isoDow(date: string): number {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

export function parseHHMM(s: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function fmtHHMM(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export type DayKind = 'workday' | 'half_day' | 'weekend' | 'holiday';

export function dayKind(
  date: string,
  workdays: number[],
  extra: Map<string, HolidayInfo>,
  country = 'TR'
): { kind: DayKind; holiday: HolidayInfo | null } {
  const h = extra.get(date) ?? fixedHoliday(date, country);
  if (!workdays.includes(isoDow(date))) return { kind: 'weekend', holiday: h };
  if (h) return { kind: h.half_day ? 'half_day' : 'holiday', holiday: h };
  return { kind: 'workday', holiday: null };
}

export const HALF_DAY_END_MIN = 13 * 60;
