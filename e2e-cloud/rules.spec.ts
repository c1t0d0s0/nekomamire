import { expect, test } from '@playwright/test';

const ROOT = 'projects/demo-nekomamire/databases/(default)/documents';
const API = `http://127.0.0.1:8180/v1/${ROOT}`;
test.beforeEach(({}, info) => { test.skip(info.project.name !== 'pc', '画面の大きさに関係しない'); });

async function login(sub: string): Promise<{ uid: string; token: string }> {
  const r = await fetch('http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ postBody: `providerId=google.com&id_token=${encodeURIComponent(JSON.stringify({ sub, email: `${sub}@example.com`, email_verified: true }))}`, requestUri: 'http://localhost', returnSecureToken: true }),
  });
  const d = await r.json();
  return { uid: d.localId, token: d.idToken };
}
const auth = (token?: string): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});
const good = (rev: number): Record<string, unknown> => ({ rev: { integerValue: String(rev) }, op: { stringValue: 'x' }, data: { stringValue: 'abc' } });
async function write(path: string, fields: Record<string, unknown>, token?: string, stamp = true): Promise<number> {
  const r = await fetch(`${API}:commit`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...auth(token) },
    body: JSON.stringify({ writes: [{ update: { name: `${ROOT}/${path}`, fields }, ...(stamp ? { updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }] } : {}) }] }),
  });
  return r.status;
}
const read = async (path: string, token?: string) => (await fetch(`${API}/${path}`, { headers: auth(token) })).status;
const remove = async (path: string, token?: string) => (await fetch(`${API}/${path}`, { method: 'DELETE', headers: auth(token) })).status;

test('本人だけが読み書きと削除をできる', async () => {
  const [a, b] = [await login(`r${Date.now()}`), await login(`s${Date.now()}`)];
  const path = `saves/${a.uid}`;
  expect(await write(path, good(1), b.token)).toBe(403);
  expect(await write(path, good(1))).toBe(403);
  expect(await write(path, good(1), a.token)).toBe(200);
  expect([await read(path, a.token), await read(path, b.token), await read(path)]).toEqual([200, 403, 403]);
  expect(await read('saves', a.token)).toBe(403); // 一覧
  expect(await write(path, good(2), b.token)).toBe(403);
  expect([await remove(path, b.token), await remove(path), await remove(path, a.token)]).toEqual([403, 403, 200]);
  for (const other of [`users/${a.uid}`, `${path}/more/x`]) expect(await write(other, good(1), a.token)).toBe(403);
});
test('お気に入りも、本人だけが決まった形で読み書きできる', async () => {
  const [a, b] = [await login(`f${Date.now()}`), await login(`g${Date.now()}`)];
  const path = `favorites/${a.uid}`;
  expect([await write(path, good(1), b.token), await write(path, good(1)), await write(path, good(2), a.token)]).toEqual([403, 403, 403]);
  expect(await write(path, good(1), a.token)).toBe(200);
  expect([await read(path, a.token), await read(path, b.token), await read(path), await read('favorites', a.token)]).toEqual([200, 403, 403, 403]);
  expect([await write(path, good(2), b.token), await write(path, good(3), a.token), await write(path, { ...good(2), data: { stringValue: 'x'.repeat(200_001) } }, a.token)]).toEqual([403, 403, 403]);
  expect(await write(path, { ...good(2), data: { stringValue: 'x'.repeat(200_000) } }, a.token)).toBe(200);
  expect([await remove(path, b.token), await remove(path, a.token)]).toEqual([403, 200]);
});
test('形の違う書き込みと、更新番号が続いていない書き込みを断る', async () => {
  const { uid, token } = await login(`t${Date.now()}`);
  const path = `saves/${uid}`;
  expect(await write(path, good(2), token)).toBe(403);
  expect(await write(path, good(1), token)).toBe(200);
  for (const bad of [
    good(1), good(3), { ...good(2), rev: { stringValue: '2' } }, { ...good(2), extra: { stringValue: 'x' } }, { ...good(2), op: { stringValue: 'x'.repeat(65) } },
    { ...good(2), data: { integerValue: '1' } }, { ...good(2), data: { stringValue: 'x'.repeat(1_000_001) } }, { rev: good(2).rev, op: good(2).op },
  ]) expect(await write(path, bad, token)).toBe(403);
  expect(await write(path, good(2), token, false)).toBe(403); // 更新時刻がない
  expect(await write(path, { ...good(2), data: { stringValue: 'x'.repeat(1_000_000) } }, token)).toBe(200);
});
