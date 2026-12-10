// Kolay İK'dan aktarım istemcisi. Dosya tarayıcıda okunur; kişiler önizleme için 25'erli, yazma için tek tek gönderilir.
import { LIVE, request } from './api';

export function personsOf(file) {
  if (Array.isArray(file)) return file;
  for (const k of ['persons', 'people', 'all', 'data', 'employees']) if (Array.isArray(file?.[k])) return file[k];
  return [];
}

/** Önizleme: yazmadan ne olacağını döndürür. onProgress(n) */
export async function previewKolay(persons, onProgress) {
  const out = [];
  for (let i = 0; i < persons.length; i += 25) {
    const part = persons.slice(i, i + 25);
    out.push(...(LIVE ? await request('/imports/kolayik/preview', { method: 'POST', body: { persons: part } }) : part.map(fakePreview)));
    onProgress?.(Math.min(i + 25, persons.length));
  }
  return out;
}

export async function startRun() {
  if (LIVE) return request('/imports/kolayik/runs', { method: 'POST', body: {} });
  return { id: 'demo-run' };
}
export async function importPerson(runId, person) {
  if (LIVE) return request('/imports/kolayik/person', { method: 'POST', body: { run_id: runId, person } });
  await new Promise((r) => setTimeout(r, 120));
  const p = fakePreview(person);
  if (!p.ok) throw new Error(p.error);
  return { ext_id: p.ext_id, name: p.name, action: 'created', leaves: { created: p.leaves.total, updated: 0 }, adjustment: p.annual_remaining === null ? null : 2, archived: true, warnings: p.warnings };
}
export async function finishRun(runId, stats) {
  if (LIVE) return request('/imports/kolayik/finalize', { method: 'POST', body: { run_id: runId, stats } });
  return { ok: true, ...stats, managers_linked: 1, managers_missing: 0 };
}
export async function fetchRuns() {
  return LIVE ? request('/imports/runs') : [];
}
export async function fetchArchive(eid) {
  if (LIVE) return request(`/employees/${eid}/archive`);
  return {
    source: 'kolayik', sections: ['salary', 'assets'], updated_at: Math.floor(Date.now() / 1000),
    data: { person: { salary: [{ startDate: '2025-01-01', amount: '—', currency: 'TRY', note: 'Önizleme verisi' }], assets: [{ name: 'Dizüstü bilgisayar', serialNo: 'ÖRN-001', givenDate: '2024-03-01' }] } },
  };
}

// Önizleme modu: dosyadaki ad / soyad ile kaba bir özet (gerçek dönüştürme sunucuda)
function fakePreview(p) {
  const g = { ...(p.general || {}), ...(p.pub || {}) };
  const first = g.firstName ?? g.name, last = g.lastName ?? g.surname;
  if (!first || !last) return { ok: false, ext_id: String(p.id ?? ''), error: `${p.id}: ad / soyad bulunamadı` };
  const tx = Array.isArray(p.transactions) ? p.transactions : p.transactions?.items ?? [];
  return {
    ok: true, action: 'create', matched_by: null, ext_id: String(p.id), name: `${first} ${last}`, email: g.workEmail ?? g.email ?? null,
    title: g.title ?? null, department: p.units?.[0]?.unitName ?? null, hire_date: g.employmentStartDate ?? null, status: g.terminationDate ? 'passive' : 'active',
    leaves: { total: tx.length, approved: tx.length, pending: 0, other: 0 }, leave_types: [], annual_remaining: null,
    has: { national_id: false, iban: false, profile: 0 }, archived: ['salary'].filter((k) => p[k]?.length), warnings: [],
  };
}
