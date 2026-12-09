-- SaaS katmanı: şirket ayarları, abonelik, davet kodları, bildirimler, KVKK onayı, tatiller.

-- ── Şirket çalışma ayarları ─────────────────────────────────────────────
ALTER TABLE tenants ADD COLUMN country TEXT NOT NULL DEFAULT 'TR';
ALTER TABLE tenants ADD COLUMN workdays TEXT NOT NULL DEFAULT '[1,2,3,4,5]';      -- ISO gün: 1=Pzt … 7=Paz
ALTER TABLE tenants ADD COLUMN work_start TEXT NOT NULL DEFAULT '09:00';
ALTER TABLE tenants ADD COLUMN work_end TEXT NOT NULL DEFAULT '18:00';
ALTER TABLE tenants ADD COLUMN late_tolerance_min INTEGER NOT NULL DEFAULT 10;
ALTER TABLE tenants ADD COLUMN morning_reminder_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE tenants ADD COLUMN morning_reminder_time TEXT NOT NULL DEFAULT '08:45';
ALTER TABLE tenants ADD COLUMN evening_reminder_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE tenants ADD COLUMN evening_reminder_time TEXT NOT NULL DEFAULT '18:00';
ALTER TABLE tenants ADD COLUMN kvkk_text TEXT;                                    -- NULL = varsayılan şablon
ALTER TABLE tenants ADD COLUMN kvkk_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE tenants ADD COLUMN status TEXT NOT NULL DEFAULT 'active';              -- active | deleted
ALTER TABLE tenants ADD COLUMN deleted_at INTEGER;

-- ── Abonelik ────────────────────────────────────────────────────────────
-- Ödeme sağlayıcısı (iyzico/Stripe) bağlandığında webhook bu tabloyu günceller.
CREATE TABLE subscriptions (
  tenant_id           TEXT PRIMARY KEY REFERENCES tenants(id),
  plan                TEXT NOT NULL DEFAULT 'trial',       -- trial | starter | business | enterprise
  status              TEXT NOT NULL DEFAULT 'trialing',    -- trialing | active | past_due | canceled
  seat_limit          INTEGER NOT NULL DEFAULT 25,         -- aktif çalışan üst sınırı
  trial_ends_at       INTEGER,
  current_period_end  INTEGER,
  provider            TEXT,                                -- manual | iyzico | stripe
  provider_ref        TEXT,
  updated_at          INTEGER NOT NULL DEFAULT (unixepoch())
);
INSERT INTO subscriptions (tenant_id, trial_ends_at)
  SELECT id, unixepoch() + 30 * 86400 FROM tenants;

