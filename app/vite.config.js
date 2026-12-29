import { defineConfig, loadEnv } from 'vite';
import { instalable } from './vite-instalable.js';

export default defineConfig(({ mode }) => ({
  plugins: [instalable(loadEnv(mode, process.cwd(), 'VITE_').VITE_ENTORNO)],
  // dos páginas: la app y /resumen (de solo lectura, ver src/ui/pagina-resumen.js)
  build: { target: 'es2022', rollupOptions: { input: ['index.html', 'resumen/index.html'] } },
  esbuild: { target: 'es2022' },
}));
