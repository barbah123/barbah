import type { Env } from '../index.ts';
import { audit, authenticate, isHR, isInTeam, type Ctx } from '../lib/context.ts';
import { requirePerm } from '../lib/permissions.ts';
import { decryptDoc, deleteDocs, encryptDoc, MAX_DOC_BYTES, requireStorage, safeFileName, sniffType } from '../lib/docs.ts';
import { HttpError, json, match } from '../lib/http.ts';
import { signJWT, verifyJWT, type Claims } from '../lib/jwt.ts';
import { notifyEmployees } from '../lib/push.ts';
import { isDate } from '../lib/time.ts';

// Erişim kuralı:
//  - Admin ve İK: bir çalışana belge yükler, listesini (ad, tarih, indirildi mi) görür, siler. İçeriği AÇAMAZ.
//  - Çalışan: yalnızca kendi belgelerini listeler ve açar/indirir.
//  - Müdür ve diğer çalışanlar: hiçbir şeyi göremez.
const META = `d.id, d.category, d.title, d.country, d.valid_until, d.file_name, d.content_type, d.size, d.created_at,
  d.first_downloaded_at, d.download_count, (e.first_name || ' ' || e.last_name) AS uploaded_by_name`;
const FROM = `FROM employee_documents d LEFT JOIN users u ON u.id = d.uploaded_by LEFT JOIN employees e ON e.id = u.employee_id`;

