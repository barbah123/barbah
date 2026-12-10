-- Başka sistemden (Kolay İK) veri aktarımı: aktarım oturumları, kaynak kimlik → Rita kimlik eşlemesi
-- (aynı dosya tekrar yüklenince kayıt çoğalmaz, güncellenir) ve Rita'da karşılığı olmayan bölümlerin
-- (maaş geçmişi, zimmet, özel alanlar…) şifreli ham arşivi.

CREATE TABLE import_runs (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  source       TEXT NOT NULL,                 -- kolayik
  created_by   TEXT NOT NULL,                 -- users.id
  created_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  finished_at  INTEGER,
  stats        TEXT NOT NULL DEFAULT '{}'     -- JSON: eklenen / güncellenen / hatalı sayıları
);
CREATE INDEX idx_import_runs_tenant ON import_runs(tenant_id, created_at);

CREATE TABLE import_map (
  tenant_id    TEXT NOT NULL,
  source       TEXT NOT NULL,
  kind         TEXT NOT NULL,                 -- employee | department | workplace | leave | balance | leave_type
  external_id  TEXT NOT NULL,
  rita_id      TEXT NOT NULL,
  run_id       TEXT,
  meta         TEXT,                          -- JSON (ör. yöneticinin kaynak kimliği)
  updated_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (tenant_id, source, kind, external_id)
);
CREATE INDEX idx_import_map_rita ON import_map(tenant_id, kind, rita_id);

CREATE TABLE import_archives (
  employee_id  TEXT PRIMARY KEY REFERENCES employees(id),
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  source       TEXT NOT NULL,
  sections     TEXT NOT NULL DEFAULT '[]',    -- JSON: arşivdeki bölümler
  storage_key  TEXT NOT NULL,                 -- R2, AES-GCM şifreli JSON
  iv           TEXT NOT NULL,
  size         INTEGER NOT NULL,
  run_id       TEXT,
  updated_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_import_archives_tenant ON import_archives(tenant_id);

-- Aktarılan izinlerde onaylayan Rita'da kullanıcı olmayabilir: adı saklanır
ALTER TABLE leave_requests ADD COLUMN decided_by_ext TEXT;
