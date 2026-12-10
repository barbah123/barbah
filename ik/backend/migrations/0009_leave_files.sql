-- İzin taleplerine eklenen belge (ilk kullanım: hastalık / istirahat raporu). Sağlık verisi özel nitelikli
-- kişisel veridir: dosya R2'de uygulama katmanında AES-GCM ile şifreli durur; açılışlar denetim kaydına yazılır.
CREATE TABLE leave_files (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  leave_id     TEXT NOT NULL UNIQUE REFERENCES leave_requests(id),
  employee_id  TEXT NOT NULL REFERENCES employees(id),
  institution  TEXT,                      -- raporu veren kurum (hastane / aile hekimi)
  file_name    TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size         INTEGER NOT NULL,
  storage_key  TEXT NOT NULL,
  iv           TEXT NOT NULL,
  uploaded_by  TEXT NOT NULL,             -- users.id
  created_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_leave_files_tenant ON leave_files(tenant_id, created_at);

-- Aydınlatma metni sağlık raporlarını kapsayacak şekilde güncellendi: özel metin girmemiş şirketlerde yeniden onay istenir
UPDATE tenants SET kvkk_version = kvkk_version + 1 WHERE kvkk_text IS NULL;
