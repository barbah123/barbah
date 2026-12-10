// Hastalık (istirahat) raporu ve diğer izin belgeleri.
//  - Çalışan raporunu yükler → "Hastalık (rapor)" izin talebi onaya düşer (ya da mevcut talebine belge ekler).
//  - İzni onaylayan kişi (İK / yönetici, izin yetkili müdür: ekibi) raporu açıp onaylar.
//  - İK aylık listeyi ve onaylı raporların tamamını tek ZIP olarak indirir.
// Sağlık verisi özel nitelikli kişisel veridir: dosya şifreli saklanır, her açılış denetim kaydına yazılır,
// müdürler aylık toplu indirme yapamaz.
import type { Env } from '../index.ts';
import { audit, authenticate, contextFor, isHR, requireRole, type Ctx } from '../lib/context.ts';
import { decryptDoc, encryptDoc, MAX_DOC_BYTES, requireStorage, safeFileName, sniffType } from '../lib/docs.ts';
import { HttpError, json, match } from '../lib/http.ts';
import { signJWT, verifyJWT, type Claims } from '../lib/jwt.ts';
import { approversOf, notifyEmployees } from '../lib/push.ts';
import { rangeText } from '../lib/leave.ts';
import { monthRange } from '../lib/signoff.ts';
import { canDecide, getRequest, leaveTypes, validateLeave } from './leaves.ts';
import { zipStore } from '../lib/zip.ts';

const LINK_TTL = 300;
const MAX_ZIP_BYTES = 80 * 1024 * 1024; // Worker belleği: daha büyük aylar için tarih aralığı daraltılır

export const isLeaveFilePath = (path: string) =>
  path === '/me/leaves/report' || /^\/me\/leaves\/[^/]+\/report$/.test(path) ||
  path === '/leaves/report-file' || /^\/leaves\/[^/]+\/report(\/link)?$/.test(path) ||
  path === '/reports/sick' || path === '/reports/sick/link' || path === '/reports/sick.zip';

/** Raporu görebilir mi: çalışanın kendisi, İK/yönetici ya da bu izni onaylayabilecek müdür. */
async function canViewFile(c: Ctx, env: Env, eid: string) {
  return eid === c.eid || isHR(c) || (await canDecide(c, env, eid));
}

async function readUpload(request: Request) {
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_DOC_BYTES + 64 * 1024) throw new HttpError(413, 'Dosya en fazla 10 MB olabilir');
  let form: FormData;
  try { form = await request.formData(); } catch { throw new HttpError(400, 'Dosya okunamadı'); }
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new HttpError(400, 'Rapor dosyası seçilmedi');
  const bytes = new Uint8Array(await (file as File).arrayBuffer());
  if (!bytes.length) throw new HttpError(400, 'Dosya boş');
  if (bytes.length > MAX_DOC_BYTES) throw new HttpError(413, 'Dosya en fazla 10 MB olabilir');
  const type = sniffType(bytes);
  if (!type) throw new HttpError(415, 'Yalnızca PDF, JPG, PNG veya HEIC yüklenebilir');
  const str = (k: string, max: number) => String(form.get(k) ?? '').trim().slice(0, max) || undefined;
  return { bytes, type, name: (file as File).name, str };
}

