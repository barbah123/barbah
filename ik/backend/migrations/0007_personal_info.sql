-- Özlük bilgileri: vatandaşlık, aile, adres, iletişim, acil durum, banka; eğitim geçmişi ayrı tabloda.
-- Hassas alanlar (_enc) AES-GCM ile şifreli saklanır: TC kimlik / yabancı kimlik no, engel derecesi (KVKK md. 6
-- özel nitelikli sağlık verisi), hesap numarası, IBAN. Ekranda maskeli görünür, açılması denetim kaydına yazılır.

CREATE TABLE employee_profiles (
  employee_id         TEXT PRIMARY KEY REFERENCES employees(id),
  tenant_id           TEXT NOT NULL REFERENCES tenants(id),
  gender              TEXT,          -- erkek | kadin | belirtilmemis
  nationality         TEXT,          -- ülke adı (Türkiye)
  national_id_enc     TEXT,
  disability_enc      TEXT,          -- yok | 1 | 2 | 3 (engellilik derecesi)
  military_status     TEXT,          -- tamamlandi | muaf | tecilli | yapilmadi
  marital_status      TEXT,          -- bekar | evli | bosanmis | dul
  children_count      INTEGER,
  address_line1       TEXT,
  address_line2       TEXT,
  city                TEXT,
  country             TEXT,
  postal_code         TEXT,
  home_phone          TEXT,
  personal_email      TEXT,
  personal_phone      TEXT,
  emergency_name      TEXT,
  emergency_phone     TEXT,
  emergency_relation  TEXT,
  bank_name           TEXT,
  account_type        TEXT,          -- vadesiz | maas | diger
  account_no_enc      TEXT,
  iban_enc            TEXT,
  updated_at          INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_by          TEXT
);
CREATE INDEX idx_profiles_tenant ON employee_profiles(tenant_id);

CREATE TABLE employee_education (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  employee_id  TEXT NOT NULL REFERENCES employees(id),
  level        TEXT NOT NULL,         -- ilkokul | ortaokul | lise | onlisans | lisans | yuksek_lisans | doktora
  status       TEXT NOT NULL DEFAULT 'mezun',  -- mezun | devam | terk
  school       TEXT NOT NULL,
  department   TEXT,
  start_year   INTEGER,
  end_year     INTEGER,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_education_employee ON employee_education(employee_id);
