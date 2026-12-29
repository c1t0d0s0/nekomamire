import { beforeEach, expect, test, vi } from 'vitest';
import { FavoriteSync, FAVORITES_SYNC_KEY } from '../src/cloud/favorites';
import { CloudError, type Doc, type Remote, type Trouble } from '../src/cloud/remote';
import { make, randomGenotype } from '../src/genetics/genotype';
import { Rng } from '../src/rng';
import { advance, ageDays, createWorld, YEAR } from '../src/sim/world';
import { addFavorite, everything, FAVORITES_KEY, FAVORITES_MAX, favorites, format, isFavorite, merge, parse, removeFavorite, renameFavorite, type Favorite } from '../src/storage/favorites';

let store: Map<string, string>;
const use = (m: Map<string, string>) => { store = m; };
beforeEach(() => {
  use(new Map());
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } });
});
const cat = (seed: number, name?: string) => ({ genotype: make({ O: [1, 0] }), seed, name });
const seeds = () => favorites().map((f) => f.seed).sort();

test('入れる、名前を変える、外す、もう一度入れる', () => {
  expect(addFavorite(cat(1, 'みけ'))).toBe('ok');
  addFavorite(cat(2));
  expect([isFavorite(cat(1)), isFavorite(cat(3)), seeds()]).toEqual([true, false, [1, 2]]);
  renameFavorite(cat(1, 'たま'));
  renameFavorite(cat(3, 'いない猫'));
  expect(favorites().map((f) => f.name).sort()).toEqual(['たま', undefined]);
  removeFavorite(cat(1));
  expect([seeds(), everything().length]).toEqual([[2], 2]);
  addFavorite(cat(1));
  expect(seeds()).toEqual([1, 2]);
});
test('200匹まで。いっぱいでも、外せば入る', () => {
  for (let i = 0; i < FAVORITES_MAX; i++) expect(addFavorite(cat(i))).toBe('ok');
  expect([addFavorite(cat(999)), addFavorite(cat(5))]).toEqual(['full', 'ok']);
  removeFavorite(cat(5));
  expect(addFavorite(cat(999))).toBe('ok');
  expect(format(everything()).length).toBeLessThan(200_000);
});
test('壊れた記録は無視し、読めない形式は null', () => {
  const good = JSON.parse(format([{ ...cat(1, 'み'), added: 1, at: 1 }]));
  const cats = [...good.cats, null, [1], [-1, 1, 1, 1, 0], [cat(1).genotype, 2 ** 24, 1, 1, 0], [3 << 22, 1, 1, 1, 0], [cat(1).genotype, 3, 'x', 1, 0]];
  expect(parse(JSON.stringify({ ...good, cats }))).toEqual([{ ...cat(1, 'み'), added: 1, at: 1 }]);
  expect([parse('こわれた'), parse('null'), parse(JSON.stringify({ ...good, version: 2 }))]).toEqual([null, null, null]);
  store.set(FAVORITES_KEY, 'こわれた');
  expect(favorites()).toEqual([]);
});
test('どちらから合わせても同じで、あとの変更が残る', () => {
  const f = (seed: number, at: number, more: Partial<Favorite> = {}): Favorite => ({ genotype: cat(0).genotype, seed, added: 1, at, ...more });
  const a = [f(1, 5), f(2, 5, { gone: true }), f(3, 7, { name: 'あ' })];
  const b = [f(1, 6, { gone: true }), f(2, 4), f(3, 7, { name: 'い' }), f(4, 1)];
  expect(format(merge(a, b))).toBe(format(merge(b, a)));
  expect(format(merge(merge(a, b), b))).toBe(format(merge(a, b)));
  expect(merge(a, b).filter((x) => !x.gone).map((x) => x.seed).sort()).toEqual([3, 4]);
});
test('迎えた猫は見た目と名前が同じで、ちょうど1歳から始まり、子を残せる', () => {
  const r = new Rng(3);
  const genes = [randomGenotype('XX', r), randomGenotype('XY', r)];
  const w = createWorld(genes, 9, [11, 22], [{ name: 'もも', age: YEAR }, { age: YEAR }]);
  expect(w.cats.map((c) => [c.genotype, c.seed, c.name, ageDays(w, c), c.neutered])).toEqual([[genes[0], 11, 'もも', YEAR, false], [genes[1], 22, undefined, YEAR, false]]);
  advance(w, YEAR * 11);
  expect(w.cats.length).toBeGreaterThan(2);
});

