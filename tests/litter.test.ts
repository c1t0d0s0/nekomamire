import { beforeAll, expect, test, vi } from 'vitest';
import { randomGenotype } from '../src/genetics/genotype';
import { Rng } from '../src/rng';
import { Mansion } from '../src/sim/mansion';
import { createWorld } from '../src/sim/world';

// 絵は描かず、位置と動きだけを確かめる
const nothing: unknown = new Proxy(function () {}, { get: (_, k) => (k === 'getTransform' ? () => ({ a: 1, b: 0 }) : k === 'globalAlpha' ? 1 : nothing), set: () => true, apply: () => nothing });
let reduced = false;
beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => ({ clientWidth: 0, clientHeight: 0, getContext: () => nothing }) });
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  vi.stubGlobal('Path2D', class { constructor() { return nothing as object; } });
});
const screens = [[1280, 620], [390, 590], [844, 230], [1920, 900]];
const load = async () => ({ ...(await import('../src/render/room')), ...(await import('../src/render/scene')) });

test('猫トイレと器はどの部屋にもあり、画面からはみ出さず、ドアや猫が乗る場所と重ならない', async () => {
  const { dishesOf, doorsOf, drawPlace, sizeFor, trayOf } = await load();
  for (const [w, h] of screens) for (let place = 0; place < 12; place++) {
    const s = sizeFor(w, h);
    const t = trayOf(place, s)!;
    const d = dishesOf(place, s)!;
    const perches = drawPlace(nothing as CanvasRenderingContext2D, s, place, 12, 'spring');
    const tray = [t.x - 64 * t.k, t.door + 10 * t.k, t.y - 35 * t.k, t.y + 16 * t.k];
    const dish = [d.x - 49 * d.k, d.x + 49 * d.k, d.y - 12 * d.k, d.y + 15 * d.k];
    for (const [x0, x1, y0, y1] of [tray, dish]) {
      expect(x0).toBeGreaterThan(0);
      expect(x1).toBeLessThan(s.w);
      expect(y1).toBeLessThan(s.h);
      expect(y0).toBeGreaterThan(s.floor); // 壁ぎわの家具の前に、すき間がある
      for (const o of doorsOf(place, 12, s)) expect(x1 < o.x || y0 > s.floor + 30).toBe(true); // ドアの前の敷物より手前
      for (const p of perches) expect(p.x + p.w < x0 || p.x - p.w > x1 || p.y < y0 || p.y - 30 > y1, `${place} ${w} ${JSON.stringify(p)}`).toBe(true);
    }
    // 食べる猫と飲む猫が立つ場所は、猫トイレの出入り口と離れ、壁にもかからない
    expect(d.x - 145 * d.k).toBeGreaterThan(d.row - t.row > 0.2 ? 0 : tray[1]);
    expect(d.x + 145 * d.k).toBeLessThan(s.w);
  }
  expect(trayOf(-1, sizeFor(1280, 620))).toBeUndefined(); // 廊下
  expect(dishesOf(-1, sizeFor(1280, 620))).toBeUndefined();
});

type At = 'litter' | 'food' | 'water';
const ATS: At[] = ['litter', 'food', 'water'];
/** 20 匹の部屋を seconds 秒動かし、場所ごとに、使った猫の仕草、同時に向かった最大の数、使われた割合を返す */
async function live(w: number, h: number, seconds: number) {
  const { Scene } = await load();
  const rng = new Rng(5);
  const world = createWorld(Array.from({ length: 20 }, (_, i) => randomGenotype(i % 2 ? 'XY' : 'XX', rng)), 7);
  world.cats[1].birth = world.day - 20; // まだ使わない子猫
  world.cats[2].birth = world.day - 60;
  const scene = new Scene({ clientWidth: w, clientHeight: h } as HTMLCanvasElement, world, new Mansion(world, new Rng(3)));
  const inner = scene as unknown as { update(dt: number): void; actors: Map<number, { id: number; visit?: { at: At; step: string } }>; rng: Rng };
  inner.rng = new Rng(11);
  scene.show(0);
  const one = () => ({ steps: new Map<number, string[]>(), most: 0, share: 0 });
  const seen = { litter: one(), food: one(), water: one() };
  for (let t = 0; t < seconds; t += 0.05) {
    inner.update(0.05);
    for (const at of ATS) {
      const o = seen[at];
      const users = [...inner.actors.values()].filter((a) => a.visit?.at === at);
      o.most = Math.max(o.most, users.length);
      for (const { id, visit } of users) {
        const list = o.steps.get(id) ?? [];
        if (list.at(-1) !== visit!.step) o.steps.set(id, [...list, visit!.step]);
        if (visit!.step !== 'go') o.share += 0.05 / seconds;
      }
    }
  }
  return seen;
}
const ORDER = { litter: ['go', 'in', 'dig', 'squat', 'cover', 'out'], food: ['go', 'in', 'eat', 'lick'], water: ['go', 'in', 'drink', 'lick'] };
test.each([[1280, 620], [390, 590]])('猫トイレも器も1匹ずつ、決まった順に使う(%i x %i)', async (w, h) => {
  const seen = await live(w, h, 400);
  for (const at of ATS) {
    const { steps, most, share } = seen[at];
    expect(most, at).toBe(1);
    expect(steps.size, at).toBeGreaterThan(2);
    expect(steps.has(1), at).toBe(false);
    expect(share, at).toBeGreaterThan(0.04);
    expect(share, at).toBeLessThan(0.3);
    let whole = 0;
    for (const list of steps.values()) list.forEach((step, i) => {
      const n = ORDER[at].indexOf(step);
      if (n > 0) expect(list[i - 1], `${at} ${list}`).toBe(ORDER[at][n - 1]);
      if (n === ORDER[at].length - 1) whole++;
      // 途中でやめるのは、着く前だけ
      if (n > 0 && n < ORDER[at].length - 1 && i < list.length - 1) expect(list[i + 1], `${at} ${list}`).toBe(ORDER[at][n + 1]);
    });
    expect(whole, at).toBeGreaterThan(2);
  }
}, 60_000);
test('動きを減らす設定では、使っている姿だけになる', async () => {
  reduced = true;
  const seen = await live(1280, 620, 400);
  reduced = false;
  for (const [at, pose] of [['litter', 'squat'], ['food', 'eat'], ['water', 'drink']] as const) {
    expect(seen[at].steps.size).toBeGreaterThan(2);
    expect(new Set([...seen[at].steps.values()].flat())).toEqual(new Set([pose]));
  }
}, 60_000);
