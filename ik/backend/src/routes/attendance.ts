import { approvedLeaves } from './leaves.ts';
import type { Env } from '../index.ts';
import { audit, authenticate, canSeeEmployee, clientIp, requireRole, visibleEmployeeIds, type Ctx } from '../lib/context.ts';
import { can, requirePerm } from '../lib/permissions.ts';
import { HttpError, json, match, readJson, requireFields } from '../lib/http.ts';
import { approversOf, notifyEmployees } from '../lib/push.ts';
import { addDays, dayRange, isDate, localDate } from '../lib/time.ts';
import { buildDay, loadCalendar } from '../lib/timesheet.ts';
import { autoGate, pickWorkplace, REASON_LABELS, type DeviceStatus, type Reason, type WorkplaceRule } from '../lib/verify.ts';
import { workplacesFor } from './workplaces.ts';
import { celebrationMessage, highlights } from '../lib/celebrations.ts';

const MIN_PUNCH_INTERVAL_S = 60;

export interface EventRow {
  id: string; employee_id: string; type: 'in' | 'out'; ts: number; status: string; reasons: string;
  signals: string; source: string; note: string | null; workplace_id: string | null;
  auto: number; original_ts: number | null; edited_at: number | null;
}

// Otomatik çıkıştan sonra bu süre içinde yeniden giriş olursa (bölge sınırında GPS kayması,
// kapı önüne kısa çıkış) çıkış yok sayılır ve gün kesintisiz devam eder.
const AUTO_BOUNCE_S = 10 * 60;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function tenantTz(env: Env, tid: string): Promise<string> {
  const t = await env.DB.prepare('SELECT timezone FROM tenants WHERE id = ?').bind(tid).first<{ timezone: string }>();
  return t?.timezone ?? 'Europe/Istanbul';
}

function present(e: EventRow) {
  const reasons = JSON.parse(e.reasons) as Reason[];
  return {
    ...e,
    auto: !!e.auto,
    reasons,
    reason_labels: reasons.map((r) => REASON_LABELS[r] ?? r),
    signals: JSON.parse(e.signals),
  };
}

// Bugünün (şirket saat dilimi) son geçerli kaydı. Gün çıkışsız bittiyse açık giriş ertesi güne taşınmaz.
/** Günün son kaydı (onay bekleyenler dahil, reddedilenler hariç): içeride/dışarıda durumu buna göre */
async function lastOpenEventToday(env: Env, eid: string, dayStart: number): Promise<EventRow | null> {
  return env.DB.prepare(
    `SELECT * FROM attendance_events WHERE employee_id = ? AND ts >= ? AND status <> 'rejected' ORDER BY ts DESC LIMIT 1`
  )
    .bind(eid, dayStart)
    .first<EventRow>();
}

/** SS:DD → o günün (şirket saat dilimi) unix saniyesi */
function atTime(date: string, hhmm: string, tz: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return dayRange(date, tz)[0] + h * 3600 + m * 60;
}

