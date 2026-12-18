import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const allowAllHosts = process.env.VITE_ALLOW_ALL_HOSTS === 'true' || Boolean(process.env.CODESPACES);
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      allowedHosts: allowAllHosts ? true as const : ['localhost', '127.0.0.1'],
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/api': 'http://127.0.0.1:8787',
        '/apk': 'http://127.0.0.1:8787',
        '/readme': 'http://127.0.0.1:8787',
        '/releases': 'http://127.0.0.1:8787',
        '/download': 'http://127.0.0.1:8787',
      },
    },
    preview: {
      host: '0.0.0.0',
      allowedHosts: allowAllHosts ? true as const : ['localhost', '127.0.0.1'],
    },
  };
});
