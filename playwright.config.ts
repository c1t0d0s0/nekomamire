import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 3,
  fullyParallel: true,
  use: { baseURL: 'http://localhost:4175' },
  projects: [
    { name: 'pc', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
  ],
  webServer: { command: 'node_modules/.bin/vite build && exec node_modules/.bin/vite preview --port 4175 --strictPort', url: 'http://localhost:4175', reuseExistingServer: false },
});
