// Özlük bilgileri (kişisel bilgiler sekmesi): vatandaşlık, eğitim, aile, adres, banka, iletişim, acil durum.
// Erişim: İK/yönetici tüm alanlar; çalışan kendi kaydını görür ve iletişim/adres/acil durum/banka bilgisini düzenler;
// müdür ekibi için yalnızca iletişim ve acil durum bilgisini görür. Hassas alanlar maskeli döner; açmak denetime yazılır.
import type { Env } from '../index.ts';
import { audit, authenticate, isHR, isInTeam, type Ctx } from '../lib/context.ts';
import { HttpError, json, match, readJson } from '../lib/http.ts';
import { can } from '../lib/permissions.ts';
import {
  cleanProfile, completion, EDU_LEVELS, EDU_STATUS, mask, MANAGER_FIELDS, openField, PLAIN_FIELDS, sealField,
  SECRET_FIELDS, type SecretField,
} from '../lib/personal.ts';

type Access = 'full' | 'self' | 'limited';
/** Çalışanın kendi düzenleyebildiği alanlar. */
const SELF_EDIT = new Set<string>([
  'address_line1', 'address_line2', 'city', 'country', 'postal_code', 'home_phone', 'personal_email', 'personal_phone',
  'emergency_name', 'emergency_phone', 'emergency_relation', 'bank_name', 'account_type', 'account_no', 'iban', 'marital_status', 'children_count',
]);

async function accessTo(c: Ctx, env: Env, eid: string): Promise<Access> {
  const exists = await env.DB.prepare('SELECT 1 FROM employees WHERE id = ? AND tenant_id = ?').bind(eid, c.tid).first();
  if (!exists) throw new HttpError(404, 'Çalışan bulunamadı');
  if (isHR(c) && can(c, 'employees')) return 'full';
  if (eid === c.eid) return 'self';
  if (c.role === 'manager' && (await isInTeam(c, env, eid))) return 'limited';
  throw new HttpError(403, 'Bu çalışanın kişisel bilgilerini görme yetkiniz yok');
}

const key = (env: Env) => {
  if (!env.DOCS_KEY) throw new HttpError(503, 'Hassas alan şifrelemesi henüz yapılandırılmadı');
  return env.DOCS_KEY;
};

type Row = Record<string, any>;
async function load(env: Env, tid: string, eid: string) {
  const [emp, prof, edu] = await Promise.all([
    env.DB.prepare('SELECT birth_date, hire_date, phone, department_id FROM employees WHERE id = ? AND tenant_id = ?').bind(eid, tid).first<Row>(),
    env.DB.prepare('SELECT * FROM employee_profiles WHERE employee_id = ? AND tenant_id = ?').bind(eid, tid).first<Row>(),
    env.DB.prepare(
      `SELECT id, level, status, school, department, start_year, end_year FROM employee_education
       WHERE employee_id = ? AND tenant_id = ? ORDER BY COALESCE(end_year, 9999) DESC, created_at DESC`
    ).bind(eid, tid).all<Row>(),
  ]);
  return { emp: emp ?? {}, prof: prof ?? {}, edu: edu.results };
}

/** Eğitim özeti: en yüksek tamamlanan seviye, son kurum ve bölüm. */
export function eduSummary(edu: Row[]) {
  const rank = (l: string) => EDU_LEVELS.indexOf(l as any);
  const done = edu.filter((e) => e.status === 'mezun').sort((a, b) => rank(b.level) - rank(a.level));
  const ongoing = edu.find((e) => e.status === 'devam');
  const last = edu[0];
  return {
    status: ongoing ? 'devam' : done.length ? 'mezun' : edu.length ? 'terk' : null,
    highest_level: done[0]?.level ?? null,
    last_school: last?.school ?? null,
    last_department: last?.department ?? null,
  };
}

async function view(env: Env, c: Ctx, eid: string, access: Access) {
  const { emp, prof, edu } = await load(env, c.tid, eid);
  const out: Row = {};
  for (const k of PLAIN_FIELDS) out[k] = prof[k] ?? null;
  const secrets: Row = {};
  for (const [f, col] of Object.entries(SECRET_FIELDS) as [SecretField, string][]) {
    secrets[f] = prof[col] ? mask(f, f === 'disability' ? 'x' : (await openField(key(env), c.tid, eid, f, prof[col]))) : null;
  }
  const filled = { ...out, ...secrets, birth_date: emp.birth_date, hire_date: emp.hire_date, phone: emp.phone, department: emp.department_id, education: edu };
  if (access === 'limited') {
    const lim: Row = {};
    for (const k of MANAGER_FIELDS) lim[k] = out[k];
    return { access, profile: lim, education: [], summary: null, completion: null, editable: [] };
  }
  return {
    access,
    profile: { ...out, ...secrets, birth_date: emp.birth_date ?? null },
    education: edu,
    summary: eduSummary(edu),
    completion: completion(filled),
    editable: access === 'full' ? [...PLAIN_FIELDS, ...Object.keys(SECRET_FIELDS), 'education'] : [...SELF_EDIT],
    updated_at: prof.updated_at ?? null,
  };
}