export async function documentRoutes(request: Request, env: Env, path: string): Promise<Response> {
  const url = new URL(request.url);

  // Tarayıcıda açılan kısa ömürlü indirme bağlantısı (Authorization başlığı taşımaz)
  if (path === '/documents/file' && request.method === 'GET') {
    let cl: Claims & { scope?: string; did?: string };
    try { cl = await verifyJWT(url.searchParams.get('t') ?? '', env.JWT_SECRET); }
    catch { throw new HttpError(401, 'Bağlantının süresi dolmuş; uygulamadan yeniden açın'); }
    if (cl.scope !== 'doc' || !cl.did) throw new HttpError(401, 'Bağlantı geçersiz');
    requireStorage(env);
    const doc = await env.DB.prepare(
      `SELECT d.* FROM employee_documents d
       JOIN users u ON u.id = ? AND u.employee_id = d.employee_id AND u.active = 1
       JOIN employees e ON e.id = d.employee_id AND e.status = 'active'
       JOIN tenants t ON t.id = d.tenant_id AND t.status = 'active'
       WHERE d.id = ? AND d.tenant_id = ? AND d.employee_id = ?`
    ).bind(cl.uid, cl.did, cl.tid, cl.eid).first<any>();
    if (!doc) throw new HttpError(404, 'Belge bulunamadı');
    const obj = await env.DOCS.get(doc.storage_key);
    if (!obj) throw new HttpError(404, 'Belge bulunamadı');
    const plain = await decryptDoc(env, doc.tenant_id, doc.id, doc.iv, await obj.arrayBuffer());
    await env.DB.prepare(
      `UPDATE employee_documents SET download_count = download_count + 1, first_downloaded_at = COALESCE(first_downloaded_at, unixepoch()) WHERE id = ?`
    ).bind(doc.id).run();
    await audit(env, cl, 'document.download', 'employee_document', doc.id);
    const dl = url.searchParams.get('download') === '1';
    return new Response(plain, {
      headers: {
        'Content-Type': doc.content_type,
        'Content-Disposition': `${dl ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(doc.file_name)}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; object-src 'self'; sandbox",
        'Referrer-Policy': 'no-referrer',
      },
    });
  }

  const c = await authenticate(request, env);
  let p: Record<string, string> | null;

  // --- Çalışanın kendi belgeleri
  if (path === '/me/documents' && request.method === 'GET') {
    const { results } = await env.DB.prepare(`SELECT ${META} ${FROM} WHERE d.tenant_id = ? AND d.employee_id = ? ORDER BY d.created_at DESC`)
      .bind(c.tid, c.eid).all();
    return json(results);
  }
  if ((p = match('/me/documents/:id/link', path)) && request.method === 'GET') {
    const doc = await env.DB.prepare('SELECT id FROM employee_documents WHERE id = ? AND tenant_id = ? AND employee_id = ?')
      .bind(p.id, c.tid, c.eid).first();
    if (!doc) throw new HttpError(404, 'Belge bulunamadı');
    const ttl = 300;
    const t = await signJWT({ uid: c.uid, tid: c.tid, eid: c.eid, role: c.role, scope: 'doc', did: p.id } as any, env.JWT_SECRET, ttl);
    return json({ url: `${url.origin}/documents/file?t=${encodeURIComponent(t)}`, expires_in: ttl });
  }

  // --- Yönetici/İK: bir çalışanın belgeleri
  if ((p = match('/employees/:id/documents', path))) {
    await requireDocAccess(c, env, p.id);
    const emp = await env.DB.prepare('SELECT id, first_name FROM employees WHERE id = ? AND tenant_id = ?').bind(p.id, c.tid).first<any>();
    if (!emp) throw new HttpError(404, 'Çalışan bulunamadı');

    if (request.method === 'GET') {
      const { results } = await env.DB.prepare(`SELECT ${META} ${FROM} WHERE d.tenant_id = ? AND d.employee_id = ? ORDER BY d.created_at DESC`)
        .bind(c.tid, emp.id).all();
      return json(results);
    }

    if (request.method === 'POST') {
      requireStorage(env);
      if (Number(request.headers.get('Content-Length') ?? 0) > MAX_DOC_BYTES + 64 * 1024) throw new HttpError(413, 'Dosya en fazla 10 MB olabilir');
      let form: FormData;
      try { form = await request.formData(); } catch { throw new HttpError(400, 'Dosya okunamadı'); }
      const file = form.get('file');
      if (!file || typeof file === 'string') throw new HttpError(400, 'Dosya seçilmedi');
      const bytes = new Uint8Array(await (file as File).arrayBuffer());
      if (!bytes.length) throw new HttpError(400, 'Dosya boş');
      if (bytes.length > MAX_DOC_BYTES) throw new HttpError(413, 'Dosya en fazla 10 MB olabilir');
      const type = sniffType(bytes);
      if (!type) throw new HttpError(415, 'Yalnızca PDF, JPG, PNG veya HEIC yüklenebilir');
      const str = (k: string, max: number) => String(form.get(k) ?? '').trim().slice(0, max) || null;
      const title = str('title', 120) ?? 'Vize belgesi';
      const country = str('country', 60);
      const validUntil = str('valid_until', 10);
      if (validUntil && !isDate(validUntil)) throw new HttpError(400, 'Geçerlilik tarihi YYYY-AA-GG biçiminde olmalı');

      const id = crypto.randomUUID();
      const key = `${c.tid}/${emp.id}/${id}`;
      const enc = await encryptDoc(env, c.tid, id, bytes);
      await env.DOCS.put(key, enc.body, { httpMetadata: { contentType: 'application/octet-stream' } });
      try {
        await env.DB.prepare(
          `INSERT INTO employee_documents (id, tenant_id, employee_id, category, title, country, valid_until, file_name, content_type, size, storage_key, iv, uploaded_by)
           VALUES (?, ?, ?, 'visa', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(id, c.tid, emp.id, title, country, validUntil, safeFileName((file as File).name, type), type, bytes.length, key, enc.iv, c.uid).run();
      } catch (e) {
        await env.DOCS.delete(key);
        throw e;
      }
      await audit(env, c, 'document.upload', 'employee_document', id, { employee_id: emp.id, title, size: bytes.length });
      await notifyEmployees(env, c.tid, [emp.id], {
        title: 'Yeni vize belgen var',
        body: `${title} yüklendi. Rita'da "Vize belgelerim" bölümünden açabilirsin.`,
        data: { screen: 'Documents' },
      }).catch(() => 0);
      const row = await env.DB.prepare(`SELECT ${META} ${FROM} WHERE d.id = ?`).bind(id).first();
      return json(row, 201);
    }
  }

  if ((p = match('/employees/:id/documents/:doc', path)) && request.method === 'DELETE') {
    await requireDocAccess(c, env, p.id);
    const n = await deleteDocs(env, 'id = ? AND tenant_id = ? AND employee_id = ?', p.doc, c.tid, p.id);
    if (!n) throw new HttpError(404, 'Belge bulunamadı');
    await audit(env, c, 'document.delete', 'employee_document', p.doc, { employee_id: p.id });
    return json({ ok: true });
  }

  return json({ error: 'Bulunamadı' }, 404);
}

// İK ve yönetici her çalışanın belgesini yönetir; müdür yalnızca "manager.visa" açıksa ve yalnızca kendi ekibinde.
async function requireDocAccess(c: Ctx, env: Env, employeeId: string): Promise<void> {
  requirePerm(c, 'visa');
  if (isHR(c)) return;
  if (!(await isInTeam(c, env, employeeId))) throw new HttpError(403, 'Yalnızca kendi ekibinizin belgelerini yönetebilirsiniz');
}
