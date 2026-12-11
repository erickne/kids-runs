import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

const backend = process.env.KIDSRUN_BACKEND ?? '127.0.0.1:8000';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
        camera: resolve(__dirname, 'camera.html'),
        game: resolve(__dirname, 'game.html'),
        debug: resolve(__dirname, 'debug.html'),
      },
    },
    chunkSizeWarningLimit: 900,
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/ws': { target: `ws://${backend}`, ws: true },
      '/api': `http://${backend}`,
    },
  },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