/** Yönetici/İK bu çalışanın kayıtlarını düzeltebilir mi? (müdür: ekibi, 'review' yetkisiyle; kendi kaydını yalnızca yönetici) */
async function requireCanFix(c: Ctx, env: Env, employeeId: string) {
  requireRole(c, 'admin', 'hr', 'manager');
  if (c.role === 'manager') requirePerm(c, 'review');
  if (employeeId === c.eid && c.role !== 'admin') throw new HttpError(403, 'Kendi kaydınızı düzeltemezsiniz; düzeltme talebi bırakın');
  if (!(await canSeeEmployee(c, env, employeeId))) throw new HttpError(403, 'Bu çalışanı görme yetkiniz yok');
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
    const tz = await tenantTz(env, c.tid);
    const [dayStart] = dayRange(localDate(now, tz), tz);
    // Onaya düşmüş bir giriş de "içeride" sayılır: aksi halde çıkış "açık giriş yok" diye alınmıyordu
    const last = await lastOpenEventToday(env, c.eid, dayStart);
    // Otomatik kayıt: telefon işyeri bölgesine girince / çıkınca uygulama arka planda gönderir.
    // Beklenen durumlar (zaten içeride, kısa süre önce kayıt) hata değil, "atlandı" olarak döner.
    const auto = b.trigger === 'geofence';
    const skip = (message: string, extra: Record<string, unknown> = {}) => json({ skipped: true, message, ...extra });
    if (auto) {
      const t = await env.DB.prepare('SELECT auto_attendance_enabled FROM tenants WHERE id = ?').bind(c.tid).first<{ auto_attendance_enabled: number }>();
      if (!t?.auto_attendance_enabled) return skip('Otomatik giriş-çıkış şirketinizde kapalı', { disabled: true });
      if (b.type !== 'in' && b.type !== 'out') throw new HttpError(400, 'type: in | out');
    }

    const type: 'in' | 'out' = b.type === 'in' || b.type === 'out' ? b.type : last?.type === 'in' ? 'out' : 'in';
    if (auto && type === 'in' && last?.type === 'out' && last.auto && now - last.ts < AUTO_BOUNCE_S) {
      await env.DB.prepare(`UPDATE attendance_events SET status = 'rejected', note = ? WHERE id = ?`)
        .bind('Kısa süreli otomatik çıkış; yeniden girişle yok sayıldı', last.id)
        .run();
      return skip('Kısa çıkış yok sayıldı, gün devam ediyor', { resumed: true });
    }
    if (auto) {
      // Doğrulanamayıp onay bekleyen bir otomatik kayıt varsa, bölgeye her girişte yenisi üretilmez.
      const pend = await env.DB.prepare(
        `SELECT type FROM attendance_events WHERE employee_id = ? AND ts >= ? AND status <> 'rejected' ORDER BY ts DESC LIMIT 1`
      )
        .bind(c.eid, dayStart)
        .first<{ type: string }>();
      if (pend && pend.type === type) return skip(type === 'in' ? 'Giriş kaydı onay bekliyor' : 'Çıkış kaydı onay bekliyor');
    }
    if (last && now - last.ts < MIN_PUNCH_INTERVAL_S) {
      if (auto) return skip('Kısa süre önce kayıt alındı');
      throw new HttpError(429, 'Çok sık deneme; bir dakika bekleyin');
    }
    if (type === 'in' && last?.type === 'in') {
      if (auto) return skip('Zaten içeridesiniz');
      throw new HttpError(409, 'Zaten giriş yapılmış; önce çıkış yapın');
    }
    if (type === 'out' && last?.type !== 'in') {
      if (auto) return skip('Bugün açık giriş yok');
      throw new HttpError(409, 'Bugün açık bir giriş kaydı yok');
    }

    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const deviceUid = typeof b.device_uid === 'string' ? b.device_uid.slice(0, 100) : null;
    let deviceStatus: DeviceStatus = 'none';
    if (deviceUid) {
      const dev = await env.DB.prepare(`SELECT status FROM devices WHERE tenant_id = ? AND device_uid = ? AND employee_id = ?`)
        .bind(c.tid, deviceUid, c.eid)
        .first<{ status: DeviceStatus }>();
      deviceStatus = dev?.status ?? 'none';
    }

    const wps: WorkplaceRule[] = await workplacesFor(env, c.tid, c.eid);

    const sig = {
      ip: clientIp(request),
      bssid: typeof b.bssid === 'string' ? b.bssid : null,
      lat: num(b.lat),
      lng: num(b.lng),
      accuracy_m: num(b.accuracy_m),
      is_mocked: b.is_mocked === true,
      device_status: deviceStatus,
      geofence_enter: auto && type === 'in',
    };
    const { wp, decision } = pickWorkplace(wps, sig);
    // Otomatik kayıt: girişte konum + şirket ağı birlikte, çıkışta ikisinden de ayrılmış olmak gerekir
    if (auto) {
      const wait = autoGate(type, wp, decision.signals);
      if (wait) return skip(wait === 'leave' ? 'Hâlâ işyerindesiniz' : wait === 'wifi' ? 'Şirket Wi-Fi bekleniyor' : 'Konum bekleniyor', { waiting: wait });
    }
    // Otomatik çıkış işyeri bölgesinden ayrılınca alınır: konumun işyeri dışında olması beklenen durumdur.
    if (auto && type === 'out') {
      decision.reasons = decision.reasons.filter((r) => r !== 'konum_dogrulanamadi');
      decision.status = decision.reasons.length ? 'flagged' : 'accepted';
    }

    // Ayarlar → Konum doğrulama: "doğrulanamayan kaydı reddet" seçiliyse kayıt hiç oluşturulmaz.
    if (decision.status === 'flagged') {
      const t = await env.DB.prepare('SELECT COALESCE(punch_policy, unverified_policy) AS policy FROM tenants WHERE id = ?')
        .bind(c.tid)
        .first<{ policy: string }>();
      // "Kabul et": kayıt onaya düşmez; nedenler kayıtta bilgi olarak kalır
      if (t?.policy === 'accept') decision.status = 'accepted';
      else if (t?.policy === 'reject') {
        if (auto) return skip('Kayıt doğrulanamadı; butonla deneyin', { unverified: true });
        throw new HttpError(
          422,
          `Kayıt doğrulanamadı (${decision.reasons.map((r) => REASON_LABELS[r]).join(', ')}). İşyerinde olduğunuzdan emin olup tekrar deneyin.`
        );
      }
    }

    // Günün ilk girişi mi (kutlama bildirimi yalnızca bir kez gider)
    const firstToday = type === 'in' && !(await env.DB.prepare('SELECT 1 FROM attendance_events WHERE employee_id = ? AND ts >= ? LIMIT 1').bind(c.eid, dayStart).first());
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO attendance_events
       (id, tenant_id, employee_id, workplace_id, type, ts, source, status, reasons, signals,
        lat, lng, accuracy_m, ip, ssid, bssid, device_uid, note, auto)
       VALUES (?, ?, ?, ?, ?, ?, 'app', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id, c.tid, c.eid, wp?.id ?? null, type, now, decision.status,
        JSON.stringify(decision.reasons), JSON.stringify(decision.signals),
        sig.lat, sig.lng, sig.accuracy_m, sig.ip,
        typeof b.ssid === 'string' ? b.ssid.slice(0, 64) : null, sig.bssid, deviceUid,
        typeof b.note === 'string' ? b.note.slice(0, 500) : null,
        auto ? 1 : 0
      )
      .run();

    if (firstToday) {
      // "Bugün Bahadır'ın doğum günü" — işe giriş yapınca çalışanın telefonuna
      ctx.waitUntil(
        (async () => {
          const h = await highlights(env, c.tid, localDate(now, tz), { within: 0 });
          const msg = celebrationMessage(h, c.eid, c.tenant_name);
          if (msg) await notifyEmployees(env, c.tid, [c.eid], { ...msg, data: { screen: 'Home' } });
        })().catch((e) => console.error(e))
      );
    }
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
    const last = await lastOpenEventToday(env, c.eid, dayRange(today, tz)[0]);
    // Önceki iş günlerinde çıkışı eksik kalan ve düzeltme talebi bırakılmamış günler (son 7 gün)
    const { days: past } = await timesheet(env, c.tid, [c.eid], addDays(today, -7), addDays(today, -1), false);
    const { results: asked } = await env.DB.prepare(
      `SELECT date FROM attendance_corrections WHERE employee_id = ? AND date >= ? AND status IN ('open','done')`
    )
      .bind(c.eid, addDays(today, -7))
      .all<{ date: string }>();
    const askedSet = new Set(asked.map((r) => r.date));
    const t = await env.DB.prepare('SELECT auto_attendance_enabled FROM tenants WHERE id = ?').bind(c.tid).first<{ auto_attendance_enabled: number }>();
    return json({
      ...days.get(c.eid)![0],
      next_action: last?.type === 'in' ? 'out' : 'in',
      open_since: last?.type === 'in' ? last.ts : null,
      missing_out_days: past.get(c.eid)!.filter((d: any) => d.missing_out && !askedSet.has(d.date)).map((d: any) => d.date),
      auto_attendance: !!t?.auto_attendance_enabled,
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
      birthdays: await upcomingBirthdays(env, c.tid, emps.map((e) => e.id), date),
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

  // ── Yönetici düzeltmeleri: eksik kaydı ekle, saati düzelt, hatalı kaydı kaldır ─────────────
  // Çalışan kendi kaydını değiştiremez. Yönetici/İK her çalışanı, müdür ('review' yetkisiyle) ekibini düzeltir.
  // Her düzeltme gerekçeli ve denetim kaydına yazılır; çalışana bildirim gider.
  if (path === '/attendance/manual' && request.method === 'POST') {
    const b = await readJson<Record<string, any>>(request);
    requireFields(b, ['employee_id', 'type', 'note']);
    if (b.type !== 'in' && b.type !== 'out') throw new HttpError(400, 'type: in | out');
    const emp = await env.DB.prepare(`SELECT 1 FROM employees WHERE id = ? AND tenant_id = ?`).bind(b.employee_id, c.tid).first();
    if (!emp) throw new HttpError(404, 'Çalışan bulunamadı');
    await requireCanFix(c, env, b.employee_id);
    let ts: number;
    if (typeof b.ts === 'number') ts = Math.floor(b.ts);
    else {
      if (!isDate(b.date) || !HHMM.test(String(b.time))) throw new HttpError(400, 'ts veya date + time (SS:DD) gerekli');
      ts = atTime(b.date, String(b.time), await tenantTz(env, c.tid));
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
    ctx.waitUntil(notifyFix(env, c, b.employee_id, `${b.type === 'in' ? 'Giriş' : 'Çıkış'} kaydı eklendi: ${String(b.note).slice(0, 80)}`));
    return json({ id }, 201);
  }

  if ((p = match('/attendance/:id', path)) && (request.method === 'PATCH' || request.method === 'DELETE')) {
    const b = await readJson<Record<string, any>>(request).catch(() => ({} as Record<string, any>));
    if (!b.note || !String(b.note).trim()) throw new HttpError(400, 'Gerekçe (note) gerekli');
    const ev = await env.DB.prepare('SELECT * FROM attendance_events WHERE id = ? AND tenant_id = ?').bind(p.id, c.tid).first<EventRow>();
    if (!ev) throw new HttpError(404, 'Kayıt bulunamadı');
    await requireCanFix(c, env, ev.employee_id);
    const note = String(b.note).trim().slice(0, 500);
    const tz = await tenantTz(env, c.tid);
    if (request.method === 'DELETE') {
      if (ev.status === 'rejected') throw new HttpError(409, 'Kayıt zaten geçersiz');
      await env.DB.prepare(
        `UPDATE attendance_events SET status = 'rejected', note = ?, edited_by = ?, edited_at = unixepoch(), reviewed_by = ?, reviewed_at = unixepoch() WHERE id = ?`
      )
        .bind(note, c.uid, c.uid, ev.id)
        .run();
      await audit(env, c, 'attendance_remove', 'attendance', ev.id, { employee_id: ev.employee_id, note, type: ev.type, ts: ev.ts });
      ctx.waitUntil(notifyFix(env, c, ev.employee_id, `${ev.type === 'in' ? 'Giriş' : 'Çıkış'} kaydınız kaldırıldı: ${note.slice(0, 80)}`));
      return json({ ok: true });
    }
    // Saat düzeltme: aynı gün içinde; tür (giriş/çıkış) de değiştirilebilir
    if (b.time !== undefined && !HHMM.test(String(b.time))) throw new HttpError(400, 'time SS:DD olmalı');
    if (b.type !== undefined && b.type !== 'in' && b.type !== 'out') throw new HttpError(400, 'type: in | out');
    const date = localDate(ev.ts, tz);
    const ts = b.time !== undefined ? atTime(date, String(b.time), tz) : ev.ts;
    const type = b.type ?? ev.type;
    if (ts > Math.floor(Date.now() / 1000) + 300) throw new HttpError(400, 'Gelecek zamana kayıt girilemez');
    await env.DB.prepare(
      `UPDATE attendance_events SET ts = ?, type = ?, original_ts = COALESCE(original_ts, ?), note = ?,
       status = CASE WHEN status = 'rejected' THEN 'approved' WHEN status = 'flagged' THEN 'approved' ELSE status END,
       edited_by = ?, edited_at = unixepoch(), reviewed_by = COALESCE(reviewed_by, ?), reviewed_at = COALESCE(reviewed_at, unixepoch())
       WHERE id = ?`
    )
      .bind(ts, type, ev.ts, note, c.uid, c.uid, ev.id)
      .run();
    await audit(env, c, 'attendance_edit', 'attendance', ev.id, { employee_id: ev.employee_id, note, from: ev.ts, to: ts, type });
    ctx.waitUntil(notifyFix(env, c, ev.employee_id, `${type === 'in' ? 'Giriş' : 'Çıkış'} saatiniz düzeltildi: ${note.slice(0, 80)}`));
    const row = await env.DB.prepare('SELECT * FROM attendance_events WHERE id = ?').bind(ev.id).first<EventRow>();
    return json(present(row!));
  }

  // ── Düzeltme talepleri: çalışan o gün için yazar, yönetici kayıtları düzeltip sonuçlandırır ─────
  if (path === '/attendance/corrections' && request.method === 'POST') {
    const b = await readJson<Record<string, any>>(request);
    requireFields(b, ['date', 'message']);
    const tz = await tenantTz(env, c.tid);
    const today = localDate(Math.floor(Date.now() / 1000), tz);
    if (!isDate(b.date) || b.date > today) throw new HttpError(400, 'Geçersiz tarih');
    if (b.date < addDays(today, -60)) throw new HttpError(400, 'En fazla 60 gün önceki bir gün için talep bırakılabilir');
    for (const k of ['proposed_in', 'proposed_out']) {
      if (b[k] != null && b[k] !== '' && !HHMM.test(String(b[k]))) throw new HttpError(400, `${k} SS:DD olmalı`);
    }
    const message = String(b.message).trim().slice(0, 500);
    if (message.length < 3) throw new HttpError(400, 'Kısa bir açıklama yazın');
    const open = await env.DB.prepare(`SELECT 1 FROM attendance_corrections WHERE employee_id = ? AND date = ? AND status = 'open'`)
      .bind(c.eid, b.date)
      .first();
    if (open) throw new HttpError(409, 'Bu gün için zaten açık bir talebiniz var');
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO attendance_corrections (id, tenant_id, employee_id, date, message, proposed_in, proposed_out) VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(id, c.tid, c.eid, b.date, message, b.proposed_in || null, b.proposed_out || null)
      .run();
    await audit(env, c, 'correction_request', 'attendance', id, { employee_id: c.eid, date: b.date });
    ctx.waitUntil(
      (async () => {
        const me = await env.DB.prepare('SELECT first_name, last_name FROM employees WHERE id = ?').bind(c.eid).first<{ first_name: string; last_name: string }>();
        await notifyEmployees(env, c.tid, await approversOf(env, c.tid, c.eid), {
          title: 'Giriş-çıkış düzeltme talebi',
          body: `${me?.first_name} ${me?.last_name} · ${b.date}: ${message.slice(0, 100)}`,
          data: { screen: 'Corrections' },
        });
      })().catch((e) => console.error(e))
    );
    return json(await correctionView(env, id), 201);
  }

  if (path === '/attendance/corrections' && request.method === 'GET') {
    const mine = url.searchParams.get('mine') === '1';
    const status = url.searchParams.get('status') ?? (mine ? null : 'open');
    if (status && !['open', 'done', 'rejected', 'cancelled'].includes(status)) throw new HttpError(400, 'Geçersiz durum');
    const args: unknown[] = [c.tid];
    let where = 'r.tenant_id = ?';
    if (status) { where += ' AND r.status = ?'; args.push(status); }
    if (mine) { where += ' AND r.employee_id = ?'; args.push(c.eid); }
    else {
      requireRole(c, 'admin', 'hr', 'manager');
      if (c.role === 'manager' && !can(c, 'review')) return json([]);
      const eid = url.searchParams.get('employee_id');
      const visible = await visibleEmployeeIds(c, env);
      if (eid) {
        if (!(await canSeeEmployee(c, env, eid))) throw new HttpError(403, 'Bu çalışanı görme yetkiniz yok');
        where += ' AND r.employee_id = ?'; args.push(eid);
      } else if (visible !== 'all') {
        const ids = visible.filter((id) => id !== c.eid);
        if (!ids.length) return json([]);
        where += ` AND r.employee_id IN (${ids.map(() => '?').join(',')})`; args.push(...ids);
      }
    }
    const { results } = await env.DB.prepare(`${CORR_SELECT} WHERE ${where} ORDER BY r.created_at DESC LIMIT 200`).bind(...args).all();
    return json(results);
  }

  if ((p = match('/attendance/corrections/:id/:action', path)) && request.method === 'POST') {
    const r = await env.DB.prepare('SELECT * FROM attendance_corrections WHERE id = ? AND tenant_id = ?').bind(p.id, c.tid).first<any>();
    if (!r) throw new HttpError(404, 'Talep bulunamadı');
    if (r.status !== 'open') throw new HttpError(409, 'Bu talep zaten sonuçlanmış');
    const b = await readJson<Record<string, any>>(request).catch(() => ({} as Record<string, any>));
    if (p.action === 'cancel') {
      if (r.employee_id !== c.eid) throw new HttpError(403, 'Yalnızca kendi talebinizi geri çekebilirsiniz');
      await env.DB.prepare(`UPDATE attendance_corrections SET status = 'cancelled', resolved_at = unixepoch() WHERE id = ?`).bind(r.id).run();
      return json(await correctionView(env, r.id));
    }
    if (p.action !== 'resolve') throw new HttpError(404, 'Bulunamadı');
    await requireCanFix(c, env, r.employee_id);
    if (b.decision !== 'done' && b.decision !== 'rejected') throw new HttpError(400, "decision: 'done' | 'rejected'");
    const response = typeof b.response === 'string' ? b.response.trim().slice(0, 500) || null : null;
    if (b.decision === 'rejected' && !response) throw new HttpError(400, 'Reddederken kısa bir açıklama yazın');
    await env.DB.prepare(
      `UPDATE attendance_corrections SET status = ?, response = ?, resolved_by = ?, resolved_at = unixepoch() WHERE id = ?`
    )
      .bind(b.decision, response, c.uid, r.id)
      .run();
    await audit(env, c, `correction_${b.decision}`, 'attendance', r.id, { employee_id: r.employee_id, date: r.date, response });
    ctx.waitUntil(
      notifyEmployees(env, c.tid, [r.employee_id], {
        title: b.decision === 'done' ? 'Düzeltme talebiniz tamamlandı' : 'Düzeltme talebiniz reddedildi',
        body: `${r.date}${response ? `: ${response.slice(0, 100)}` : ''}`,
        data: { screen: 'History' },
      }).catch((e) => console.error(e))
    );
    return json(await correctionView(env, r.id));
  }

  throw new HttpError(404, 'Bulunamadı');
}

/** Görülebilen çalışanlardan doğum günü bu tarihte ya da sonraki 7 günde olanlar (yıl/yaş gösterilmez). */
export async function upcomingBirthdays(env: Env, tid: string, ids: string[], date: string) {
  if (!ids.length) return [];
  const { results } = await env.DB.prepare(
    `SELECT id, first_name, last_name, title, birth_date FROM employees
     WHERE tenant_id = ? AND status = 'active' AND birth_date IS NOT NULL AND id IN (${ids.map(() => '?').join(',')})`
  )
    .bind(tid, ...ids)
    .all<{ id: string; first_name: string; last_name: string; title: string | null; birth_date: string }>();
  const out: { id: string; first_name: string; last_name: string; title: string | null; day: string; in_days: number }[] = [];
  for (let i = 0; i <= 7; i++) {
    const d = addDays(date, i);
    const md = d.slice(5);
    const y = Number(d.slice(0, 4));
    const noLeap = !((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0);
    for (const r of results) {
      const bmd = r.birth_date.slice(5);
      // 29 Şubat doğumlular artık olmayan yıllarda 28 Şubat'ta kutlanır
      if (bmd === md || (bmd === '02-29' && md === '02-28' && noLeap)) {
        out.push({ id: r.id, first_name: r.first_name, last_name: r.last_name, title: r.title, day: md, in_days: i });
      }
    }
  }
  return out;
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

const CORR_SELECT = `SELECT r.*, e.first_name || ' ' || e.last_name AS employee_name, d.name AS department_name,
  (SELECT re.first_name || ' ' || re.last_name FROM users u JOIN employees re ON re.id = u.employee_id WHERE u.id = r.resolved_by) AS resolved_by_name
  FROM attendance_corrections r JOIN employees e ON e.id = r.employee_id LEFT JOIN departments d ON d.id = e.department_id`;

async function correctionView(env: Env, id: string) {
  return env.DB.prepare(`${CORR_SELECT} WHERE r.id = ?`).bind(id).first();
}

/** Düzeltme yapılan çalışana bildirim (kendi kaydını düzelten yöneticiye gitmez). */
async function notifyFix(env: Env, c: Ctx, employeeId: string, body: string) {
  if (employeeId === c.eid) return;
  await notifyEmployees(env, c.tid, [employeeId], { title: 'Giriş-çıkış kaydınız düzeltildi', body, data: { screen: 'History' } }).catch((e) => console.error(e));
}
