import { defineConfig, loadEnv } from 'vite';
import { instalable } from './vite-instalable.js';

export default defineConfig(({ mode }) => ({
  plugins: [instalable(loadEnv(mode, process.cwd(), 'VITE_').VITE_ENTORNO)],
  build: { target: 'es2022' },
  esbuild: { target: 'es2022' },
}));
