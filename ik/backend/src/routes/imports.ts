// Kolay İK'dan aktarım. Tarayıcıda alınan dışa aktarım dosyası web panelinde okunur, kişiler tek tek gönderilir:
//   POST /imports/kolayik/preview  { persons: [...] }   → yazmadan: ne eklenecek / güncellenecek, uyarılar
//   POST /imports/kolayik/runs                          → aktarım oturumu
//   POST /imports/kolayik/person   { run_id, person }   → kişiyi yazar (künye, özlük, eğitim, izinler, bakiye, arşiv)
//   POST /imports/kolayik/finalize { run_id }           → yönetici bağlantıları + özet
//   GET  /imports/runs                                  → geçmiş aktarımlar
//   GET  /employees/:id/archive                         → Rita'da karşılığı olmayan bölümlerin (maaş, zimmet…) ham arşivi
// Yalnızca yönetici / İK. Aynı dosya tekrar yüklenirse kayıtlar kaynak kimliğiyle eşlenir, çoğalmaz.
import type { Env } from '../index.ts';
import { audit, authenticate, isHR, requireRole, type Ctx } from '../lib/context.ts';
import { decryptDoc, encryptDoc } from '../lib/docs.ts';
import { HttpError, json, match, readJson } from '../lib/http.ts';
import { fold, normalizePerson, type KolayPerson, type Raw } from '../lib/kolayik.ts';
import { sealField, validIban, validTCKN, type SecretField, SECRET_FIELDS } from '../lib/personal.ts';
import { can } from '../lib/permissions.ts';
import { balanceFor, leaveTypes, tenantToday } from './leaves.ts';

const SRC = 'kolayik';
const MAX_PERSON_BYTES = 2 * 1024 * 1024;

export const isImportPath = (path: string) => path.startsWith('/imports/') || /^\/employees\/[^/]+\/archive$/.test(path);

function requireImporter(c: Ctx) {
  requireRole(c, 'admin', 'hr');
  if (!can(c, 'employees')) throw new HttpError(403, 'Çalışan yönetimi yetkiniz yok');
}

async function mapGet(env: Env, tid: string, kind: string, ext: string) {
  return env.DB.prepare('SELECT rita_id, meta FROM import_map WHERE tenant_id = ? AND source = ? AND kind = ? AND external_id = ?')
    .bind(tid, SRC, kind, ext).first<{ rita_id: string; meta: string | null }>();
}
async function mapSet(env: Env, tid: string, kind: string, ext: string, rita: string, run: string | null, meta?: unknown) {
  await env.DB.prepare(
    `INSERT INTO import_map (tenant_id, source, kind, external_id, rita_id, run_id, meta) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (tenant_id, source, kind, external_id) DO UPDATE SET rita_id = excluded.rita_id, run_id = excluded.run_id,
       meta = excluded.meta, updated_at = unixepoch()`
  ).bind(tid, SRC, kind, ext, rita, run, meta === undefined ? null : JSON.stringify(meta)).run();
}

/** Kaynak kimlikle eşlenmiş ya da aynı iş e-postasına sahip çalışan. */
async function existingEmployee(env: Env, tid: string, p: KolayPerson): Promise<{ id: string; by: 'kimlik' | 'e-posta' } | null> {
  const m = await mapGet(env, tid, 'employee', p.ext_id);
  if (m && (await env.DB.prepare('SELECT 1 FROM employees WHERE id = ? AND tenant_id = ?').bind(m.rita_id, tid).first())) return { id: m.rita_id, by: 'kimlik' };
  if (p.employee.email) {
    const e = await env.DB.prepare('SELECT id FROM employees WHERE tenant_id = ? AND lower(email) = ?').bind(tid, p.employee.email).first<{ id: string }>();
    if (e) return { id: e.id, by: 'e-posta' };
  }
  return null;
}

/** Ada göre birim / işyeri bulur (Türkçe harf ve büyük/küçük farkı gözetmeden), yoksa oluşturur. */
async function byName(env: Env, tid: string, table: 'departments' | 'workplaces', name: string, extra?: { parent_id?: string | null }) {
  const { results } = await env.DB.prepare(`SELECT id, name FROM ${table} WHERE tenant_id = ?`).bind(tid).all<{ id: string; name: string }>();
  const hit = results.find((r) => fold(r.name) === fold(name));
  if (hit) return { id: hit.id, created: false };
  const id = crypto.randomUUID();
  if (table === 'departments') {
    await env.DB.prepare('INSERT INTO departments (id, tenant_id, name, parent_id) VALUES (?, ?, ?, ?)').bind(id, tid, name, extra?.parent_id ?? null).run();
  } else {
    await env.DB.prepare('INSERT INTO workplaces (id, tenant_id, name) VALUES (?, ?, ?)').bind(id, tid, name).run();
  }
  return { id, created: true };
}

