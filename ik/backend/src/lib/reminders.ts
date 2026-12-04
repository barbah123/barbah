// Hatırlatma kararı (saf fonksiyon). Cron her birkaç dakikada bir çağırır; bir hatırlatma,
// ayarlanan saatten itibaren CATCH_UP_MIN dakika içinde "vadesi gelmiş" sayılır. Böylece cron
// bir-iki tur kaçırsa da bildirim gider; reminder_log tablosu aynı gün ikinci gönderimi engeller.
//
//  - Sabah (morning): iş gününde, henüz giriş yapmamış çalışanlara günde BİR kez.
//  - Akşam (evening): iş gününde, ayarlanan saatte (varsayılan 18:00) hâlâ içeride görünenlere.
//    Arife (yarım gün) günlerinde akşam hatırlatması 13:00'e çekilir.
import { dayKind, HALF_DAY_END_MIN, localClock, parseHHMM, type HolidayInfo } from './calendar.ts';

export const CATCH_UP_MIN = 90;

export interface ReminderSettings {
  timezone: string;
  country: string;
  workdays: number[];
  morning_reminder_enabled: boolean;
  morning_reminder_time: string;
  evening_reminder_enabled: boolean;
  evening_reminder_time: string;
}

export type ReminderKind = 'morning' | 'evening';

export function dueReminders(
  s: ReminderSettings,
  now: number,
  holidays: Map<string, HolidayInfo>
): { date: string; kinds: ReminderKind[] } {
  const clock = localClock(now, s.timezone);
  const { kind } = dayKind(clock.date, s.workdays, holidays, s.country);
  const kinds: ReminderKind[] = [];
  if (kind === 'workday' || kind === 'half_day') {
    const inWindow = (t: number | null) => t !== null && clock.minutes >= t && clock.minutes < t + CATCH_UP_MIN;
    if (s.morning_reminder_enabled && inWindow(parseHHMM(s.morning_reminder_time))) kinds.push('morning');
    if (s.evening_reminder_enabled) {
      let t = parseHHMM(s.evening_reminder_time);
      if (t !== null && kind === 'half_day') t = Math.min(t, HALF_DAY_END_MIN);
      if (inWindow(t)) kinds.push('evening');
    }
  }
  return { date: clock.date, kinds };
}

export const REMINDER_TEXT: Record<ReminderKind, { title: string; body: string }> = {
  morning: { title: 'Günaydın 👋', body: 'Bugün henüz işe giriş yapmadın. Ofisteysen tek dokunuşla giriş yap.' },
  evening: { title: 'Çıkış yapmayı unutma', body: 'Mesai bitti; hâlâ içeride görünüyorsun. Çıkıyorsan çıkış kaydını yap.' },
};
