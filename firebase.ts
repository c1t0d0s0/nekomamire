import { existsSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { readValue } from './gtm.ts';
import type { FirebaseConfig } from './src/cloud/config.ts';

const NAMES = { apiKey: 'FIREBASE_API_KEY', authDomain: 'FIREBASE_AUTH_DOMAIN', projectId: 'FIREBASE_PROJECT_ID', appId: 'FIREBASE_APP_ID' } as const;

/** 環境変数に 1 つでも値があれば環境変数から、なければ config.js から読む。1 つもなければ null、一部だけならエラー */
export function firebaseConfig(env: Record<string, string | undefined>, source: string): FirebaseConfig | null {
  const names = Object.values(NAMES);
  const fromEnv = names.some((n) => env[n]?.trim());
  const read = (n: string) => (fromEnv ? env[n]?.trim() : readValue(source, n)) || undefined;
  const missing = names.filter((n) => !read(n));
  if (missing.length === names.length) return null;
  if (missing.length) throw new Error(`Firebase の設定が足りません: ${missing.join('、')}(${fromEnv ? '環境変数' : 'config.js'})`);
  return Object.fromEntries(Object.entries(NAMES).map(([k, n]) => [k, read(n)])) as unknown as FirebaseConfig;
}

/** Firebase の設定をページに渡す。--mode e2e では設定なし、--mode cloud では手元のエミュレーターにつなぐ */
export function firebase(file: URL): Plugin {
  return {
    name: 'firebase-config',
    config(_, { mode }) {
      const emulator = mode === 'cloud';
      const config = mode === 'e2e' || mode === 'test' ? null
        : emulator ? { apiKey: 'demo', authDomain: 'demo-nekomamire.firebaseapp.com', projectId: 'demo-nekomamire', appId: 'demo' }
          : firebaseConfig(process.env, existsSync(file) ? readFileSync(file, 'utf8') : '');
      return { define: { __FIREBASE__: JSON.stringify(config), __EMULATOR__: JSON.stringify(emulator) } };
    },
  };
}
