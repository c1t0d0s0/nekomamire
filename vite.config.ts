import { defineConfig } from 'vitest/config';
import { gtm } from './gtm';

export default defineConfig({
  base: './',
  plugins: [gtm(new URL('./config.js', import.meta.url))],
  build: { target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'] },
});
