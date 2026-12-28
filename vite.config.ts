import { defineConfig } from 'vitest/config';
import { firebase } from './firebase.ts';
import { gtm } from './gtm.ts';

export default defineConfig({
  base: './',
  plugins: [gtm(new URL('./config.js', import.meta.url)), firebase(new URL('./config.js', import.meta.url))],
  build: { target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'] },
});
