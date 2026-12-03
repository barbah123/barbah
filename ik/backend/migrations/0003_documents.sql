-- Çalışana özel belgeler (ilk kategori: vize). Dosyanın kendisi R2'de, uygulama katmanında
-- AES-GCM ile şifreli durur. Yöneticiler yükler/siler; içeriği yalnızca çalışanın kendisi açabilir.
CREATE TABLE employee_documents (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  category TEXT NOT NULL DEFAULT 'visa' CHECK (category IN ('visa')),
  title TEXT NOT NULL,
  country TEXT,
  valid_until TEXT,                         -- YYYY-AA-GG (vizenin bitişi)
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,                    -- şifresiz boyut (bayt)
  storage_key TEXT NOT NULL,
  iv TEXT NOT NULL,                         -- base64url, AES-GCM
  uploaded_by TEXT NOT NULL,                -- users.id
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  first_downloaded_at INTEGER,
  download_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_employee_documents ON employee_documents(tenant_id, employee_id, created_at);