/** Dosyayı şifreleyip kaydeder; talebin önceki belgesi varsa yerine geçer. */
async function storeFile(env: Env, c: Ctx, leave: { id: string; employee_id: string }, up: Awaited<ReturnType<typeof readUpload>>, institution: string | null) {
  requireStorage(env);
  const id = crypto.randomUUID();
  const key = `${c.tid}/${leave.employee_id}/leave/${id}`;
  const enc = await encryptDoc(env, c.tid, id, up.bytes);
  await env.DOCS.put(key, enc.body, { httpMetadata: { contentType: 'application/octet-stream' } });
  const old = await env.DB.prepare('SELECT storage_key FROM leave_files WHERE leave_id = ?').bind(leave.id).first<{ storage_key: string }>();
  try {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM leave_files WHERE leave_id = ?').bind(leave.id),
      env.DB.prepare(
        `INSERT INTO leave_files (id, tenant_id, leave_id, employee_id, institution, file_name, content_type, size, storage_key, iv, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(id, c.tid, leave.id, leave.employee_id, institution, safeFileName(up.name, up.type), up.type, up.bytes.length, key, enc.iv, c.uid),
    ]);
  } catch (e) {
    await env.DOCS.delete(key);
    throw e;
  }
  if (old) await env.DOCS.delete(old.storage_key);
  await audit(env, c, 'leave.report_upload', 'leave', leave.id, { employee_id: leave.employee_id, size: up.bytes.length, replaced: !!old });
  return id;
}

/** İptal edilen talebin belgesi silinir (gereksiz sağlık verisi tutulmaz). */
export async function deleteLeaveFiles(env: Env, where: string, ...args: unknown[]) {
  const { results } = await env.DB.prepare(`SELECT storage_key FROM leave_files WHERE ${where}`).bind(...args).all<{ storage_key: string }>();
  if (!results.length) return 0;
  if (env.DOCS) for (let i = 0; i < results.length; i += 1000) await env.DOCS.delete(results.slice(i, i + 1000).map((r) => r.storage_key));
  await env.DB.prepare(`DELETE FROM leave_files WHERE ${where}`).bind(...args).run();
  return results.length;
}

const nameOf = async (env: Env, eid: string) => {
  const e = await env.DB.prepare('SELECT first_name, last_name FROM employees WHERE id = ?').bind(eid).first<{ first_name: string; last_name: string }>();
  return e ? `${e.first_name} ${e.last_name}` : '';
};

async function sickRows(env: Env, tid: string, month: string) {
  const [from, to] = monthRange(month);
  const { results } = await env.DB.prepare(
    `SELECT r.id, r.employee_id, r.start_date, r.end_date, r.days, r.status, r.note, r.created_at, r.decided_at, r.decision_note,
            t.code AS type_code, t.name AS type_name, e.first_name, e.last_name, e.title, d.name AS department_name,
            COALESCE(de.first_name || ' ' || de.last_name, r.decided_by_ext) AS decided_by_name,
            f.id AS report_id, f.file_name AS report_name, f.content_type AS report_type, f.size AS report_size,
            f.institution AS report_institution, f.created_at AS report_uploaded_at, f.storage_key, f.iv
     FROM leave_requests r JOIN leave_types t ON t.id = r.type_id JOIN employees e ON e.id = r.employee_id
     LEFT JOIN departments d ON d.id = e.department_id
     LEFT JOIN users du ON du.id = r.decided_by LEFT JOIN employees de ON de.id = du.employee_id
     LEFT JOIN leave_files f ON f.leave_id = r.id
     WHERE r.tenant_id = ? AND r.status IN ('approved','pending','rejected') AND r.start_date <= ? AND r.end_date >= ?
       AND (t.code = 'sick' OR f.id IS NOT NULL)
     ORDER BY r.start_date, e.first_name`
  ).bind(tid, to, from).all<Record<string, any>>();
  return { from, to, rows: results };
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[;"\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const trDate = (v: string) => v.split('-').reverse().join('.');
const STATUS_TR: Record<string, string> = { approved: 'Onaylandı', pending: 'Onay bekliyor', rejected: 'Reddedildi' };

export async function leaveFileRoutes(request: Request, env: Env, path: string, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);

  // ── Kısa ömürlü bağlantılar (tarayıcıda açılır; Authorization taşımaz) ──
  if (path === '/leaves/report-file' && request.method === 'GET') {
    let cl: Claims & { scope?: string; lid?: string };
    try { cl = await verifyJWT(url.searchParams.get('t') ?? '', env.JWT_SECRET); }
    catch { throw new HttpError(401, 'Bağlantının süresi dolmuş; uygulamadan yeniden açın'); }
    if (cl.scope !== 'leave-file' || !cl.lid) throw new HttpError(401, 'Bağlantı geçersiz');
    requireStorage(env);
    const { ctx: c } = await contextFor(env, cl);
    const f = await env.DB.prepare('SELECT * FROM leave_files WHERE leave_id = ? AND tenant_id = ?').bind(cl.lid, c.tid).first<any>();
    if (!f || !(await canViewFile(c, env, f.employee_id))) throw new HttpError(404, 'Rapor bulunamadı');
    const obj = await env.DOCS.get(f.storage_key);
    if (!obj) throw new HttpError(404, 'Rapor bulunamadı');
    const plain = await decryptDoc(env, f.tenant_id, f.id, f.iv, await obj.arrayBuffer());
    await audit(env, c, 'leave.report_view', 'leave', f.leave_id, { employee_id: f.employee_id });
    return new Response(plain, { headers: fileHeaders(f.content_type, f.file_name, url.searchParams.get('download') === '1') });
  }

  if (path === '/reports/sick.zip' && request.method === 'GET') {
    let cl: Claims & { scope?: string; month?: string };
    try { cl = await verifyJWT(url.searchParams.get('t') ?? '', env.JWT_SECRET); }
    catch { throw new HttpError(401, 'Bağlantının süresi dolmuş; panelden yeniden indirin'); }
    if (cl.scope !== 'sick-zip' || !cl.month) throw new HttpError(401, 'Bağlantı geçersiz');
    requireStorage(env);
    const { ctx: c } = await contextFor(env, cl);
    requireRole(c, 'admin', 'hr');
    const { rows } = await sickRows(env, c.tid, cl.month);
    const withFile = rows.filter((r) => r.report_id && r.status === 'approved');
    const total = withFile.reduce((a, r) => a + r.report_size, 0);
    if (total > MAX_ZIP_BYTES) throw new HttpError(413, 'Bu ayın raporları tek dosya için çok büyük; raporları tek tek indirin');
    const files: { name: string; data: Uint8Array }[] = [];
    const used = new Set<string>();
    for (const r of withFile) {
      const obj = await env.DOCS.get(r.storage_key);
      if (!obj) continue;
      const plain = new Uint8Array(await decryptDoc(env, c.tid, r.report_id, r.iv, await obj.arrayBuffer()));
      const ext = r.report_name.split('.').pop();
      let name = `${r.first_name} ${r.last_name} ${r.start_date}_${r.end_date}`.replace(/[\\/:*?"<>|]+/g, ' ');
      for (let i = 2; used.has(name); i++) name = `${name} (${i})`;
      used.add(name);
      files.push({ name: `${name}.${ext}`, data: plain });
    }
    const head = ['Ad', 'Soyad', 'Birim', 'Başlangıç', 'Bitiş', 'Gün', 'Kurum', 'Durum', 'Onaylayan', 'Dosya'];
    const lines = rows.map((r) => [r.first_name, r.last_name, r.department_name, trDate(r.start_date), trDate(r.end_date),
      String(r.days).replace('.', ','), r.report_institution, STATUS_TR[r.status] ?? r.status, r.decided_by_name,
      r.report_id ? (r.status === 'approved' ? 'Ekte' : 'Onaylanınca eklenir') : 'Rapor yüklenmedi'].map(csvCell).join(';'));
    files.unshift({ name: 'liste.csv', data: new TextEncoder().encode('﻿' + [head.join(';'), ...lines].join('\r\n')) });
    await audit(env, c, 'leave.report_export', 'leave', null, { month: cl.month, files: files.length - 1 });
    return new Response(zipStore(files), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`hastalik-raporlari-${cl.month}.zip`)}`,
        'Cache-Control': 'private, no-store',
      },
    });
  }

  const c = await authenticate(request, env);
  let p: Record<string, string> | null;

  // ── Çalışan: raporu yükle → hastalık izni talebi ──
  if (path === '/me/leaves/report' && request.method === 'POST') {
    const up = await readUpload(request);
    const sick = (await leaveTypes(env, c.tid)).find((t) => t.code === 'sick' && t.active);
    if (!sick) throw new HttpError(400, 'Şirketinizde hastalık izni türü kapalı; İK ile görüşün');
    const v = await validateLeave(env, c.tid, c.eid, { type_id: sick.id, start_date: up.str('start_date', 10), end_date: up.str('end_date', 10), note: up.str('note', 500) }, { checkBalance: false });
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO leave_requests (id, tenant_id, employee_id, type_id, start_date, end_date, half_day, days, note, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    ).bind(id, c.tid, c.eid, sick.id, v.from, v.to, v.days, v.note, c.uid).run();
    try {
      await storeFile(env, c, { id, employee_id: c.eid }, up, up.str('institution', 120) ?? null);
    } catch (e) {
      await env.DB.prepare('DELETE FROM leave_requests WHERE id = ?').bind(id).run();
      throw e;
    }
    await audit(env, c, 'leave.request', 'leave', id, { type: sick.name, from: v.from, to: v.to, days: v.days });
    ctx.waitUntil((async () => notifyEmployees(env, c.tid, await approversOf(env, c.tid, c.eid, 'leaves'), {
      title: 'Hastalık raporu',
      body: `${await nameOf(env, c.eid)}: ${rangeText(v.from, v.to)} (${v.days} gün) raporu yükledi; onayınızı bekliyor`,
      data: { screen: 'LeaveApprovals', leaveId: id },
    }))().catch((e) => console.error(e)));
    return json(await getRequest(env, c.tid, id), 201);
  }

  // ── Var olan talebe belge ekle / değiştir (çalışan: kendi talebi; onaylayan: çalışan adına) ──
  if ((p = match('/me/leaves/:id/report', path) ?? match('/leaves/:id/report', path)) && request.method === 'POST') {
    const r = await getRequest(env, c.tid, p.id);
    const own = r.employee_id === c.eid;
    if (!own && !(await canDecide(c, env, r.employee_id))) throw new HttpError(403, 'Bu talebe belge ekleme yetkiniz yok');
    if (r.status === 'rejected' || r.status === 'cancelled') throw new HttpError(409, 'Sonuçlanmış talebe belge eklenemez');
    if (own && r.status === 'approved' && r.report_id) throw new HttpError(409, 'Onaylanmış izindeki rapor değiştirilemez; İK ile görüşün');
    const up = await readUpload(request);
    await storeFile(env, c, r, up, up.str('institution', 120) ?? null);
    if (own && r.status === 'pending') {
      ctx.waitUntil((async () => notifyEmployees(env, c.tid, await approversOf(env, c.tid, c.eid, 'leaves'), {
        title: 'Rapor eklendi', body: `${await nameOf(env, c.eid)}: ${r.type_name}, ${rangeText(r.start_date, r.end_date)}`,
        data: { screen: 'LeaveApprovals', leaveId: r.id },
      }))().catch((e) => console.error(e)));
    }
    return json(await getRequest(env, c.tid, r.id), 201);
  }

  // ── Raporu aç: 5 dakikalık bağlantı ──
  if ((p = match('/leaves/:id/report/link', path)) && request.method === 'GET') {
    const f = await env.DB.prepare('SELECT employee_id FROM leave_files WHERE leave_id = ? AND tenant_id = ?').bind(p.id, c.tid).first<{ employee_id: string }>();
    if (!f || !(await canViewFile(c, env, f.employee_id))) throw new HttpError(404, 'Rapor bulunamadı');
    const t = await signJWT({ uid: c.uid, tid: c.tid, eid: c.eid, role: c.role, scope: 'leave-file', lid: p.id } as any, env.JWT_SECRET, LINK_TTL);
    return json({ url: `${url.origin}/leaves/report-file?t=${encodeURIComponent(t)}`, expires_in: LINK_TTL });
  }

  // ── İK: aylık hastalık raporu listesi ve toplu indirme ──
  if (path === '/reports/sick' && request.method === 'GET') {
    requireRole(c, 'admin', 'hr');
    const month = url.searchParams.get('month') ?? '';
    const { from, to, rows } = await sickRows(env, c.tid, month);
    const clean = rows.map(({ storage_key: _k, iv: _i, ...r }) => r);
    return json({
      month, from, to, rows: clean,
      totals: {
        reports: clean.length,
        approved: clean.filter((r) => r.status === 'approved').length,
        pending: clean.filter((r) => r.status === 'pending').length,
        missing_file: clean.filter((r) => !r.report_id && r.status !== 'rejected').length,
        days: clean.filter((r) => r.status === 'approved').reduce((a, r) => a + r.days, 0),
      },
    });
  }
  if (path === '/reports/sick/link' && request.method === 'POST') {
    requireRole(c, 'admin', 'hr');
    const b = (await request.json().catch(() => ({}))) as { month?: string };
    monthRange(String(b.month));
    const t = await signJWT({ uid: c.uid, tid: c.tid, eid: c.eid, role: c.role, scope: 'sick-zip', month: b.month } as any, env.JWT_SECRET, LINK_TTL);
    return json({ url: `${url.origin}/reports/sick.zip?t=${encodeURIComponent(t)}`, expires_in: LINK_TTL });
  }

  throw new HttpError(404, 'Bulunamadı');
}

function fileHeaders(type: string, name: string, download: boolean) {
  return {
    'Content-Type': type,
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name)}`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; object-src 'self'; sandbox",
    'Referrer-Policy': 'no-referrer',
  };
}
