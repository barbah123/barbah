// Aylık puantaj: JSON özet + Excel uyumlu CSV (UTF-8 BOM, ';' ayraç — Türkçe Excel varsayılanı).
import type { Env } from '../index.ts';
import { authenticate, requireRole, type Ctx } from '../lib/context.ts';
import { localClock } from '../lib/calendar.ts';
import { can, requirePerm } from '../lib/permissions.ts';
import { HttpError, corsHeaders, json, readJson } from '../lib/http.ts';
import { signJWT, verifyJWT, type Claims } from '../lib/jwt.ts';
import { isDue, monthRange, sha256hex, snapshotOf, statusOf, STATUS_TR, totalsOf, type SignoffStatus } from '../lib/signoff.ts';
import { latestSignoffs } from './timesheets.ts';
import { scopedEmployees, timesheet } from './attendance.ts';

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
        const state = d.first_in ? (d.missing_out ? 'Çıkış eksik' : d.open ? 'İçeride' : 'Geldi') : working ? 'Gelmedi' : '';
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
    const b = await readJson<{ month?: string }>(request);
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

  throw new HttpError(404, 'Bulunamadı');
}
