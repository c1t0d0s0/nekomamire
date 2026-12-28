import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 3,
  fullyParallel: true,
  use: { baseURL: 'http://localhost:4175', locale: 'ja-JP' },
  projects: [
    { name: 'pc', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
  ],
  // 公開用の dist を上書きせず、Google Tag Manager のタグも入れずにビルドする
  webServer: { command: 'node_modules/.bin/vite build --mode e2e --outDir node_modules/.e2e && exec node_modules/.bin/vite preview --outDir node_modules/.e2e --port 4175 --strictPort', url: 'http://localhost:4175', reuseExistingServer: false },
});
