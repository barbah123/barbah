import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  // Önizleme derlemesinde logo tek dosyaya gömülsün
  build: process.env.VITE_PREVIEW ? { assetsInlineLimit: 1024 * 1024 } : {},
});
