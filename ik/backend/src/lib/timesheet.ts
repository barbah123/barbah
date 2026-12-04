// Puantaj: olaylardan günlük satır üretir (çalışılan süre, geç kalma, tatil/hafta sonu).
import type { Env } from '../index.ts';
import { dayKind, localClock, parseHHMM, type DayKind, type HolidayInfo } from './calendar.ts';
import { dayRange, summarizeDay, type DaySummary } from './time.ts';

export interface TenantCalendar {
  timezone: string;
  country: string;
  workdays: number[];
  work_start: string;
  work_end: string;
  late_tolerance_min: number;
  holidays: Map<string, HolidayInfo>;
}

export async function loadCalendar(env: Env, tid: string, from: string, to: string): Promise<TenantCalendar> {
  const t = await env.DB.prepare(
    `SELECT timezone, country, workdays, work_start, work_end, late_tolerance_min FROM tenants WHERE id = ?`
  )
    .bind(tid)
    .first<{ timezone: string; country: string; workdays: string; work_start: string; work_end: string; late_tolerance_min: number }>();
  const { results } = await env.DB.prepare(
    `SELECT date, name, half_day FROM holidays
     WHERE date BETWEEN ? AND ? AND ((tenant_id IS NULL AND country = ?) OR tenant_id = ?)
     ORDER BY tenant_id IS NULL`
  )
    .bind(from, to, t?.country ?? 'TR', tid)
    .all<{ date: string; name: string; half_day: number }>();
  const holidays = new Map<string, HolidayInfo>();
  for (const h of results) if (!holidays.has(h.date)) holidays.set(h.date, { name: h.name, half_day: !!h.half_day });
  return {
    timezone: t?.timezone ?? 'Europe/Istanbul',
    country: t?.country ?? 'TR',
    workdays: JSON.parse(t?.workdays ?? '[1,2,3,4,5]'),
    work_start: t?.work_start ?? '09:00',
    work_end: t?.work_end ?? '18:00',
    late_tolerance_min: t?.late_tolerance_min ?? 10,
    holidays,
  };
}

export interface PunchLike {
  type: 'in' | 'out';
  ts: number;
  status: string;
}

export interface DayRow extends DaySummary {
  date: string;
  kind: DayKind;
  holiday_name: string | null;
  late_minutes: number;
  flagged: number;
}

export function buildDay(date: string, events: PunchLike[], cal: TenantCalendar, now: number): DayRow {
  const [, end] = dayRange(date, cal.timezone);
  const valid = events.filter((e) => e.status === 'accepted' || e.status === 'approved');
  const sum = summarizeDay(valid, end, now);
  const { kind, holiday } = dayKind(date, cal.workdays, cal.holidays, cal.country);
  let late = 0;
  const start = parseHHMM(cal.work_start);
  if (sum.first_in && start !== null && (kind === 'workday' || kind === 'half_day')) {
    const m = localClock(sum.first_in, cal.timezone).minutes;
    if (m > start + cal.late_tolerance_min) late = m - start;
  }
  return {
    date,
    kind,
    holiday_name: holiday?.name ?? null,
    ...sum,
    late_minutes: late,
    flagged: events.filter((e) => e.status === 'flagged').length,
  };
}
