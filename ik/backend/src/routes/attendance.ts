import { approvedLeaves } from './leaves.ts';
import type { Env } from '../index.ts';
import { audit, authenticate, canSeeEmployee, clientIp, requireRole, visibleEmployeeIds, type Ctx } from '../lib/context.ts';
import { can, requirePerm } from '../lib/permissions.ts';
import { HttpError, json, match, readJson, requireFields } from '../lib/http.ts';
import { approversOf, notifyEmployees } from '../lib/push.ts';
import { addDays, dayRange, isDate, localDate } from '../lib/time.ts';
import { buildDay, loadCalendar } from '../lib/timesheet.ts';
import { pickWorkplace, REASON_LABELS, type DeviceStatus, type Reason, type WorkplaceRule } from '../lib/verify.ts';
import { parseWorkplace } from './workplaces.ts';

const MIN_PUNCH_INTERVAL_S = 60;
const VALID = `status IN ('accepted','approved')`;

export interface EventRow {
  id: string; employee_id: string; type: 'in' | 'out'; ts: number; status: string; reasons: string;
  signals: string; source: string; note: string | null; workplace_id: string | null;
}

export async function tenantTz(env: Env, tid: string): Promise<string> {
  const t = await env.DB.prepare('SELECT timezone FROM tenants WHERE id = ?').bind(tid).first<{ timezone: string }>();
  return t?.timezone ?? 'Europe/Istanbul';
}

function present(e: EventRow) {
  const reasons = JSON.parse(e.reasons) as Reason[];
  return {
    ...e,
    reasons,
    reason_labels: reasons.map((r) => REASON_LABELS[r] ?? r),
    signals: JSON.parse(e.signals),
  };
}

async function lastValidEvent(env: Env, eid: string): Promise<EventRow | null> {
  return env.DB.prepare(
    `SELECT * FROM attendance_events WHERE employee_id = ? AND ${VALID} ORDER BY ts DESC LIMIT 1`
  )
    .bind(eid)
    .first<EventRow>();
}

export async function hasConsent(env: Env, tid: string, eid: string): Promise<boolean> {
  const r = await env.DB.prepare(
    `SELECT 1 FROM consents c JOIN tenants t ON t.id = c.tenant_id
     WHERE c.employee_id = ? AND c.tenant_id = ? AND c.kind = 'kvkk_attendance' AND c.version = t.kvkk_version LIMIT 1`
  )
    .bind(eid, tid)
    .first();
  return !!r;
}

// Çalışanların [from, to] günleri: puantaj satırları (+ istenirse olaylar)
export async function timesheet(env: Env, tid: string, employeeIds: string[], from: string, to: string, withEvents: boolean) {
  const cal = await loadCalendar(env, tid, from, to);
  const [start] = dayRange(from, cal.timezone);
  const [, end] = dayRange(to, cal.timezone);
  const byEmp = new Map<string, EventRow[]>();
  for (let i = 0; i < employeeIds.length; i += 50) {
    const ids = employeeIds.slice(i, i + 50);
    const { results } = await env.DB.prepare(
      `SELECT * FROM attendance_events WHERE tenant_id = ? AND ts >= ? AND ts < ?
       AND employee_id IN (${ids.map(() => '?').join(',')}) ORDER BY ts`
    )
      .bind(tid, start, end, ...ids)
      .all<EventRow>();
    for (const r of results) (byEmp.get(r.employee_id) ?? byEmp.set(r.employee_id, []).get(r.employee_id)!).push(r);
  }
  const now = Math.floor(Date.now() / 1000);
  // Onaylı izinler: izinli gün "gelmedi" sayılmaz
  const leaves = new Map<string, Awaited<ReturnType<typeof approvedLeaves>>>();
  for (let i = 0; i < employeeIds.length; i += 50) {
    for (const l of await approvedLeaves(env, tid, from, to, employeeIds.slice(i, i + 50))) {
      (leaves.get(l.employee_id) ?? leaves.set(l.employee_id, []).get(l.employee_id)!).push(l);
    }
  }
  const out = new Map<string, any[]>();
  for (const eid of employeeIds) {
    const evs = byEmp.get(eid) ?? [];
    const days = [];
    for (let d = to; d >= from; d = addDays(d, -1)) {
      const [s, e] = dayRange(d, cal.timezone);
      const mine = evs.filter((r) => r.ts >= s && r.ts < e);
      const row: any = buildDay(d, mine, cal, now);
      const working = row.kind === 'workday' || row.kind === 'half_day';
      const l = leaves.get(eid)?.find((x) => x.start_date <= d && x.end_date >= d && (working || x.counting === 'calendar'));
      if (l) row.leave = { code: l.code, name: l.name, paid: !!l.paid, half: !!l.half_day };
      if (withEvents) row.events = mine.map(present);
      days.push(row);
    }
    out.set(eid, days);
  }
  return { cal, days: out };
}

