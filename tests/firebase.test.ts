import { expect, test } from 'vitest';
import { firebaseConfig } from '../firebase';

const env = { FIREBASE_API_KEY: 'k', FIREBASE_AUTH_DOMAIN: 'x.firebaseapp.com', FIREBASE_PROJECT_ID: 'x', FIREBASE_APP_ID: '1:2:web:3' };
const want = { apiKey: 'k', authDomain: 'x.firebaseapp.com', projectId: 'x', appId: '1:2:web:3' };
const file = Object.entries(env).map(([k, v]) => `const ${k} = '${v}';`).join('\n');

test('環境変数か config.js から Firebase の設定を読む', () => {
  expect(firebaseConfig(env, '')).toEqual(want);
  expect(firebaseConfig({}, `const GTM_ID = 'GTM-A';\n${file}`)).toEqual(want);
  expect(firebaseConfig({ ...env, FIREBASE_PROJECT_ID: 'env' }, file)?.projectId).toBe('env');
});
test('設定がなければ null、一部だけなら足りない名前を知らせる', () => {
  expect(firebaseConfig({ FIREBASE_API_KEY: '', FIREBASE_APP_ID: ' ' }, "const GTM_ID = 'GTM-A';")).toBeNull();
  expect(() => firebaseConfig({ ...env, FIREBASE_APP_ID: '' }, file)).toThrow('FIREBASE_APP_ID(環境変数)');
  expect(() => firebaseConfig({}, "const FIREBASE_API_KEY = 'k';")).toThrow('FIREBASE_AUTH_DOMAIN、FIREBASE_PROJECT_ID、FIREBASE_APP_ID(config.js)');
});
