-- İK sistemi — çekirdek şema (multi-tenant: her tabloda tenant_id)
-- Zamanlar UTC unix saniyesi; gün gruplaması tenants.timezone ile yapılır.

CREATE TABLE tenants (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  timezone    TEXT NOT NULL DEFAULT 'Europe/Istanbul',
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE departments (
  id                   TEXT PRIMARY KEY,
  tenant_id            TEXT NOT NULL REFERENCES tenants(id),
  name                 TEXT NOT NULL,
  parent_id            TEXT REFERENCES departments(id),
  manager_employee_id  TEXT,
  created_at           INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_departments_tenant ON departments(tenant_id);

-- Çalışma yeri: giriş-çıkış doğrulaması için konum + ağ tanımları
CREATE TABLE workplaces (
  id                      TEXT PRIMARY KEY,
  tenant_id               TEXT NOT NULL REFERENCES tenants(id),
  name                    TEXT NOT NULL,
  address                 TEXT,
  lat                     REAL,
  lng                     REAL,
  radius_m                INTEGER NOT NULL DEFAULT 150,
  allowed_ips             TEXT NOT NULL DEFAULT '[]',  -- JSON: ["85.105.1.20", "10.0.0.0/8", "2a02:abcd::/48"]
  wifi_bssids             TEXT NOT NULL DEFAULT '[]',  -- JSON: ["aa:bb:cc:dd:ee:ff"] (erişim noktalarının MAC'i)
  require_device_binding  INTEGER NOT NULL DEFAULT 1,
  created_at              INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_workplaces_tenant ON workplaces(tenant_id);

CREATE TABLE employees (
  id                  TEXT PRIMARY KEY,
  tenant_id           TEXT NOT NULL REFERENCES tenants(id),
  first_name          TEXT NOT NULL,
  last_name           TEXT NOT NULL,
  email               TEXT,
  phone               TEXT,
  department_id       TEXT REFERENCES departments(id),
  title               TEXT,
  manager_id          TEXT REFERENCES employees(id),
  workplace_id        TEXT REFERENCES workplaces(id),
  hire_date           TEXT,               -- YYYY-MM-DD
  employment_type     TEXT,               -- belirsiz_sureli | belirli_sureli | part_time | stajyer
  contract_end_date   TEXT,
  work_mode           TEXT,               -- ofis | uzaktan | hibrit | saha
  status              TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','passive')),
  termination_date    TEXT,
  termination_reason  TEXT,
  created_at          INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at          INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_employees_tenant ON employees(tenant_id, status);

-- Giriş yapabilen hesaplar (her hesap bir çalışana bağlı)
CREATE TABLE users (
  id             TEXT PRIMARY KEY,
  tenant_id      TEXT NOT NULL REFERENCES tenants(id),
  employee_id    TEXT NOT NULL REFERENCES employees(id),
  email          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash  TEXT NOT NULL,
  salt           TEXT NOT NULL,
  role           TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('admin','hr','manager','employee')),
  active         INTEGER NOT NULL DEFAULT 1,
  created_at     INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_users_tenant ON users(tenant_id);

-- Cihaz eşleme: bir çalışanın giriş-çıkış yapabileceği telefon(lar)
CREATE TABLE devices (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  employee_id  TEXT NOT NULL REFERENCES employees(id),
  device_uid   TEXT NOT NULL,          -- uygulamanın ilk açılışta ürettiği ve SecureStore'da sakladığı kimlik
  platform     TEXT,
  model        TEXT,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','revoked')),
  approved_by  TEXT,
  approved_at  INTEGER,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (tenant_id, device_uid)
);
CREATE INDEX idx_devices_employee ON devices(employee_id);

CREATE TABLE attendance_events (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  employee_id   TEXT NOT NULL REFERENCES employees(id),
  workplace_id  TEXT REFERENCES workplaces(id),
  type          TEXT NOT NULL CHECK (type IN ('in','out')),
  ts            INTEGER NOT NULL,                 -- sunucu saati (istemci saatine güvenilmez)
  source        TEXT NOT NULL CHECK (source IN ('app','manual')),
  status        TEXT NOT NULL CHECK (status IN ('accepted','flagged','approved','rejected')),
  reasons       TEXT NOT NULL DEFAULT '[]',       -- JSON: doğrulama başarısızlık nedenleri
  signals       TEXT NOT NULL DEFAULT '{}',       -- JSON: ip/bssid/gps/cihaz sonuçları
  lat           REAL,
  lng           REAL,
  accuracy_m    REAL,
  ip            TEXT,
  ssid          TEXT,
  bssid         TEXT,
  device_uid    TEXT,
  note          TEXT,
  created_by    TEXT,                             -- manuel kayıtta kaydı giren kullanıcı
  reviewed_by   TEXT,
  reviewed_at   INTEGER,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_att_employee_ts ON attendance_events(employee_id, ts);
CREATE INDEX idx_att_tenant_ts ON attendance_events(tenant_id, ts);
CREATE INDEX idx_att_tenant_status ON attendance_events(tenant_id, status);

CREATE TABLE audit_log (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL,
  user_id     TEXT,
  action      TEXT NOT NULL,
  entity      TEXT NOT NULL,
  entity_id   TEXT,
  data        TEXT,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_audit_tenant ON audit_log(tenant_id, created_at);
