// Aylık puantaj: JSON özet + Excel uyumlu CSV (UTF-8 BOM, ';' ayraç — Türkçe Excel varsayılanı).
import type { Env } from '../index.ts';
import { authenticate, contextFor, requireRole, visibleEmployeeIds, type Ctx } from '../lib/context.ts';
import { localClock } from '../lib/calendar.ts';
import { can, requirePerm } from '../lib/permissions.ts';
import { HttpError, corsHeaders, json, readJson } from '../lib/http.ts';
import { signJWT, verifyJWT, type Claims } from '../lib/jwt.ts';
import { isDue, monthRange, sha256hex, snapshotOf, statusOf, STATUS_TR, totalsOf, type SignoffStatus } from '../lib/signoff.ts';
import { latestSignoffs } from './timesheets.ts';
import { scopedEmployees, timesheet } from './attendance.ts';
import { leaveSums, leaveTypes, tenantToday } from './leaves.ts';
import { balanceOf, countDays } from '../lib/leave.ts';
import { loadCalendar } from '../lib/timesheet.ts';
import { personalForReport } from './profile.ts';
import { ACCOUNT_LABEL, DISABILITY_LABEL, EDU_LEVEL_LABEL, EDU_STATUS_LABEL, GENDER_LABEL, MARITAL_LABEL, MILITARY_LABEL } from '../lib/personal.ts';
import { isDate } from '../lib/time.ts';

