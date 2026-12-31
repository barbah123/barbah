// Aylık puantaj onayı: özet (snapshot), parmak izi (SHA-256) ve durum hesabı. Saf fonksiyonlar; test edilir.
import { HttpError } from './http.ts';
import { addDays } from './time.ts';

export function monthRange(month: string): [string, string] {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new HttpError(400, 'month YYYY-AA olmalı');
  const from = `${month}-01`;
  const next = new Date(`${from}T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return [from, addDays(next.toISOString().slice(0, 10), -1)];
}

export const prevMonth = (month: string) => {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
};

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
export const monthName = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** Ay, son gününden itibaren onaya açılır. */
export const isDue = (month: string, today: string) => today >= monthRange(month)[1];

export interface DayLike {
  date: string; kind: string; holiday_name?: string | null;
  first_in: number | null; last_out: number | null; worked_seconds: number;
  late_minutes: number; missing_out: boolean; flagged: number;
  leave?: { code: string; name: string; half?: boolean } | null;
}

export interface MonthTotals {
  workdays: number; days_present: number; days_absent: number; worked_seconds: number;
  late_days: number; late_minutes: number; missing_out: number; flagged: number;
  days_leave: number;
}

export function totalsOf(days: DayLike[], today: string): MonthTotals {
  const ds = days.filter((d) => d.date <= today);
  const working = ds.filter((d) => d.kind === 'workday' || d.kind === 'half_day');
  return {
    workdays: working.length,
    days_present: ds.filter((d) => d.first_in).length,
    days_absent: working.filter((d) => !d.first_in && !d.flagged && !d.leave).length,
    worked_seconds: ds.reduce((a, d) => a + d.worked_seconds, 0),
    late_days: ds.filter((d) => d.late_minutes > 0).length,
    late_minutes: ds.reduce((a, d) => a + d.late_minutes, 0),
    missing_out: ds.filter((d) => d.missing_out).length,
    flagged: ds.reduce((a, d) => a + d.flagged, 0),
    days_leave: working.filter((d) => d.leave && !d.first_in).length,
  };
}

/** Çalışanın onayladığı şeyin kendisi: gün gün giriş, çıkış, süre. Sıra ve alanlar sabit (aynı veri = aynı iz). */
export function snapshotOf(employeeId: string, month: string, days: DayLike[]) {
  // Devam eden günün süresi her an artar: imzalanan iz bu yüzden değişmesin diye o gün süresiz (0) alınır.
  // Çıkış yapılınca gün kapanır ve iz değişir; o zaman yeniden onay istenir.
  const ds = [...days]
    .map((d) => ((d as DayLike & { open?: boolean }).open ? { ...d, worked_seconds: 0 } : d))
    .sort((a, b) => a.date.localeCompare(b.date));
  return {
    v: 1,
    employee_id: employeeId,
    month,
    // İzin bilgisi yalnızca varsa eklenir: izinsiz aylarda iz, izin modülünden önceki onaylarla aynı kalır
    days: ds.map((d) => {
      const t: unknown[] = [d.date, d.kind, d.first_in, d.last_out, d.worked_seconds, d.late_minutes, d.missing_out ? 1 : 0, d.flagged];
      if (d.leave) t.push(d.leave.code);
      return t;
    }),
    totals: legacyTotals(totalsOf(ds, '9999-12-31')),
  };
}

function legacyTotals(t: MonthTotals): Partial<MonthTotals> {
  const { days_leave, ...rest } = t;
  return days_leave ? t : rest;
}

export async function sha256hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export type SignoffStatus = 'not_due' | 'pending' | 'approved' | 'disputed' | 'changed' | 'answered';

/**
 * not_due: ay bitmedi · pending: onay bekliyor · approved: onaylandı · disputed: itiraz edildi
 * changed: onaydan sonra kayıtlar değişti, yeniden onay gerekli · answered: itiraz yanıtlandı, yeniden incelenmeli
 */
export function statusOf(
  latest: { decision: string; hash: string; resolved_at: number | null } | null,
  currentHash: string,
  due: boolean
): SignoffStatus {
  if (!latest) return due ? 'pending' : 'not_due';
  if (latest.decision === 'approved') return latest.hash === currentHash ? 'approved' : 'changed';
  if (latest.hash !== currentHash || latest.resolved_at) return 'answered';
  return 'disputed';
}

export const STATUS_TR: Record<SignoffStatus, string> = {
  not_due: 'Ay bitmedi', pending: 'Onay bekliyor', approved: 'Onaylandı', disputed: 'İtiraz edildi',
  changed: 'Yeniden onay gerekli', answered: 'İtiraz yanıtlandı',
};
