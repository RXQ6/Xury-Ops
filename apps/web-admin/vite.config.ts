import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  server:
    mode === 'live'
      ? { proxy: { '/api/': process.env.XURY_API_TARGET || 'http://127.0.0.1:8080' } }
      : undefined,
  plugins: [
    react(),
    tailwindcss(),
    ...(mode === 'live'
      ? [
          {
            name: 'strip-msw-from-live',
            closeBundle() {
              rmSync(resolve(__dirname, 'dist-live/mockServiceWorker.js'), { force: true });
            },
          },
        ]
      : []),
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { include: ['tests/**/*.test.ts'] },
}));
