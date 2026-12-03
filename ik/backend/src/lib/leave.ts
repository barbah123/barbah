// İzin hesapları: yasal yıllık izin hakkı, gün sayımı, bakiye. Saf fonksiyonlar; test edilir.
import { dayKind, type HolidayInfo } from './calendar.ts';
import { addDays } from './time.ts';

export interface LeaveTypeSeed {
  code: string; name: string; paid: 0 | 1; counting: 'workdays' | 'calendar'; uses_balance: 0 | 1; max_days: number | null;
}

/** Yeni şirketlerde hazır gelen izin türleri (4857 s. İş Kanunu ve ek madde 2). */
export const DEFAULT_LEAVE_TYPES: LeaveTypeSeed[] = [
  { code: 'annual', name: 'Yıllık izin', paid: 1, counting: 'workdays', uses_balance: 1, max_days: null },
  { code: 'excuse', name: 'Mazeret izni', paid: 1, counting: 'workdays', uses_balance: 0, max_days: null },
  { code: 'sick', name: 'Hastalık (rapor)', paid: 0, counting: 'calendar', uses_balance: 0, max_days: null },
  { code: 'unpaid', name: 'Ücretsiz izin', paid: 0, counting: 'calendar', uses_balance: 0, max_days: null },
  { code: 'marriage', name: 'Evlilik izni', paid: 1, counting: 'workdays', uses_balance: 0, max_days: 3 },
  { code: 'bereavement', name: 'Ölüm izni', paid: 1, counting: 'workdays', uses_balance: 0, max_days: 3 },
  { code: 'paternity', name: 'Babalık izni', paid: 1, counting: 'workdays', uses_balance: 0, max_days: 5 },
  { code: 'maternity', name: 'Doğum izni', paid: 0, counting: 'calendar', uses_balance: 0, max_days: 112 },
];

/** Tamamlanan hizmet yılına göre o yıl hak edilen yıllık izin (md. 53). */
export function annualDaysFor(serviceYears: number, ageAtAnniversary: number | null): number {
  if (serviceYears < 1) return 0;
  let d = serviceYears <= 5 ? 14 : serviceYears < 15 ? 20 : 26;
  if (ageAtAnniversary !== null && (ageAtAnniversary <= 18 || ageAtAnniversary >= 50)) d = Math.max(d, 20);
  return d;
}

const yearsBetween = (from: string, to: string) => {
  let y = Number(to.slice(0, 4)) - Number(from.slice(0, 4));
  if (to.slice(5) < from.slice(5)) y--;
  return y;
};

/** n'inci yıl dönümü (29 Şubat → 28 Şubat). */
export function anniversary(date: string, n: number): string {
  const y = Number(date.slice(0, 4)) + n;
  let md = date.slice(5);
  if (md === '02-29' && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0))) md = '02-28';
  return `${y}-${md}`;
}

export interface Entitlement { year: number; date: string; days: number }

/** İşe girişten bugüne her yıl dönümünde kazanılan yıllık izin. */
export function entitlements(hireDate: string | null, birthDate: string | null, today: string): Entitlement[] {
  if (!hireDate || hireDate > today) return [];
  const out: Entitlement[] = [];
  for (let n = 1; ; n++) {
    const date = anniversary(hireDate, n);
    if (date > today) break;
    out.push({ year: n, date, days: annualDaysFor(n, birthDate ? yearsBetween(birthDate, date) : null) });
  }
  return out;
}

export function nextEntitlement(hireDate: string | null, birthDate: string | null, today: string): Entitlement | null {
  if (!hireDate) return null;
  const n = Math.max(1, yearsBetween(hireDate, today) + 1);
  const date = anniversary(hireDate, n);
  return { year: n, date, days: annualDaysFor(n, birthDate ? yearsBetween(birthDate, date) : null) };
}

export interface Balance {
  hire_date: string | null; birth_date: string | null;
  service_years: number; earned: number; adjustments: number; used: number; pending: number;
  remaining: number; available: number; next: Entitlement | null;
}

export function balanceOf(
  emp: { hire_date: string | null; birth_date: string | null },
  today: string,
  sums: { used: number; pending: number; adjustments: number }
): Balance {
  const earned = entitlements(emp.hire_date, emp.birth_date, today).reduce((a, e) => a + e.days, 0);
  const remaining = earned + sums.adjustments - sums.used;
  return {
    hire_date: emp.hire_date, birth_date: emp.birth_date,
    service_years: emp.hire_date && emp.hire_date <= today ? yearsBetween(emp.hire_date, today) : 0,
    earned, adjustments: sums.adjustments, used: sums.used, pending: sums.pending,
    remaining, available: remaining - sums.pending,
    next: nextEntitlement(emp.hire_date, emp.birth_date, today),
  };
}

export interface CalendarLike { workdays: number[]; holidays: Map<string, HolidayInfo>; country: string }

/** Bir günün izinden düşen payı: iş günü 1, arife 0,5; hafta sonu ve resmi tatil 0 (yıllık izne sayılmaz). */
export function dayWeight(date: string, cal: CalendarLike, counting: 'workdays' | 'calendar'): number {
  if (counting === 'calendar') return 1;
  const { kind } = dayKind(date, cal.workdays, cal.holidays, cal.country);
  return kind === 'workday' ? 1 : kind === 'half_day' ? 0.5 : 0;
}

export function countDays(from: string, to: string, cal: CalendarLike, counting: 'workdays' | 'calendar', halfDay = false): number {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) n += dayWeight(d, cal, counting);
  return halfDay && from === to ? Math.min(n, 0.5) : n;
}

/** [a1,a2] ile [b1,b2] tarih aralıkları çakışıyor mu? */
export const overlaps = (a1: string, a2: string, b1: string, b2: string) => a1 <= b2 && b1 <= a2;

export const LEAVE_STATUS_TR: Record<string, string> = {
  pending: 'Onay bekliyor', approved: 'Onaylandı', rejected: 'Reddedildi', cancelled: 'İptal edildi',
};

/** "12 Kas – 14 Kas" gibi kısa aralık metni (bildirimler için). */
export function rangeText(from: string, to: string): string {
  const M = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  const f = (d: string) => `${Number(d.slice(8))} ${M[Number(d.slice(5, 7)) - 1]}`;
  return from === to ? f(from) : `${f(from)} – ${f(to)}`;
}