export async function profileRoutes(request: Request, env: Env, path: string): Promise<Response> {
  const c = await authenticate(request, env);
  const norm = path.replace(/^\/me\//, `/employees/${c.eid}/`);
  let p: Record<string, string> | null;

  if ((p = match('/employees/:id/profile', norm)) && request.method === 'GET') {
    return json(await view(env, c, p.id, await accessTo(c, env, p.id)));
  }

  if ((p = match('/employees/:id/profile', norm)) && request.method === 'PUT') {
    const access = await accessTo(c, env, p.id);
    if (access === 'limited') throw new HttpError(403, 'Kişisel bilgileri düzenleme yetkiniz yok');
    const b = await readJson<Record<string, unknown>>(request);
    if (access === 'self') {
      const bad = Object.keys(b).filter((k) => !SELF_EDIT.has(k));
      if (bad.length) throw new HttpError(403, `Bu alanları yalnızca İK değiştirebilir: ${bad.join(', ')}`);
    }
    // Uyruk gönderilmediyse kimlik doğrulaması için kayıttaki uyruk kullanılır.
    if (b.national_id !== undefined && b.nationality === undefined) {
      const r = await env.DB.prepare('SELECT nationality FROM employee_profiles WHERE employee_id = ?').bind(p.id).first<{ nationality: string | null }>();
      if (r?.nationality) b.nationality = r.nationality;
      const { plain, secret } = cleanProfile(b);
      delete plain.nationality;
      return save(env, c, p.id, plain, secret);
    }
    const { plain, secret } = cleanProfile(b);
    return save(env, c, p.id, plain, secret);
  }

  if ((p = match('/employees/:id/profile/reveal', norm)) && request.method === 'POST') {
    const access = await accessTo(c, env, p.id);
    if (access === 'limited') throw new HttpError(403, 'Yetkiniz yok');
    const { field } = await readJson<{ field: string }>(request);
    if (!(field in SECRET_FIELDS)) throw new HttpError(400, 'Geçersiz alan');
    const col = SECRET_FIELDS[field as SecretField];
    const r = await env.DB.prepare(`SELECT ${col} AS v FROM employee_profiles WHERE employee_id = ? AND tenant_id = ?`).bind(p.id, c.tid).first<{ v: string | null }>();
    const value = await openField(key(env), c.tid, p.id, field, r?.v ?? null);
    if (p.id !== c.eid) await audit(env, c, 'profile.reveal', 'employee', p.id, { field });
    return json({ field, value });
  }

  if ((p = match('/employees/:id/education', norm)) && request.method === 'POST') {
    await requireFull(c, env, p.id);
    const e = cleanEdu(await readJson(request));
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO employee_education (id, tenant_id, employee_id, level, status, school, department, start_year, end_year) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, c.tid, p.id, e.level, e.status, e.school, e.department, e.start_year, e.end_year).run();
    await audit(env, c, 'profile.education', 'employee', p.id, { op: 'add', level: e.level });
    return json(await view(env, c, p.id, 'full'), 201);
  }
  if ((p = match('/employees/:id/education/:eid', norm)) && (request.method === 'PUT' || request.method === 'DELETE')) {
    await requireFull(c, env, p.id);
    const own = await env.DB.prepare('SELECT 1 FROM employee_education WHERE id = ? AND employee_id = ? AND tenant_id = ?').bind(p.eid, p.id, c.tid).first();
    if (!own) throw new HttpError(404, 'Eğitim kaydı bulunamadı');
    if (request.method === 'DELETE') {
      await env.DB.prepare('DELETE FROM employee_education WHERE id = ?').bind(p.eid).run();
    } else {
      const e = cleanEdu(await readJson(request));
      await env.DB.prepare('UPDATE employee_education SET level = ?, status = ?, school = ?, department = ?, start_year = ?, end_year = ? WHERE id = ?')
        .bind(e.level, e.status, e.school, e.department, e.start_year, e.end_year, p.eid).run();
    }
    await audit(env, c, 'profile.education', 'employee', p.id, { op: request.method === 'DELETE' ? 'delete' : 'update' });
    return json(await view(env, c, p.id, 'full'));
  }

  return json({ error: 'Bulunamadı' }, 404);
}

async function requireFull(c: Ctx, env: Env, eid: string) {
  if ((await accessTo(c, env, eid)) !== 'full') throw new HttpError(403, 'Eğitim bilgisini yalnızca İK düzenleyebilir');
}