// ---- クラウド
class Server {
  docs = new Map<string, Doc>();
  writes = 0;
  trouble: Trouble | null = null;
  refuse = false;
  before?: () => void;
  remote: Remote = {
    read: async (uid) => { await null; if (this.trouble) throw new CloudError(this.trouble); return { doc: this.docs.get(uid) ?? null, time: 0 }; },
    write: async (uid, d, token) => {
      await null;
      const f = this.before; this.before = undefined; f?.();
      const old = this.docs.get(uid);
      if (this.refuse || (old?.token ?? null) !== token || d.rev !== (old?.rev ?? 0) + 1) throw new CloudError('changed');
      this.docs.set(uid, { ...d, token: `t${++this.writes}` });
      return { token: `t${this.writes}`, time: 0 };
    },
  };
  seeds = (uid = 'u') => parse(this.docs.get(uid)?.data ?? '')?.filter((f) => !f.gone).map((f) => f.seed).sort();
}
test('2台で別々に足しても両方残り、外したものは復活しない', async () => {
  const s = new Server();
  const [a, b] = [new Map<string, string>(), new Map<string, string>()];
  const [x, y] = [new FavoriteSync(), new FavoriteSync()];
  use(a); addFavorite(cat(1)); await x.begin('u', s.remote);
  use(b); addFavorite(cat(2)); await y.begin('u', s.remote);
  expect(seeds()).toEqual([1, 2]);
  use(a); addFavorite(cat(3)); expect(x.pending).toBe(true); await x.go(); expect([seeds(), x.pending]).toEqual([[1, 2, 3], false]);
  use(b); removeFavorite(cat(1)); await y.go(); expect(seeds()).toEqual([2, 3]);
  use(a); await x.go(); expect([seeds(), s.seeds()]).toEqual([[2, 3], [2, 3]]);
  const n = s.writes;
  await x.go(); // 変わっていなければ書かない
  expect(s.writes).toBe(n);
});
test('書き込む間際に先を越されても、読み直して合わせる', async () => {
  const s = new Server();
  addFavorite(cat(1));
  s.before = () => { s.docs.set('u', { rev: 1, op: 'x', token: 'other', data: format([{ ...cat(9), added: 1, at: 1 }]) }); };
  const x = new FavoriteSync();
  await x.begin('u', s.remote);
  expect([seeds(), s.seeds(), x.trouble]).toEqual([[1, 9], [1, 9], null]);
});
test('断られても端末のお気に入りは残り、ログアウトしても消さない。読めない形式は上書きしない', async () => {
  const s = new Server();
  addFavorite(cat(1));
  s.refuse = true;
  const x = new FavoriteSync();
  await x.begin('u', s.remote);
  expect([x.trouble, x.pending, seeds()]).toEqual(['denied', false, [1]]);
  x.forget();
  expect(seeds()).toEqual([1]);
  s.refuse = false;
  s.docs.set('u', { rev: 1, op: 'x', token: 'new', data: '{"app":"nekomamire-favorites","version":2}' });
  await x.begin('u', s.remote);
  expect([x.trouble, s.writes, seeds()]).toEqual(['newer', 0, [1]]);
});
test('ログアウトすると消え、別の人のものと混ざらない', async () => {
  const s = new Server();
  addFavorite(cat(1));
  const x = new FavoriteSync();
  await x.begin('u', s.remote);
  x.stop(); // ログインが切れて、そのまま別の人がログインした
  await x.begin('v', s.remote);
  expect([seeds(), s.seeds('u')]).toEqual([[], [1]]);
  addFavorite(cat(2));
  await x.go();
  x.forget();
  expect([seeds(), store.has(FAVORITES_SYNC_KEY), s.seeds('v')]).toEqual([[], false, [2]]);
});