const KIND_TR: Record<string, string> = { workday: 'İş günü', half_day: 'Yarım gün', weekend: 'Hafta sonu', holiday: 'Resmi tatil' };
const DOW_TR = ['', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

async function build(env: Env, c: Ctx | Claims, month: string) {
  const [from, to] = monthRange(month);
  const emps = await scopedEmployees(env, c as Ctx);
  const { cal, days } = await timesheet(env, c.tid, emps.map((e) => e.id), from, to, false);
  const today = localClock(Math.floor(Date.now() / 1000), cal.timezone).date;
  // Her çalışanın aylık onay durumu: son onaydaki iz ile bugünkü verinin izi karşılaştırılır
  const signed = await latestSignoffs(env, c.tid, month);
  const signoff = new Map<string, { status: SignoffStatus; at: number | null; note: string | null }>();
  for (const e of emps) {
    const latest = signed.get(e.id) ?? null;
    const hash = await sha256hex(JSON.stringify(snapshotOf(e.id, month, days.get(e.id)!)));
    signoff.set(e.id, { status: statusOf(latest, hash, isDue(month, today)), at: latest?.created_at ?? null, note: latest?.decision === 'disputed' ? latest.note : null });
  }
  return { from, to, cal, emps, days, today, signoff };
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  // CSV/formül enjeksiyonuna karşı: = + - @ ile başlayan metni tırnakla etkisizleştir
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[;"\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export async function reportRoutes(request: Request, env: Env, path: string): Promise<Response> {
  const url = new URL(request.url);

  // Çalışan raporu CSV (mobil uygulamadan): kısa ömürlü bağlantı, sütunlar kullanıcının yetkisine göre
  if (path === '/reports/employees.csv' && request.method === 'GET') {
    let claims: Claims & { scope?: string; kind?: string; sensitive?: boolean };
    try { claims = await verifyJWT(url.searchParams.get('t') ?? '', env.JWT_SECRET); } catch {
      throw new HttpError(401, 'Bağlantının süresi dolmuş; uygulamadan yeniden oluşturun');
    }
    if (claims.scope !== 'report' || claims.kind !== 'employees') throw new HttpError(401, 'Bağlantı geçersiz');
    const { ctx } = await contextFor(env, claims);
    requireRole(ctx, 'admin', 'hr', 'manager');
    requirePerm(ctx, 'report');
    const rep = await employeeReport(env, ctx, !!claims.sensitive);
    const full = rep.personal_access === 'full';
    const d = (v: string | null) => (v ? v.split('-').reverse().join('.') : '');
    const cols: [string, (r: Record<string, any>) => unknown][] = [
      ['Ad Soyad', (r) => `${r.first_name} ${r.last_name}`], ['Unvan', (r) => r.title], ['Birim', (r) => r.department_name],
      ['Yöneticisi', (r) => r.manager_name], ['İşyeri', (r) => r.workplace_name], ['E-posta (iş)', (r) => r.email], ['Telefon (iş)', (r) => r.phone],
      ['İşe giriş', (r) => d(r.hire_date)], ['Doğum tarihi', (r) => d(r.birth_date)], ['Sözleşme türü', (r) => WORK_TR[r.employment_type] ?? r.employment_type],
      ['Sözleşme bitişi', (r) => d(r.contract_end_date)], ['Çalışma şekli', (r) => MODE_TR[r.work_mode] ?? r.work_mode],
      ['Durum', (r) => (r.status === 'passive' ? 'Ayrıldı' : r.has_account ? 'Aktif' : 'Davet bekliyor')], ['Ayrılış tarihi', (r) => d(r.termination_date)],
      ['Kalan yıllık izin (gün)', (r) => String(r.annual_remaining).replace('.', ',')],
      ...(full ? [
        ['Cinsiyet', (r) => GENDER_LABEL[r.gender]], ['Uyruk', (r) => r.nationality], ['Askerlik durumu', (r) => MILITARY_LABEL[r.military_status]],
        ['Medeni hal', (r) => MARITAL_LABEL[r.marital_status]], ['Çocuk sayısı', (r) => r.children_count],
        ['Eğitim durumu', (r) => EDU_STATUS_LABEL[r.edu_status]], ['En yüksek eğitim', (r) => EDU_LEVEL_LABEL[r.edu_level]],
        ['Son eğitim kurumu', (r) => r.edu_school], ['Bölüm', (r) => r.edu_department],
        ['Adres', (r) => [r.address_line1, r.address_line2].filter(Boolean).join(' ')], ['Şehir', (r) => r.city], ['Ülke', (r) => r.country],
        ['Posta kodu', (r) => r.postal_code], ['Ev telefonu', (r) => r.home_phone],
      ] as [string, (r: Record<string, any>) => unknown][] : []),
      ['E-posta (kişisel)', (r) => r.personal_email], ['Telefon (kişisel)', (r) => r.personal_phone],
      ['Acil durum kişisi', (r) => r.emergency_name], ['Acil durum telefonu', (r) => r.emergency_phone], ['Yakınlık derecesi', (r) => r.emergency_relation],
      ...(full ? [
        ['Banka', (r) => r.bank_name], ['Hesap tipi', (r) => ACCOUNT_LABEL[r.account_type]], ['Özlük doluluk (%)', (r) => r.completion],
      ] as [string, (r: Record<string, any>) => unknown][] : []),
      ...(claims.sensitive ? [
        ['Kimlik numarası', (r) => r.national_id], ['Engel derecesi', (r) => DISABILITY_LABEL[r.disability]],
        ['Hesap numarası', (r) => r.account_no], ['IBAN', (r) => r.iban],
      ] as [string, (r: Record<string, any>) => unknown][] : []),
    ];
    const lines = [cols.map(([h]) => csvCell(h)).join(';'), ...rep.rows.map((r) => cols.map(([, f]) => csvCell(f(r))).join(';'))];
    return new Response('\uFEFF' + lines.join('\r\n'), {
      headers: {
        ...corsHeaders, 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="calisan-raporu-${rep.today}.csv"`,
      },
    });
  }

  // CSV indirme: tarayıcıda açılabilmesi için kısa ömürlü, yalnızca rapora özel bağlantı
  if (path === '/reports/attendance.csv' && request.method === 'GET') {
    const t = url.searchParams.get('t');
    if (!t) throw new HttpError(401, 'Bağlantı geçersiz');
    let claims: Claims & { scope?: string; month?: string };
    try {
      claims = await verifyJWT(t, env.JWT_SECRET);
    } catch {
      throw new HttpError(401, 'Bağlantının süresi dolmuş; uygulamadan yeniden oluşturun');
    }
    if (claims.scope !== 'report' || !claims.month) throw new HttpError(401, 'Bağlantı geçersiz');
    const ok = await env.DB.prepare(
      `SELECT 1 FROM users u JOIN tenants t ON t.id = u.tenant_id WHERE u.id = ? AND u.active = 1 AND t.status = 'active'`
    )
      .bind(claims.uid)
      .first();
    if (!ok) throw new HttpError(401, 'Hesap etkin değil');

    const { cal, emps, days, signoff } = await build(env, claims, claims.month);
    const header = ['Çalışan', 'Birim', 'Unvan', 'Tarih', 'Gün', 'Gün türü', 'Tatil', 'İlk giriş', 'Son çıkış',
      'Çalışılan (saat)', 'Geç kalma (dk)', 'Durum', 'Onay bekleyen', 'Çalışan aylık onayı', 'Onay zamanı'];
    const lines = [header.map(csvCell).join(';')];
    const hhmm = (ts: number | null) => {
      if (!ts) return '';
      const m = localClock(ts, cal.timezone).minutes;
      return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    };
    const today = localClock(Math.floor(Date.now() / 1000), cal.timezone).date;
    const stamp = (ts: number | null) => {
      if (!ts) return '';
      const l = localClock(ts, cal.timezone);
      return `${l.date} ${String(Math.floor(l.minutes / 60)).padStart(2, '0')}:${String(l.minutes % 60).padStart(2, '0')}`;
    };
    for (const e of emps) {
      const so = signoff.get(e.id)!;
      for (const d of [...days.get(e.id)!].reverse()) {
        if (d.date > today) continue; // gelecek günler puantaja yazılmaz
        const working = d.kind === 'workday' || d.kind === 'half_day';
        const state = d.first_in ? (d.missing_out ? 'Çıkış eksik' : d.open ? 'İçeride' : 'Geldi') : d.leave ? `İzinli (${d.leave.name})` : working ? 'Gelmedi' : '';
        lines.push([
          `${e.first_name} ${e.last_name}`, e.department_name, e.title, d.date,
          DOW_TR[new Date(`${d.date}T12:00:00Z`).getUTCDay() || 7], KIND_TR[d.kind], d.holiday_name,
          hhmm(d.first_in), hhmm(d.last_out),
          d.worked_seconds ? (d.worked_seconds / 3600).toFixed(2).replace('.', ',') : '',
          d.late_minutes || '', state, d.flagged || '', STATUS_TR[so.status], stamp(so.at),
        ].map(csvCell).join(';'));
      }
    }
    return new Response('﻿' + lines.join('\r\n'), {
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="puantaj-${claims.month}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const c = await authenticate(request, env);
  requireRole(c, 'admin', 'hr', 'manager');

  if (path === '/reports/link' && request.method === 'POST') {
    requirePerm(c, 'report');
    const b = await readJson<{ month?: string; kind?: 'attendance' | 'employees'; sensitive?: boolean }>(request);
    if (b.kind === 'employees') {
      // Hassas alan isteği bağlantı üretilirken de denetlenir (yetkisiz kişiye bağlantı verilmez)
      if (b.sensitive && !(isHRrole(c.role) && can(c, 'employees'))) throw new HttpError(403, 'Hassas kişisel bilgileri yalnızca İK rapora ekleyebilir');
      const t = await signJWT({ uid: c.uid, tid: c.tid, eid: c.eid, role: c.role, scope: 'report', kind: 'employees', sensitive: !!b.sensitive } as any, env.JWT_SECRET, 600);
      return json({ url: `${url.origin}/reports/employees.csv?t=${encodeURIComponent(t)}`, expires_in: 600 });
    }
    monthRange(String(b.month));
    const t = await signJWT({ uid: c.uid, tid: c.tid, eid: c.eid, role: c.role, scope: 'report', month: b.month } as any, env.JWT_SECRET, 600);
    return json({ url: `${url.origin}/reports/attendance.csv?t=${encodeURIComponent(t)}`, expires_in: 600 });
  }

  // Aylık özet (çalışan başına)
  if (path === '/reports/attendance' && request.method === 'GET') {
    const month = url.searchParams.get('month') ?? new Date().toISOString().slice(0, 7);
    const { from, to, emps, days, today, signoff } = await build(env, c, month);
    return json({
      month, from, to, today,
      due: isDue(month, today),
      rows: emps.map((e) => ({ ...e, ...totalsOf(days.get(e.id)!, today), signoff: signoff.get(e.id) })),
    });
  }

  // Çalışan raporu: tüm künye alanları (pasifler dahil), görünür çalışanlarla sınırlı
  if (path === '/reports/employees' && request.method === 'GET') {
    return json(await employeeReport(env, c, url.searchParams.get('sensitive') === '1'));
  }

  // İzin kullanım raporu: tarih aralığıyla kesişen talepler + çalışan/tür bazında aralık içindeki gün toplamı
  if (path === '/reports/leaves' && request.method === 'GET') {
    const from = url.searchParams.get('from') ?? '', to = url.searchParams.get('to') ?? '';
    if (!isDate(from) || !isDate(to) || to < from) throw new HttpError(400, 'from / to YYYY-AA-GG olmalı');
    if ((Date.parse(to) - Date.parse(from)) / 86400000 > 731) throw new HttpError(400, 'En fazla iki yıllık aralık seçilebilir');
    const visible = await visibleEmployeeIds(c, env);
    const scope = visible === 'all' ? '' : `AND r.employee_id IN (${visible.map(() => '?').join(',')})`;
    const { results } = await env.DB.prepare(
      `SELECT r.id, r.employee_id, r.start_date, r.end_date, r.half_day, r.days, r.status, r.note, r.created_at, r.decided_at, r.decision_note,
              t.id AS type_id, t.code AS type_code, t.name AS type_name, t.paid, t.counting,
              e.first_name, e.last_name, e.title, d.name AS department_name,
              COALESCE(de.first_name || ' ' || de.last_name, r.decided_by_ext) AS decided_by_name
       FROM leave_requests r JOIN leave_types t ON t.id = r.type_id JOIN employees e ON e.id = r.employee_id
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN users du ON du.id = r.decided_by LEFT JOIN employees de ON de.id = du.employee_id
       WHERE r.tenant_id = ? AND r.status IN ('approved','pending') AND r.start_date <= ? AND r.end_date >= ? ${scope}
       ORDER BY r.start_date`
    ).bind(c.tid, to, from, ...(visible === 'all' ? [] : visible)).all<Record<string, any>>();
    // Aralık dışına taşan izinlerde yalnızca aralık içindeki günler sayılır
    const cal = await loadCalendar(env, c.tid, from, to);
    for (const r of results) {
      const a = r.start_date < from ? from : r.start_date, b = r.end_date > to ? to : r.end_date;
      r.days_in_range = a === r.start_date && b === r.end_date ? r.days : countDays(a, b, cal, r.counting, !!r.half_day);
    }
    return json({ from, to, types: await leaveTypes(env, c.tid), rows: results });
  }

  // İzin bakiye raporu: yasal hak, kullanılan, bekleyen, kalan, bir sonraki hak ediş
  if (path === '/reports/leave-balances' && request.method === 'GET') {
    const emps = await scopedEmployees(env, c);
    const ids = emps.map((e) => e.id);
    const extra = new Map<string, { hire_date: string | null; birth_date: string | null }>();
    for (let i = 0; i < ids.length; i += 50) {
      const part = ids.slice(i, i + 50);
      const { results } = await env.DB.prepare(
        `SELECT id, hire_date, birth_date FROM employees WHERE id IN (${part.map(() => '?').join(',')})`
      ).bind(...part).all<{ id: string; hire_date: string | null; birth_date: string | null }>();
      for (const r of results) extra.set(r.id, r);
    }
    const today = await tenantToday(env, c.tid);
    const sums = await leaveSums(env, c.tid);
    return json({
      today,
      rows: emps.map((e) => ({ ...e, ...balanceOf(extra.get(e.id)!, today, sums.get(e.id) ?? { used: 0, pending: 0, adjustments: 0 }) })),
    });
  }

  throw new HttpError(404, 'Bulunamadı');
}

const WORK_TR: Record<string, string> = {
  full_time: 'Tam zamanlı', part_time: 'Yarı zamanlı', intern: 'Stajyer', contractor: 'Sözleşmeli',
  belirsiz_sureli: 'Belirsiz süreli', belirli_sureli: 'Belirli süreli', stajyer: 'Stajyer',
};
const MODE_TR: Record<string, string> = { ofis: 'Ofis', uzaktan: 'Uzaktan', hibrit: 'Hibrit', saha: 'Saha' };
const isHRrole = (r: string) => r === 'admin' || r === 'hr';

/** Çalışan raporu: tüm künye alanları (pasifler dahil) + yetkiye göre özlük alanları; görünür çalışanlarla sınırlı. */
async function employeeReport(env: Env, c: Ctx, sensitive: boolean) {
  const visible = await visibleEmployeeIds(c, env);
  const scope = visible === 'all' ? '' : `AND e.id IN (${visible.map(() => '?').join(',')})`;
  const { results } = await env.DB.prepare(
    `SELECT e.id, e.first_name, e.last_name, e.email, e.phone, e.title, e.status, e.hire_date, e.birth_date,
            e.employment_type, e.contract_end_date, e.work_mode, e.termination_date, e.termination_reason,
            d.name AS department_name, w.name AS workplace_name,
            (m.first_name || ' ' || m.last_name) AS manager_name, u.role, u.id IS NOT NULL AS has_account
     FROM employees e
     LEFT JOIN departments d ON d.id = e.department_id
     LEFT JOIN workplaces w ON w.id = e.workplace_id
     LEFT JOIN employees m ON m.id = e.manager_id
     LEFT JOIN users u ON u.employee_id = e.id
     WHERE e.tenant_id = ? ${scope} ORDER BY e.first_name, e.last_name`
  ).bind(c.tid, ...(visible === 'all' ? [] : visible)).all<Record<string, any>>();
  const today = await tenantToday(env, c.tid);
  const sums = await leaveSums(env, c.tid);
  const personal = await personalForReport(env, c, results, sensitive);
  return {
    today,
    personal_access: personal.access,
    rows: results.map((e) => ({
      ...e,
      ...personal.data.get(e.id),
      annual_remaining: balanceOf(e as any, today, sums.get(e.id) ?? { used: 0, pending: 0, adjustments: 0 }).remaining,
    })),
  };
}
