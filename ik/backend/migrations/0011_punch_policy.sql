-- Uygulamadan yapılan giriş-çıkışın doğrulanamadığında ne olacağı:
--   accept: kayıt doğrudan alınır (onaya düşmez; doğrulama sinyalleri kayıtta kalır)
--   review: yöneticinin onayına düşer · reject: kayıt alınmaz
-- unverified_policy sütununun CHECK kısıtı yalnızca review/reject kabul ettiği için yeni sütun.
-- Boşsa eski unverified_policy geçerlidir (yeni şirketler: review).
ALTER TABLE tenants ADD COLUMN punch_policy TEXT CHECK (punch_policy IN ('accept', 'review', 'reject'));

-- Mevcut şirketlerde uygulama kayıtları artık onaya düşmesin
UPDATE tenants SET punch_policy = 'accept';