const parsePerson = (raw: unknown): Raw => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new HttpError(400, 'Kişi kaydı bekleniyor');
  return raw as Raw;
};

function summary(p: KolayPerson) {
  const by = (s: string) => p.leaves.filter((l) => l.status === s).length;
  return {
    ext_id: p.ext_id, name: `${p.employee.first_name} ${p.employee.last_name}`, email: p.employee.email, title: p.employee.title,
    department: p.department, workplace: p.workplace, hire_date: p.employee.hire_date, status: p.employee.status,
    manager_ext_id: p.manager_ext_id, education: p.education.length,
    leaves: { total: p.leaves.length, approved: by('approved'), pending: by('pending'), other: by('rejected') + by('cancelled') },
    leave_types: [...new Set(p.leaves.map((l) => l.type_name))],
    annual_remaining: p.annual_remaining,
    has: { national_id: !!p.secret.national_id, iban: !!p.secret.iban, profile: Object.keys(p.profile).length },
    archived: p.archived, warnings: p.warnings,
  };
}

async function writePerson(env: Env, c: Ctx, runId: string, raw: Raw) {
  const p = normalizePerson(raw);
  const warnings = [...p.warnings];
  const tid = c.tid;
  const found = await existingEmployee(env, tid, p);

  // Birim, üst birim, işyeri
  let department_id: string | null = null;
  if (p.department) {
    const parent = p.parent_department && fold(p.parent_department) !== fold(p.department) ? await byName(env, tid, 'departments', p.parent_department) : null;
    department_id = (await byName(env, tid, 'departments', p.department, { parent_id: parent?.id ?? null })).id;
  }
  const workplace_id = p.workplace ? (await byName(env, tid, 'workplaces', p.workplace)).id : null;

  // Künye: güncellemede boş değer mevcut bilgiyi silmez
  const fields: Record<string, unknown> = { ...p.employee, department_id, workplace_id };
  for (const k of Object.keys(fields)) if (fields[k] === null || fields[k] === undefined) delete fields[k];
  if (fields.email) {
    const clash = await env.DB.prepare('SELECT id FROM employees WHERE tenant_id = ? AND lower(email) = ? AND id != ?')
      .bind(tid, fields.email, found?.id ?? '').first();
    if (clash) { warnings.push(`E-posta başka bir çalışanda kayıtlı, aktarılmadı: ${fields.email}`); delete fields.email; }
  }
  let eid: string;
  if (found) {
    eid = found.id;
    const cols = Object.keys(fields);
    await env.DB.prepare(`UPDATE employees SET ${cols.map((k) => `${k} = ?`).join(', ')}, updated_at = unixepoch() WHERE id = ? AND tenant_id = ?`)
      .bind(...cols.map((k) => fields[k]), eid, tid).run();
  } else {
    if (p.employee.status === 'active') {
      const r = await env.DB.prepare(
        `SELECT s.seat_limit, (SELECT COUNT(*) FROM employees e WHERE e.tenant_id = ? AND e.status = 'active') AS n FROM subscriptions s WHERE s.tenant_id = ?`
      ).bind(tid, tid).first<{ seat_limit: number; n: number }>();
      if (r && r.n >= r.seat_limit) throw new HttpError(402, `Paketinizdeki ${r.seat_limit} çalışan sınırı doldu; ${p.employee.first_name} ${p.employee.last_name} eklenemedi. Paketi yükseltip aktarımı tekrar çalıştırın.`);
    }
    eid = crypto.randomUUID();
    const cols = Object.keys(fields);
    await env.DB.prepare(`INSERT INTO employees (id, tenant_id, ${cols.join(', ')}) VALUES (?, ?, ${cols.map(() => '?').join(', ')})`)
      .bind(eid, tid, ...cols.map((k) => fields[k])).run();
  }

  // Özlük (düz + şifreli alanlar)
  const secret: Partial<Record<SecretField, string>> = {};
  if (p.secret.national_id) { if (validTCKN(p.secret.national_id)) secret.national_id = p.secret.national_id; else warnings.push('TC kimlik no doğrulanamadı, aktarılmadı'); }
  if (p.secret.iban) { if (validIban(p.secret.iban)) secret.iban = p.secret.iban; else warnings.push('IBAN doğrulanamadı, aktarılmadı'); }
  if (p.secret.account_no) secret.account_no = p.secret.account_no;
  if (p.secret.disability) secret.disability = p.secret.disability;
  const cols: string[] = [];
  const vals: unknown[] = [];
  for (const [k, v] of Object.entries(p.profile)) { cols.push(k); vals.push(v); }
  if (Object.keys(secret).length && !env.DOCS_KEY) warnings.push('Şifreleme anahtarı yok: TC kimlik / IBAN aktarılmadı');
  else for (const [f, v] of Object.entries(secret) as [SecretField, string][]) { cols.push(SECRET_FIELDS[f]); vals.push(await sealField(env.DOCS_KEY!, tid, eid, f, v)); }
  if (cols.length) {
    await env.DB.prepare(
      `INSERT INTO employee_profiles (employee_id, tenant_id, ${cols.join(', ')}, updated_at, updated_by)
       VALUES (?, ?, ${cols.map(() => '?').join(', ')}, unixepoch(), ?)
       ON CONFLICT(employee_id) DO UPDATE SET ${cols.map((k) => `${k} = excluded.${k}`).join(', ')}, updated_at = unixepoch(), updated_by = excluded.updated_by`
    ).bind(eid, tid, ...vals, c.uid).run();
  }

  // Eğitim: aynı seviye + okul zaten varsa eklenmez
  let eduAdded = 0;
  if (p.education.length) {
    const { results } = await env.DB.prepare('SELECT level, school FROM employee_education WHERE employee_id = ?').bind(eid).all<{ level: string; school: string }>();
    for (const e of p.education) {
      if (results.some((r) => r.level === e.level && fold(r.school) === fold(e.school))) continue;
      await env.DB.prepare(
        `INSERT INTO employee_education (id, tenant_id, employee_id, level, status, school, department, start_year, end_year) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(crypto.randomUUID(), tid, eid, e.level, e.status, e.school, e.department, e.start_year, e.end_year).run();
      eduAdded++;
    }
  }

  // İzinler: tür yoksa (Kolay İK'ya özel türler) oluşturulur
  const types = await leaveTypes(env, tid);
  const typeId = new Map(types.map((t) => [t.code, t.id]));
  let created = 0, updated = 0;
  for (const l of p.leaves) {
    if (!typeId.has(l.code)) {
      const id = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT OR IGNORE INTO leave_types (id, tenant_id, code, name, paid, counting, uses_balance, active, sort) VALUES (?, ?, ?, ?, 1, 'workdays', 0, 1, 50)`
      ).bind(id, tid, l.code, l.type_name.slice(0, 60)).run();
      const t = await env.DB.prepare('SELECT id FROM leave_types WHERE tenant_id = ? AND code = ?').bind(tid, l.code).first<{ id: string }>();
      typeId.set(l.code, t!.id);
    }
    const days = l.days > 0 ? l.days : Math.round((Date.parse(l.end_date) - Date.parse(l.start_date)) / 86400000) + 1;
    const key = `${p.ext_id}:${l.ext_id}`;
    const m = await mapGet(env, tid, 'leave', key);
    const exists = m && (await env.DB.prepare('SELECT 1 FROM leave_requests WHERE id = ? AND tenant_id = ?').bind(m.rita_id, tid).first());
    const args = [typeId.get(l.code), l.start_date, l.end_date, l.half_day ? 1 : 0, days, l.note, l.status, l.decided_by, l.decided_at ?? (l.status === 'pending' ? null : l.created_at)];
    if (exists) {
      await env.DB.prepare(
        `UPDATE leave_requests SET type_id = ?, start_date = ?, end_date = ?, half_day = ?, days = ?, note = ?, status = ?, decided_by_ext = ?, decided_at = ? WHERE id = ?`
      ).bind(...args, m!.rita_id).run();
      updated++;
    } else {
      const id = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO leave_requests (id, tenant_id, employee_id, type_id, start_date, end_date, half_day, days, note, status, decided_by_ext, decided_at, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, unixepoch()))`
      ).bind(id, tid, eid, ...args, c.uid, l.created_at).run();
      await mapSet(env, tid, 'leave', key, id, runId);
      created++;
    }
  }

  // Yıllık izin açılış bakiyesi: Kolay İK'daki kalan = Rita'nın yasal hesabı + düzeltme
  let adjustment: number | null = null;
  const prev = await mapGet(env, tid, 'balance', p.ext_id);
  if (p.annual_remaining !== null && p.employee.hire_date) {
    if (prev) await env.DB.prepare('DELETE FROM leave_adjustments WHERE id = ? AND tenant_id = ?').bind(prev.rita_id, tid).run();
    const today = await tenantToday(env, tid);
    const bal = await balanceFor(env, tid, eid, today);
    adjustment = Math.round((p.annual_remaining - bal.remaining) * 10) / 10;
    if (Math.abs(adjustment) >= 0.1) {
      const id = crypto.randomUUID();
      await env.DB.prepare('INSERT INTO leave_adjustments (id, tenant_id, employee_id, days, note, created_by) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(id, tid, eid, adjustment, `Kolay İK'dan devreden bakiye (Kolay İK'da kalan ${String(p.annual_remaining).replace('.', ',')} gün, ${today})`, c.uid).run();
      await mapSet(env, tid, 'balance', p.ext_id, id, runId);
    } else if (prev) {
      await env.DB.prepare('DELETE FROM import_map WHERE tenant_id = ? AND source = ? AND kind = ? AND external_id = ?').bind(tid, SRC, 'balance', p.ext_id).run();
    }
  }

  // Ham kayıt: Rita'da karşılığı olmayan bölümler (maaş, zimmet, özel alanlar, dosya listesi…) şifreli arşiv
  let archived = false;
  if (env.DOCS && env.DOCS_KEY) {
    const body = new TextEncoder().encode(JSON.stringify({ source: SRC, imported_at: new Date().toISOString(), person: raw }));
    const key = `${tid}/${eid}/import/${SRC}`;
    const enc = await encryptDoc(env, tid, `archive:${eid}`, body);
    await env.DOCS.put(key, enc.body);
    await env.DB.prepare(
      `INSERT INTO import_archives (employee_id, tenant_id, source, sections, storage_key, iv, size, run_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(employee_id) DO UPDATE SET sections = excluded.sections, storage_key = excluded.storage_key, iv = excluded.iv,
         size = excluded.size, run_id = excluded.run_id, updated_at = unixepoch()`
    ).bind(eid, tid, SRC, JSON.stringify(p.archived), key, enc.iv, body.length, runId).run();
    archived = true;
  } else if (p.archived.length) warnings.push('Belge deposu yapılandırılmamış: maaş / zimmet gibi bölümler arşivlenemedi');

  await mapSet(env, tid, 'employee', p.ext_id, eid, runId, { manager_ext_id: p.manager_ext_id });
  await audit(env, c, found ? 'import.update' : 'import.create', 'employee', eid, {
    source: SRC, run_id: runId, leaves_created: created, leaves_updated: updated, adjustment, fields: Object.keys(fields),
  });
  return {
    ext_id: p.ext_id, employee_id: eid, name: `${p.employee.first_name} ${p.employee.last_name}`,
    action: found ? 'updated' : 'created', matched_by: found?.by ?? null,
    leaves: { created, updated }, education_added: eduAdded, adjustment, archived, warnings,
  };
}

export async function deleteArchives(env: Env, where: string, ...args: unknown[]) {
  const { results } = await env.DB.prepare(`SELECT storage_key FROM import_archives WHERE ${where}`).bind(...args).all<{ storage_key: string }>();
  if (results.length && env.DOCS) for (let i = 0; i < results.length; i += 1000) await env.DOCS.delete(results.slice(i, i + 1000).map((r) => r.storage_key));
  await env.DB.prepare(`DELETE FROM import_archives WHERE ${where}`).bind(...args).run();
}

export async function importRoutes(request: Request, env: Env, path: string): Promise<Response> {
  const c = await authenticate(request, env);
  let p: Record<string, string> | null;

  if (path === '/imports/kolayik/preview' && request.method === 'POST') {
    requireImporter(c);
    const b = await readJson<{ persons?: unknown[] }>(request);
    const persons = Array.isArray(b.persons) ? b.persons.slice(0, 50) : [];
    const out = [];
    for (const raw of persons) {
      try {
        const n = normalizePerson(parsePerson(raw));
        const found = await existingEmployee(env, c.tid, n);
        out.push({ ok: true, action: found ? 'update' : 'create', matched_by: found?.by ?? null, ...summary(n) });
      } catch (e: any) {
        out.push({ ok: false, ext_id: String((raw as Raw)?.id ?? ''), error: e.message ?? String(e) });
      }
    }
    return json(out);
  }

  if (path === '/imports/kolayik/runs' && request.method === 'POST') {
    requireImporter(c);
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO import_runs (id, tenant_id, source, created_by) VALUES (?, ?, ?, ?)').bind(id, c.tid, SRC, c.uid).run();
    await audit(env, c, 'import.start', 'import', id, { source: SRC });
    return json({ id }, 201);
  }

  if (path === '/imports/kolayik/person' && request.method === 'POST') {
    requireImporter(c);
    const len = Number(request.headers.get('Content-Length') ?? 0);
    if (len > MAX_PERSON_BYTES) throw new HttpError(413, 'Kişi kaydı çok büyük');
    const b = await readJson<{ run_id?: string; person?: unknown }>(request);
    const run = await env.DB.prepare('SELECT id, finished_at FROM import_runs WHERE id = ? AND tenant_id = ?').bind(b.run_id ?? '', c.tid).first<{ id: string; finished_at: number | null }>();
    if (!run) throw new HttpError(404, 'Aktarım oturumu bulunamadı');
    if (run.finished_at) throw new HttpError(409, 'Bu aktarım tamamlandı; yeni aktarım başlatın');
    try {
      return json(await writePerson(env, c, run.id, parsePerson(b.person)));
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(422, (e as Error).message);
    }
  }

  if (path === '/imports/kolayik/finalize' && request.method === 'POST') {
    requireImporter(c);
    const b = await readJson<{ run_id?: string; stats?: Record<string, number> }>(request);
    const run = await env.DB.prepare('SELECT id FROM import_runs WHERE id = ? AND tenant_id = ?').bind(b.run_id ?? '', c.tid).first<{ id: string }>();
    if (!run) throw new HttpError(404, 'Aktarım oturumu bulunamadı');
    // Yöneticiler: tüm kişiler yazıldıktan sonra kaynak kimlikten bağlanır
    const { results } = await env.DB.prepare(`SELECT external_id, rita_id, meta FROM import_map WHERE tenant_id = ? AND source = ? AND kind = 'employee'`)
      .bind(c.tid, SRC).all<{ external_id: string; rita_id: string; meta: string | null }>();
    const byExt = new Map(results.map((r) => [r.external_id, r.rita_id]));
    let linked = 0;
    const missing: string[] = [];
    for (const r of results) {
      const mgr = r.meta ? (JSON.parse(r.meta).manager_ext_id as string | null) : null;
      if (!mgr) continue;
      const mid = byExt.get(mgr);
      if (!mid) { missing.push(mgr); continue; }
      if (mid === r.rita_id) continue;
      await env.DB.prepare('UPDATE employees SET manager_id = ?, updated_at = unixepoch() WHERE id = ? AND tenant_id = ?').bind(mid, r.rita_id, c.tid).run();
      linked++;
    }
    const stats = { ...(b.stats ?? {}), managers_linked: linked, managers_missing: [...new Set(missing)].length };
    await env.DB.prepare('UPDATE import_runs SET finished_at = unixepoch(), stats = ? WHERE id = ?').bind(JSON.stringify(stats), run.id).run();
    await audit(env, c, 'import.finish', 'import', run.id, stats);
    return json({ ok: true, ...stats });
  }

  if (path === '/imports/runs' && request.method === 'GET') {
    requireImporter(c);
    const { results } = await env.DB.prepare(
      `SELECT r.id, r.source, r.created_at, r.finished_at, r.stats, (e.first_name || ' ' || e.last_name) AS created_by_name
       FROM import_runs r LEFT JOIN users u ON u.id = r.created_by LEFT JOIN employees e ON e.id = u.employee_id
       WHERE r.tenant_id = ? ORDER BY r.created_at DESC LIMIT 20`
    ).bind(c.tid).all<Record<string, any>>();
    return json(results.map((r) => ({ ...r, stats: JSON.parse(r.stats || '{}') })));
  }

  // Ham arşiv: maaş geçmişi gibi hassas bölümler içerir → yalnızca İK; her açılış denetime yazılır
  if ((p = match('/employees/:id/archive', path)) && request.method === 'GET') {
    if (!isHR(c) || !can(c, 'employees')) throw new HttpError(403, 'Arşivi yalnızca İK görebilir');
    const a = await env.DB.prepare('SELECT * FROM import_archives WHERE employee_id = ? AND tenant_id = ?').bind(p.id, c.tid).first<Record<string, any>>();
    if (!a) return json(null);
    if (!env.DOCS || !env.DOCS_KEY) throw new HttpError(503, 'Belge deposu yapılandırılmamış');
    const obj = await env.DOCS.get(a.storage_key);
    if (!obj) throw new HttpError(404, 'Arşiv dosyası bulunamadı');
    const plain = await decryptDoc(env, c.tid, `archive:${p.id}`, a.iv, await obj.arrayBuffer());
    await audit(env, c, 'import.archive_view', 'employee', p.id, { source: a.source });
    return json({ source: a.source, sections: JSON.parse(a.sections), updated_at: a.updated_at, data: JSON.parse(new TextDecoder().decode(plain)) });
  }

  throw new HttpError(404, 'Bulunamadı');
}