function cleanEdu(b: Record<string, unknown>) {
  const level = String(b.level ?? '');
  const status = String(b.status ?? 'mezun');
  const school = String(b.school ?? '').trim().slice(0, 160);
  if (!EDU_LEVELS.includes(level as any)) throw new HttpError(400, 'Eğitim seviyesi geçersiz');
  if (!EDU_STATUS.includes(status as any)) throw new HttpError(400, 'Eğitim durumu geçersiz');
  if (!school) throw new HttpError(400, 'Okul adı gerekli');
  const year = (k: string) => {
    const v = b[k];
    if (v === undefined || v === null || v === '') return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1940 || n > 2100) throw new HttpError(400, 'Yıl geçersiz');
    return n;
  };
  const start_year = year('start_year');
  const end_year = year('end_year');
  if (start_year && end_year && end_year < start_year) throw new HttpError(400, 'Bitiş yılı başlangıçtan önce olamaz');
  const department = typeof b.department === 'string' ? b.department.trim().slice(0, 160) || null : null;
  return { level, status, school, department, start_year, end_year };
}

async function save(env: Env, c: Ctx, eid: string, plain: Record<string, unknown>, secret: Partial<Record<SecretField, string | null>>) {
  const cols: string[] = [];
  const vals: unknown[] = [];
  for (const [k, v] of Object.entries(plain)) { cols.push(k); vals.push(v); }
  for (const [f, v] of Object.entries(secret) as [SecretField, string | null][]) {
    cols.push(SECRET_FIELDS[f]);
    vals.push(v === null ? null : await sealField(key(env), c.tid, eid, f, v));
  }
  if (!cols.length) throw new HttpError(400, 'Değişiklik yok');
  await env.DB.prepare(
    `INSERT INTO employee_profiles (employee_id, tenant_id, ${cols.join(', ')}, updated_at, updated_by)
     VALUES (?, ?, ${cols.map(() => '?').join(', ')}, unixepoch(), ?)
     ON CONFLICT(employee_id) DO UPDATE SET ${cols.map((k) => `${k} = excluded.${k}`).join(', ')}, updated_at = unixepoch(), updated_by = excluded.updated_by`
  ).bind(eid, c.tid, ...vals, c.uid).run();
  // Hassas değerler denetim kaydına yazılmaz; yalnızca hangi alanların değiştiği.
  await audit(env, c, 'profile.update', 'employee', eid, { fields: [...Object.keys(plain), ...Object.keys(secret)] });
  return json(await view(env, c, eid, eid === c.eid && !(isHR(c) && can(c, 'employees')) ? 'self' : 'full'));
}

/**
 * Çalışan raporu için toplu özlük bilgisi. Müdür yalnızca iletişim/acil durum alanlarını alır; İK tüm düz alanları,
 * eğitim özetini ve doluluk oranını alır. Hassas alanlar (kimlik no, engel derecesi, hesap no, IBAN) yalnızca İK
 * açıkça isterse (sensitive) çözülür ve bu dışa aktarım denetim kaydına yazılır.
 */
export async function personalForReport(env: Env, c: Ctx, rows: Row[], sensitive: boolean) {
  const full = isHR(c) && can(c, 'employees');
  if (sensitive && !full) throw new HttpError(403, 'Hassas kişisel bilgileri yalnızca İK rapora ekleyebilir');
  const [profs, edus] = await Promise.all([
    env.DB.prepare('SELECT * FROM employee_profiles WHERE tenant_id = ?').bind(c.tid).all<Row>(),
    full ? env.DB.prepare(
      `SELECT employee_id, level, status, school, department, end_year FROM employee_education WHERE tenant_id = ?
       ORDER BY COALESCE(end_year, 9999) DESC, created_at DESC`
    ).bind(c.tid).all<Row>() : Promise.resolve({ results: [] as Row[] }),
  ]);
  const byEmp = new Map(profs.results.map((p) => [p.employee_id as string, p]));
  const eduBy = new Map<string, Row[]>();
  for (const e of edus.results) (eduBy.get(e.employee_id) ?? eduBy.set(e.employee_id, []).get(e.employee_id)!).push(e);
  const out = new Map<string, Row>();
  for (const r of rows) {
    const p = byEmp.get(r.id) ?? {};
    const o: Row = {};
    for (const k of full ? PLAIN_FIELDS : MANAGER_FIELDS) o[k] = p[k] ?? null;
    if (full) {
      const edu = eduBy.get(r.id) ?? [];
      const sum = eduSummary(edu);
      o.edu_status = sum.status; o.edu_level = sum.highest_level; o.edu_school = sum.last_school; o.edu_department = sum.last_department;
      const secrets = Object.fromEntries(Object.entries(SECRET_FIELDS).map(([f, col]) => [f, p[col] ? 'x' : null]));
      o.completion = completion({ ...o, ...secrets, birth_date: r.birth_date, hire_date: r.hire_date, phone: r.phone, department: r.department_name, education: edu }).percent;
      if (sensitive) {
        for (const [f, col] of Object.entries(SECRET_FIELDS) as [SecretField, string][]) o[f] = await openField(key(env), c.tid, r.id, f, p[col] ?? null);
      }
    }
    out.set(r.id, o);
  }
  if (sensitive) await audit(env, c, 'report.sensitive', 'report', null, { report: 'employees', count: rows.length });
  return { access: full ? 'full' : 'limited', data: out };
}