export async function attendanceRoutes(request: Request, env: Env, path: string, ctx: ExecutionContext): Promise<Response> {
  const c = await authenticate(request, env);
  const url = new URL(request.url);
  let p: Record<string, string> | null;

  // ── Çalışan: giriş / çıkış ────────────────────────────────────────────
  if (path === '/attendance/punch' && request.method === 'POST') {
    if (!(await hasConsent(env, c.tid, c.eid))) {
      throw new HttpError(428, 'Giriş-çıkış kaydı için KVKK aydınlatma metnini onaylamanız gerekiyor');
    }
    const b = await readJson<Record<string, any>>(request);
    const now = Math.floor(Date.now() / 1000);
    const last = await lastValidEvent(env, c.eid);

    const type: 'in' | 'out' = b.type === 'in' || b.type === 'out' ? b.type : last?.type === 'in' ? 'out' : 'in';
    if (last && now - last.ts < MIN_PUNCH_INTERVAL_S) throw new HttpError(429, 'Çok sık deneme; bir dakika bekleyin');
    if (type === 'in' && last?.type === 'in') throw new HttpError(409, 'Zaten giriş yapılmış; önce çıkış yapın');
    if (type === 'out' && last?.type !== 'in') throw new HttpError(409, 'Açık bir giriş kaydı yok');

    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const deviceUid = typeof b.device_uid === 'string' ? b.device_uid.slice(0, 100) : null;
    let deviceStatus: DeviceStatus = 'none';
    if (deviceUid) {
      const dev = await env.DB.prepare(`SELECT status FROM devices WHERE tenant_id = ? AND device_uid = ? AND employee_id = ?`)
        .bind(c.tid, deviceUid, c.eid)
        .first<{ status: DeviceStatus }>();
      deviceStatus = dev?.status ?? 'none';
    }

    const emp = await env.DB.prepare('SELECT workplace_id FROM employees WHERE id = ?').bind(c.eid).first<{ workplace_id: string | null }>();
    const { results: wpRows } = await env.DB.prepare(
      emp?.workplace_id ? 'SELECT * FROM workplaces WHERE id = ? AND tenant_id = ?' : 'SELECT * FROM workplaces WHERE tenant_id = ?'
    )
      .bind(...(emp?.workplace_id ? [emp.workplace_id, c.tid] : [c.tid]))
      .all<any>();
    const wps: WorkplaceRule[] = wpRows.map(parseWorkplace);

    const sig = {
      ip: clientIp(request),
      bssid: typeof b.bssid === 'string' ? b.bssid : null,
      lat: num(b.lat),
      lng: num(b.lng),
      accuracy_m: num(b.accuracy_m),
      is_mocked: b.is_mocked === true,
      device_status: deviceStatus,
    };
    const { wp, decision } = pickWorkplace(wps, sig);

    // Ayarlar → Konum doğrulama: "doğrulanamayan kaydı reddet" seçiliyse kayıt hiç oluşturulmaz.
    if (decision.status === 'flagged') {
      const t = await env.DB.prepare('SELECT unverified_policy FROM tenants WHERE id = ?').bind(c.tid).first<{ unverified_policy: string }>();
      if (t?.unverified_policy === 'reject') {
        throw new HttpError(
          422,
          `Kayıt doğrulanamadı (${decision.reasons.map((r) => REASON_LABELS[r]).join(', ')}). İşyerinde olduğunuzdan emin olup tekrar deneyin.`
        );
      }
    }

    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO attendance_events
       (id, tenant_id, employee_id, workplace_id, type, ts, source, status, reasons, signals,
        lat, lng, accuracy_m, ip, ssid, bssid, device_uid, note)
       VALUES (?, ?, ?, ?, ?, ?, 'app', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id, c.tid, c.eid, wp?.id ?? null, type, now, decision.status,
        JSON.stringify(decision.reasons), JSON.stringify(decision.signals),
        sig.lat, sig.lng, sig.accuracy_m, sig.ip,
        typeof b.ssid === 'string' ? b.ssid.slice(0, 64) : null, sig.bssid, deviceUid,
        typeof b.note === 'string' ? b.note.slice(0, 500) : null
      )
      .run();

    if (decision.status === 'flagged') {
      ctx.waitUntil(
        (async () => {
          const me = await env.DB.prepare('SELECT first_name, last_name FROM employees WHERE id = ?')
            .bind(c.eid)
            .first<{ first_name: string; last_name: string }>();
          await notifyEmployees(env, c.tid, await approversOf(env, c.tid, c.eid), {
            title: 'Onay bekleyen giriş-çıkış',
            body: `${me?.first_name} ${me?.last_name}: ${type === 'in' ? 'giriş' : 'çıkış'} doğrulanamadı (${decision.reasons
              .map((r) => REASON_LABELS[r])
              .join(', ')})`,
            data: { screen: 'Review' },
          });
        })().catch((e) => console.error(e))
      );
    }
    const row = await env.DB.prepare('SELECT * FROM attendance_events WHERE id = ?').bind(id).first<EventRow>();
    return json(present(row!), 201);
  }

  // Bugünkü durum (ana ekran)
  if (path === '/attendance/today' && request.method === 'GET') {
    const tz = await tenantTz(env, c.tid);
    const today = localDate(Math.floor(Date.now() / 1000), tz);
    const { days } = await timesheet(env, c.tid, [c.eid], today, today, true);
    const last = await lastValidEvent(env, c.eid);
    return json({
      ...days.get(c.eid)![0],
      next_action: last?.type === 'in' ? 'out' : 'in',
      open_since: last?.type === 'in' ? last.ts : null,
    });
  }

  // Bir çalışanın geçmişi (kendisi, yöneticisi veya İK)
  if (path === '/attendance/history' && request.method === 'GET') {
    const tz = await tenantTz(env, c.tid);
    const eid = url.searchParams.get('employee_id') ?? c.eid;
    if (!(await canSeeEmployee(c, env, eid))) throw new HttpError(403, 'Bu çalışanı görme yetkiniz yok');
    const to = url.searchParams.get('to') ?? localDate(Math.floor(Date.now() / 1000), tz);
    const from = url.searchParams.get('from') ?? addDays(to, -29);
    if (!isDate(from) || !isDate(to) || from > to) throw new HttpError(400, 'Geçersiz tarih aralığı');
    if (Date.parse(to) - Date.parse(from) > 92 * 86400_000) throw new HttpError(400, 'En fazla 92 günlük aralık');
    const { days } = await timesheet(env, c.tid, [eid], from, to, true);
    return json(days.get(eid));
  }

  // ── Yönetici / İK ────────────────────────────────────────────────────
  if (path === '/attendance/daily' && request.method === 'GET') {
    requireRole(c, 'admin', 'hr', 'manager');
    const tz = await tenantTz(env, c.tid);
    const date = url.searchParams.get('date') ?? localDate(Math.floor(Date.now() / 1000), tz);
    if (!isDate(date)) throw new HttpError(400, 'Geçersiz tarih');
    const emps = await scopedEmployees(env, c);
    const { cal, days } = await timesheet(env, c.tid, emps.map((e) => e.id), date, date, true);
    const rows = emps.map((emp) => {
      const { events, ...d } = days.get(emp.id)![0];
      return {
        ...emp, ...d,
        state: d.open ? 'iceride' : d.first_in ? 'cikti' : d.leave ? 'izinli' : 'gelmedi',
        // Panelde satır açılınca gösterilen hareketler (konum/IP gibi ayrıntılar olmadan)
        events: (events as any[]).map((e) => ({ id: e.id, type: e.type, ts: e.ts, status: e.status, source: e.source, reason_labels: e.reason_labels })),
      };
    });
    const workday = rows[0] ? rows[0].kind === 'workday' || rows[0].kind === 'half_day' : true;
    return json({
      date,
      kind: rows[0]?.kind ?? null,
      holiday_name: rows[0]?.holiday_name ?? null,
      work_start: cal.work_start,
      work_end: cal.work_end,
      totals: {
        employees: rows.length,
        present: rows.filter((r) => r.first_in).length,
        inside: rows.filter((r) => r.open).length,
        absent: workday ? rows.filter((r) => !r.first_in && !r.flagged && !r.leave).length : 0,
        leave: rows.filter((r) => r.leave && !r.first_in).length,
        late: rows.filter((r) => r.late_minutes > 0).length,
        flagged: rows.reduce((a, r) => a + r.flagged, 0),
      },
      rows,
    });
  }

  // Onay bekleyen (doğrulanamayan) kayıtlar
  if (path === '/attendance/review' && request.method === 'GET') {
    requireRole(c, 'admin', 'hr', 'manager');
    if (!can(c, 'review')) return json([]);
    const visible = await visibleEmployeeIds(c, env);
    const scoped = visible === 'all' ? [] : visible.filter((id) => id !== c.eid); // kendi kaydını onaylayamaz
    if (visible !== 'all' && !scoped.length) return json([]);
    const scope = visible === 'all' ? '' : `AND a.employee_id IN (${scoped.map(() => '?').join(',')})`;
    const { results } = await env.DB.prepare(
      `SELECT a.*, e.first_name || ' ' || e.last_name AS employee_name
       FROM attendance_events a JOIN employees e ON e.id = a.employee_id
       WHERE a.tenant_id = ? AND a.status = 'flagged' ${scope} ORDER BY a.ts DESC LIMIT 200`
    )
      .bind(c.tid, ...scoped)
      .all<EventRow & { employee_name: string }>();
    return json(results.map(present));
  }

  if ((p = match('/attendance/:id/review', path)) && request.method === 'POST') {
    requireRole(c, 'admin', 'hr', 'manager');
    requirePerm(c, 'review');
    const b = await readJson<Record<string, string>>(request);
    if (b.decision !== 'approve' && b.decision !== 'reject') throw new HttpError(400, 'decision: approve | reject');
    const ev = await env.DB.prepare(`SELECT employee_id, status, type, ts FROM attendance_events WHERE id = ? AND tenant_id = ?`)
      .bind(p.id, c.tid)
      .first<{ employee_id: string; status: string; type: string; ts: number }>();
    if (!ev) throw new HttpError(404, 'Kayıt bulunamadı');
    if (ev.employee_id === c.eid && c.role !== 'admin') throw new HttpError(403, 'Kendi kaydınızı onaylayamazsınız');
    if (!(await canSeeEmployee(c, env, ev.employee_id))) throw new HttpError(403, 'Bu çalışanı görme yetkiniz yok');
    if (ev.status !== 'flagged') throw new HttpError(409, 'Bu kayıt zaten sonuçlandırılmış');
    await env.DB.prepare(
      `UPDATE attendance_events SET status = ?, reviewed_by = ?, reviewed_at = unixepoch(),
       note = COALESCE(?, note) WHERE id = ?`
    )
      .bind(b.decision === 'approve' ? 'approved' : 'rejected', c.uid, b.note ?? null, p.id)
      .run();
    await audit(env, c, `review_${b.decision}`, 'attendance', p.id, b);
    ctx.waitUntil(
      notifyEmployees(env, c.tid, [ev.employee_id], {
        title: b.decision === 'approve' ? 'Kaydınız onaylandı' : 'Kaydınız reddedildi',
        body: `${ev.type === 'in' ? 'Giriş' : 'Çıkış'} kaydınız yöneticiniz tarafından ${b.decision === 'approve' ? 'onaylandı' : 'reddedildi'}.`,
        data: { screen: 'History' },
      }).catch((e) => console.error(e))
    );
    return json({ ok: true });
  }

  // Unutulan giriş/çıkış için İK manuel kayıt (ts: unix saniye veya date + time "HH:MM")
  if (path === '/attendance/manual' && request.method === 'POST') {
    requireRole(c, 'admin', 'hr');
    const b = await readJson<Record<string, any>>(request);
    requireFields(b, ['employee_id', 'type', 'note']);
    if (b.type !== 'in' && b.type !== 'out') throw new HttpError(400, 'type: in | out');
    const emp = await env.DB.prepare(`SELECT 1 FROM employees WHERE id = ? AND tenant_id = ?`).bind(b.employee_id, c.tid).first();
    if (!emp) throw new HttpError(404, 'Çalışan bulunamadı');
    let ts: number;
    if (typeof b.ts === 'number') ts = Math.floor(b.ts);
    else {
      if (!isDate(b.date) || !/^\d{2}:\d{2}$/.test(String(b.time))) throw new HttpError(400, 'ts veya date + time (SS:DD) gerekli');
      const tz = await tenantTz(env, c.tid);
      const [h, m] = String(b.time).split(':').map(Number);
      ts = dayRange(b.date, tz)[0] + h * 3600 + m * 60;
    }
    if (ts > Math.floor(Date.now() / 1000) + 300) throw new HttpError(400, 'Gelecek zamana kayıt girilemez');
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO attendance_events (id, tenant_id, employee_id, type, ts, source, status, note, created_by, reviewed_by, reviewed_at)
       VALUES (?, ?, ?, ?, ?, 'manual', 'approved', ?, ?, ?, unixepoch())`
    )
      .bind(id, c.tid, b.employee_id, b.type, ts, String(b.note).slice(0, 500), c.uid, c.uid)
      .run();
    await audit(env, c, 'manual_punch', 'attendance', id, b);
    return json({ id }, 201);
  }

  throw new HttpError(404, 'Bulunamadı');
}

export async function scopedEmployees(env: Env, c: Ctx) {
  const visible = await visibleEmployeeIds(c, env);
  const inList = visible === 'all' ? '' : `AND e.id IN (${visible.map(() => '?').join(',')})`;
  const { results } = await env.DB.prepare(
    `SELECT e.id, e.first_name, e.last_name, e.title, d.name AS department_name
     FROM employees e LEFT JOIN departments d ON d.id = e.department_id
     WHERE e.tenant_id = ? AND e.status = 'active' ${inList} ORDER BY e.first_name, e.last_name`
  )
    .bind(c.tid, ...(visible === 'all' ? [] : visible))
    .all<{ id: string; first_name: string; last_name: string; title: string | null; department_name: string | null }>();
  return results;
}
