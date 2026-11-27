import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './test/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 25_000,
  use: {
    baseURL: 'http://localhost:5174',
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
    trace: 'retain-on-failure',
  },
  webServer: [
    { command: 'npm --prefix ../backend run build && node ../backend/dist/index.js', url: 'http://localhost:8787/api/config', env: { GEMINI_API_KEY: '', PORT: '8787', HOST: '0.0.0.0' }, reuseExistingServer: false },
    { command: 'node scripts/preview.mjs', url: 'http://localhost:5174', reuseExistingServer: false },
  ],
});