-- ── Davet / aktivasyon kodları ──────────────────────────────────────────
-- Çalışan hesabı yönetici parola belirleyerek değil, tek kullanımlık kodla açılır.
-- Aynı mekanizma "parolamı unuttum" için de kullanılır (kod yeniden üretilir).
CREATE TABLE invites (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  employee_id  TEXT NOT NULL REFERENCES employees(id),
  code_hash    TEXT NOT NULL UNIQUE,                       -- SHA-256(kod); kodun kendisi saklanmaz
  role         TEXT NOT NULL DEFAULT 'employee',
  expires_at   INTEGER NOT NULL,
  used_at      INTEGER,
  created_by   TEXT,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_invites_employee ON invites(employee_id);

-- ── Bildirimler ─────────────────────────────────────────────────────────
CREATE TABLE push_tokens (
  token        TEXT PRIMARY KEY,                           -- ExponentPushToken[...]
  tenant_id    TEXT NOT NULL,
  employee_id  TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  platform     TEXT,
  updated_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_push_employee ON push_tokens(employee_id);

-- Her hatırlatma çalışan başına günde en fazla bir kez (cron tekrar çalışsa da)
CREATE TABLE reminder_log (
  employee_id  TEXT NOT NULL,
  kind         TEXT NOT NULL,                              -- morning | evening
  date         TEXT NOT NULL,                              -- şirketin yerel günü
  tenant_id    TEXT NOT NULL,
  sent_at      INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (employee_id, kind, date)
);

-- ── KVKK aydınlatma / açık rıza kayıtları ───────────────────────────────
CREATE TABLE consents (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL,
  employee_id  TEXT NOT NULL,
  kind         TEXT NOT NULL DEFAULT 'kvkk_attendance',
  version      INTEGER NOT NULL,
  ip           TEXT,
  accepted_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_consents_employee ON consents(employee_id, kind, version);

-- ── Resmi tatiller ──────────────────────────────────────────────────────
-- tenant_id NULL → ülke geneli (platform tarafından yönetilir); dolu → şirkete özel (ör. şirket tatili).
-- Sabit tarihli tatiller (1 Ocak, 23 Nisan …) kodda hesaplanır; burada dini bayramlar ve istisnalar tutulur.
CREATE TABLE holidays (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT,
  country     TEXT NOT NULL DEFAULT 'TR',
  date        TEXT NOT NULL,
  name        TEXT NOT NULL,
  half_day    INTEGER NOT NULL DEFAULT 0                   -- arife: 13:00'te biter
);
CREATE INDEX idx_holidays_date ON holidays(country, date);

INSERT INTO holidays (id, tenant_id, country, date, name, half_day) VALUES
  ('tr-2026-rb-a', NULL, 'TR', '2026-03-19', 'Ramazan Bayramı Arifesi', 1),
  ('tr-2026-rb-1', NULL, 'TR', '2026-03-20', 'Ramazan Bayramı 1. Gün', 0),
  ('tr-2026-rb-2', NULL, 'TR', '2026-03-21', 'Ramazan Bayramı 2. Gün', 0),
  ('tr-2026-rb-3', NULL, 'TR', '2026-03-22', 'Ramazan Bayramı 3. Gün', 0),
  ('tr-2026-kb-a', NULL, 'TR', '2026-05-26', 'Kurban Bayramı Arifesi', 1),
  ('tr-2026-kb-1', NULL, 'TR', '2026-05-27', 'Kurban Bayramı 1. Gün', 0),
  ('tr-2026-kb-2', NULL, 'TR', '2026-05-28', 'Kurban Bayramı 2. Gün', 0),
  ('tr-2026-kb-3', NULL, 'TR', '2026-05-29', 'Kurban Bayramı 3. Gün', 0),
  ('tr-2026-kb-4', NULL, 'TR', '2026-05-30', 'Kurban Bayramı 4. Gün', 0),
  ('tr-2027-rb-a', NULL, 'TR', '2027-03-08', 'Ramazan Bayramı Arifesi', 1),
  ('tr-2027-rb-1', NULL, 'TR', '2027-03-09', 'Ramazan Bayramı 1. Gün', 0),
  ('tr-2027-rb-2', NULL, 'TR', '2027-03-10', 'Ramazan Bayramı 2. Gün', 0),
  ('tr-2027-rb-3', NULL, 'TR', '2027-03-11', 'Ramazan Bayramı 3. Gün', 0),
  ('tr-2027-kb-a', NULL, 'TR', '2027-05-15', 'Kurban Bayramı Arifesi', 1),
  ('tr-2027-kb-1', NULL, 'TR', '2027-05-16', 'Kurban Bayramı 1. Gün', 0),
  ('tr-2027-kb-2', NULL, 'TR', '2027-05-17', 'Kurban Bayramı 2. Gün', 0),
  ('tr-2027-kb-3', NULL, 'TR', '2027-05-18', 'Kurban Bayramı 3. Gün', 0),
  ('tr-2027-kb-4', NULL, 'TR', '2027-05-19', 'Kurban Bayramı 4. Gün', 0);

-- ── Güvenlik ────────────────────────────────────────────────────────────
CREATE TABLE rate_limits (
  key           TEXT PRIMARY KEY,                          -- ör. login:ip:1.2.3.4
  window_start  INTEGER NOT NULL,
  count         INTEGER NOT NULL
);

-- Çalışanın uygulamadan başlattığı hesap silme talepleri (App Store 5.1.1(v))
CREATE TABLE deletion_requests (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL,
  employee_id  TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'open',               -- open | done
  created_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
