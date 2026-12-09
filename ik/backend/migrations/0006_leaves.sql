-- İzin modülü: izin türleri, talepler (talep → onay), yıllık izin bakiyesi düzeltmeleri (devir / avans).
-- Yıllık izin hakkı saklanmaz; işe giriş ve doğum tarihinden her seferinde hesaplanır (4857 s. Kanun md. 53).

ALTER TABLE employees ADD COLUMN birth_date TEXT; -- YYYY-MM-DD; 18 yaş altı / 50 yaş üstü en az 20 gün yıllık izin

CREATE TABLE leave_types (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  code          TEXT NOT NULL,                 -- annual | excuse | sick | unpaid | marriage | bereavement | paternity | maternity | özel
  name          TEXT NOT NULL,
  paid          INTEGER NOT NULL DEFAULT 1,
  counting      TEXT NOT NULL DEFAULT 'workdays' CHECK (counting IN ('workdays','calendar')),
  uses_balance  INTEGER NOT NULL DEFAULT 0,    -- yıllık izin bakiyesinden düşer
  max_days      REAL,                          -- tek talepte en fazla (ör. evlilik 3 gün)
  active        INTEGER NOT NULL DEFAULT 1,
  sort          INTEGER NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, code)
);

CREATE TABLE leave_requests (
  id             TEXT PRIMARY KEY,
  tenant_id      TEXT NOT NULL REFERENCES tenants(id),
  employee_id    TEXT NOT NULL REFERENCES employees(id),
  type_id        TEXT NOT NULL REFERENCES leave_types(id),
  start_date     TEXT NOT NULL,
  end_date       TEXT NOT NULL,
  half_day       INTEGER NOT NULL DEFAULT 0,    -- yalnızca tek günlük talepte: yarım gün
  days           REAL NOT NULL,                 -- talep anında hesaplanan gün (iş günü veya takvim günü)
  note           TEXT,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  created_by     TEXT NOT NULL,                 -- users.id (çalışan kendisi veya İK)
  created_at     INTEGER NOT NULL DEFAULT (unixepoch()),
  decided_by     TEXT,
  decided_at     INTEGER,
  decision_note  TEXT
);
CREATE INDEX idx_leave_tenant_status ON leave_requests(tenant_id, status, start_date);
CREATE INDEX idx_leave_employee ON leave_requests(employee_id, start_date);

CREATE TABLE leave_adjustments (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  employee_id  TEXT NOT NULL REFERENCES employees(id),
  days         REAL NOT NULL,                   -- + eklenen (devir, avans), − düşülen
  note         TEXT NOT NULL,
  created_by   TEXT NOT NULL,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_leave_adj_employee ON leave_adjustments(employee_id);
