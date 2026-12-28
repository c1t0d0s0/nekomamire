import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// ログインと保存のテスト。Firebase のエミュレーターの中で動かす(npm run test:cloud)
export default defineConfig({
  ...base,
  testDir: 'e2e-cloud',
  workers: 1,
  // 起動したばかりのエミュレーターは、最初の返事に時間がかかる
  expect: { timeout: 20_000 },
  use: { baseURL: 'http://localhost:4174', locale: 'ja-JP' },
  webServer: { command: 'node_modules/.bin/vite build --mode cloud --outDir node_modules/.cloud && exec node_modules/.bin/vite preview --outDir node_modules/.cloud --port 4174 --strictPort', url: 'http://localhost:4174', reuseExistingServer: false },
});
