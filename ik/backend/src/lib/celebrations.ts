// Doğum günleri, iş yıldönümleri ve bugün izinli olanlar (ana ekran) + giriş anındaki kutlama bildirimi.
// Doğum yılı/yaş hiçbir yerde gösterilmez; yalnızca gün ve ay kullanılır.
import type { Env } from '../index.ts';
import { addDays } from './time.ts';

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** "AA-GG" yıldönümü `today`den kaç gün sonra (0 = bugün), en fazla `within` gün; değilse null. */
export function daysUntil(mmdd: string, today: string, within: number): number | null {
  for (let i = 0; i <= within; i++) {
    const d = addDays(today, i);
    const md = d.slice(5);
    // 29 Şubat doğumlular artık olmayan yıllarda 28 Şubat'ta kutlanır
    if (mmdd === md || (mmdd === '02-29' && md === '02-28' && !isLeap(Number(d.slice(0, 4))))) return i;
  }
  return null;
}

/** Türkçe ilgi hâli eki: Bahadır'ın, Ayşe'nin, Umut'un, Gül'ün, Duru'nun */
export function genitive(name: string): string {
  const n = name.trim();
  const vowels = [...n.toLocaleLowerCase('tr')].filter((ch) => 'aeıioöuü'.includes(ch));
  const last = vowels[vowels.length - 1] ?? 'e';
  const v = 'aı'.includes(last) ? 'ı' : 'ei'.includes(last) ? 'i' : 'ou'.includes(last) ? 'u' : 'ü';
  const endsVowel = 'aeıioöuü'.includes(n.slice(-1).toLocaleLowerCase('tr'));
  return `${n}'${endsVowel ? 'n' : ''}${v}n`;
}

/** "Bahadır", "Bahadır ve Ayşe", "Bahadır, Ayşe ve Can" */
export function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} ve ${names[names.length - 1]}`;
}

type Person = { id: string; first_name: string; last_name: string; title: string | null; department_name: string | null };
export interface Highlights {
  birthdays: (Person & { day: string; in_days: number })[];
  anniversaries: (Person & { day: string; in_days: number; years: number })[];
  on_leave: (Person & { until: string; half_day: boolean; leave_name: string | null })[];
}

export async function highlights(env: Env, tid: string, today: string, opts: { within?: number; showLeaveType?: boolean } = {}): Promise<Highlights> {
  const within = opts.within ?? 14;
  const { results } = await env.DB.prepare(
    `SELECT e.id, e.first_name, e.last_name, e.title, e.birth_date, e.hire_date, d.name AS department_name
     FROM employees e LEFT JOIN departments d ON d.id = e.department_id
     WHERE e.tenant_id = ? AND e.status = 'active'`
  ).bind(tid).all<Person & { birth_date: string | null; hire_date: string | null }>();
  const person = (r: Person): Person => ({ id: r.id, first_name: r.first_name, last_name: r.last_name, title: r.title, department_name: r.department_name });

  const birthdays: Highlights['birthdays'] = [];
  const anniversaries: Highlights['anniversaries'] = [];
  for (const r of results) {
    if (r.birth_date) {
      const n = daysUntil(r.birth_date.slice(5), today, within);
      if (n != null) birthdays.push({ ...person(r), day: addDays(today, n).slice(5), in_days: n });
    }
    if (r.hire_date && r.hire_date < today) {
      const n = daysUntil(r.hire_date.slice(5), today, within);
      if (n != null) {
        const years = Number(addDays(today, n).slice(0, 4)) - Number(r.hire_date.slice(0, 4));
        if (years >= 1) anniversaries.push({ ...person(r), day: addDays(today, n).slice(5), in_days: n, years });
      }
    }
  }
  const byDay = (a: { in_days: number; first_name: string }, b: { in_days: number; first_name: string }) =>
    a.in_days - b.in_days || a.first_name.localeCompare(b.first_name, 'tr');
  birthdays.sort(byDay);
  anniversaries.sort(byDay);

  const { results: leaves } = await env.DB.prepare(
    `SELECT r.employee_id, MAX(r.end_date) AS until, MAX(r.half_day) AS half_day, MIN(t.name) AS leave_name
     FROM leave_requests r JOIN leave_types t ON t.id = r.type_id
     WHERE r.tenant_id = ? AND r.status = 'approved' AND r.start_date <= ? AND r.end_date >= ?
     GROUP BY r.employee_id`
  ).bind(tid, today, today).all<{ employee_id: string; until: string; half_day: number; leave_name: string }>();
  const byId = new Map(results.map((r) => [r.id, r]));
  const on_leave = leaves
    .filter((l) => byId.has(l.employee_id))
    .map((l) => ({
      ...person(byId.get(l.employee_id)!),
      until: l.until,
      half_day: !!l.half_day,
      // İzin türü (ör. hastalık) özel bilgidir: yalnızca İK görür
      leave_name: opts.showLeaveType ? l.leave_name : null,
    }))
    .sort((a, b) => a.first_name.localeCompare(b.first_name, 'tr'));

  return { birthdays, anniversaries, on_leave };
}

/** Günün ilk girişinde çalışana gidecek kutlama bildirimi (yoksa null) */
export function celebrationMessage(h: Pick<Highlights, 'birthdays' | 'anniversaries'>, meId: string, company: string) {
  const bToday = h.birthdays.filter((b) => b.in_days === 0);
  const aToday = h.anniversaries.filter((a) => a.in_days === 0);
  const mine = bToday.find((b) => b.id === meId);
  const myAnniv = aToday.find((a) => a.id === meId);
  const others = bToday.filter((b) => b.id !== meId).map((b) => b.first_name);
  const lines: string[] = [];
  let title = '';
  if (mine) { title = `🎂 Doğum günün kutlu olsun ${mine.first_name}!`; lines.push(`${company} ailesi olarak iyi ki varsın.`); }
  if (myAnniv) {
    if (!title) title = `🎉 ${myAnniv.years}. yılın kutlu olsun ${myAnniv.first_name}!`;
    else lines.push(`Bugün şirketteki ${myAnniv.years}. yılın da kutlu olsun!`);
    if (!mine) lines.push(`${company} ailesinde ${myAnniv.years} yılı geride bıraktın, teşekkürler!`);
  }
  if (others.length) {
    const t = `🎂 Bugün ${genitive(joinNames(others))} doğum günü`;
    if (!title) { title = t; lines.push('Kutlamayı unutma!'); } else lines.push(`${t.slice(3)}.`);
  }
  if (!title) return null;
  return { title, body: lines.join(' ') };
}
