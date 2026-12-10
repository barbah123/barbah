-- Otomatik giriş-çıkış (işyeri bölgesine giriş/çıkış), gün bazlı düzeltme talepleri ve yönetici düzeltmeleri.

-- Şirket ayarı: çalışanların telefonu işyeri bölgesine girince/çıkınca kayıt otomatik alınır (varsayılan açık).
ALTER TABLE tenants ADD COLUMN auto_attendance_enabled INTEGER NOT NULL DEFAULT 1;

-- Kayıt otomatik mi alındı (bölge izleme) ve yönetici saatini düzelttiyse eski saat
ALTER TABLE attendance_events ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE attendance_events ADD COLUMN original_ts INTEGER;
ALTER TABLE attendance_events ADD COLUMN edited_by TEXT;
ALTER TABLE attendance_events ADD COLUMN edited_at INTEGER;

-- Çalışan kendi kaydını değiştiremez; o gün için düzeltme talebi bırakır, yönetici düzeltir.
CREATE TABLE attendance_corrections (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  employee_id   TEXT NOT NULL REFERENCES employees(id),
  date          TEXT NOT NULL,                 -- YYYY-MM-DD (şirket saat dilimi)
  message       TEXT NOT NULL,
  proposed_in   TEXT,                          -- çalışanın önerdiği saat (SS:DD), isteğe bağlı
  proposed_out  TEXT,
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','rejected','cancelled')),
  response      TEXT,
  resolved_by   TEXT,
  resolved_at   INTEGER,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_corr_tenant_status ON attendance_corrections(tenant_id, status);
CREATE INDEX idx_corr_employee_date ON attendance_corrections(employee_id, date);

-- Varsayılan KVKK metni otomatik kayıt (bölge izleme) bilgisini içerecek şekilde değişti: yeniden onay istenir.
UPDATE tenants SET kvkk_version = kvkk_version + 1 WHERE kvkk_text IS NULL;
