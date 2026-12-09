-- Ayarlar bölümü: rol yetkileri, doğrulama politikası, vize bitiş uyarısı, şirket kimlik bilgileri
ALTER TABLE tenants ADD COLUMN permissions TEXT NOT NULL DEFAULT '{}';        -- {"manager.review": true, ...}
ALTER TABLE tenants ADD COLUMN unverified_policy TEXT NOT NULL DEFAULT 'review' CHECK (unverified_policy IN ('review', 'reject'));
ALTER TABLE tenants ADD COLUMN visa_expiry_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE tenants ADD COLUMN visa_expiry_days INTEGER NOT NULL DEFAULT 30;
ALTER TABLE tenants ADD COLUMN legal_name TEXT;
ALTER TABLE tenants ADD COLUMN tax_office TEXT;
ALTER TABLE tenants ADD COLUMN tax_no TEXT;
ALTER TABLE tenants ADD COLUMN phone TEXT;
ALTER TABLE tenants ADD COLUMN website TEXT;
ALTER TABLE tenants ADD COLUMN address TEXT;

-- Vize bitiş uyarısı bir kez gider: 'soon' (N gün kala) ve 'expired' (süresi dolunca)
ALTER TABLE employee_documents ADD COLUMN expiry_notice TEXT;
