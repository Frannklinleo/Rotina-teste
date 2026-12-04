import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// v15: build com Vite. Sem Babel-standalone e sem Tailwind via CDN em runtime.
// O service worker fica em public/sw.js e é copiado para dist/ no build.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
  },
  server: {
    port: 5173,
  },
});
