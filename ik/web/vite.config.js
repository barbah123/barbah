import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Yayında kök yol: /calisanlar/123 gibi derin bağlantıda yenileyince dosyalar doğru yerden yüklenir.
  // Tek dosyalık önizleme derlemesi göreli yol kullanır.
  base: process.env.VITE_PREVIEW ? './' : '/',
  // Önizleme derlemesinde logo tek dosyaya gömülsün
  build: process.env.VITE_PREVIEW ? { assetsInlineLimit: 1024 * 1024 } : {},
});
