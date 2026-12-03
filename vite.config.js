import { defineConfig } from 'vite';

export default defineConfig({
  server: { host: true },
  preview: { host: true },
  build: { target: 'es2019' },
  optimizeDeps: { exclude: ['@mediapipe/tasks-vision'] },
});
