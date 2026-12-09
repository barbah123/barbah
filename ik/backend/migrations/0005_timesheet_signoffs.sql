-- Aylık puantaj onayı: çalışan ay sonunda kayıtlarını inceleyip onaylar (elektronik onay) ya da itiraz eder.
-- Kayıtlar silinmez, güncellenmez (yalnızca itiraz yanıtı eklenir): son satır geçerli durumdur, öncekiler geçmiştir.
CREATE TABLE timesheet_signoffs (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  employee_id     TEXT NOT NULL,
  month           TEXT NOT NULL,                                   -- YYYY-AA
  decision        TEXT NOT NULL CHECK (decision IN ('approved', 'disputed')),
  note            TEXT,                                            -- itiraz gerekçesi
  snapshot        TEXT NOT NULL,                                   -- onaylanan özetin kendisi (JSON)
  hash            TEXT NOT NULL,                                   -- snapshot'ın SHA-256'sı
  user_id         TEXT NOT NULL,
  ip              TEXT,
  user_agent      TEXT,
  created_at      INTEGER NOT NULL DEFAULT (unixepoch()),
  resolved_by     TEXT,                                            -- itirazı yanıtlayan (İK)
  resolved_at     INTEGER,
  resolution_note TEXT
);
CREATE INDEX idx_signoffs_month ON timesheet_signoffs (tenant_id, month);
CREATE INDEX idx_signoffs_emp ON timesheet_signoffs (employee_id, month, created_at);
