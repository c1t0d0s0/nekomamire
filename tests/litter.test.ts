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

test('猫トイレはどの部屋にもあり、画面からはみ出さず、ドアや猫が乗る場所と重ならない', async () => {
  const { doorsOf, drawPlace, sizeFor, trayOf } = await load();
  for (const [w, h] of screens) for (let place = 0; place < 12; place++) {
    const s = sizeFor(w, h);
    const t = trayOf(place, s)!;
    const [x0, x1, y0, y1] = [t.x - 64 * t.k, t.door + 10 * t.k, t.y - 35 * t.k, t.y + 16 * t.k];
    expect(x0).toBeGreaterThan(0);
    expect(y1).toBeLessThan(s.h);
    expect(y0).toBeGreaterThan(s.floor); // 壁ぎわの家具の前に、すき間がある
    for (const d of doorsOf(place, 12, s)) expect(x1).toBeLessThan(d.x);
    for (const p of drawPlace(nothing as CanvasRenderingContext2D, s, place, 12, 'spring')) {
      expect(p.x + p.w < x0 || p.x - p.w > x1 || p.y < y0 || p.y - 30 > y1, `${place} ${w} ${JSON.stringify(p)}`).toBe(true);
    }
  }
  expect(trayOf(-1, sizeFor(1280, 620))).toBeUndefined(); // 廊下
});

/** 20 匹の部屋を seconds 秒動かし、使った猫と、同時に向かった最大の数を返す */
async function live(w: number, h: number, seconds: number) {
  const { Scene } = await load();
  const rng = new Rng(5);
  const world = createWorld(Array.from({ length: 20 }, (_, i) => randomGenotype(i % 2 ? 'XY' : 'XX', rng)), 7);
  world.cats[1].birth = world.day - 20; // まだ使わない子猫
  world.cats[2].birth = world.day - 60;
  const scene = new Scene({ clientWidth: w, clientHeight: h } as HTMLCanvasElement, world, new Mansion(world, new Rng(3)));
  const inner = scene as unknown as { update(dt: number): void; actors: Map<number, { id: number; toilet?: { step: string } }>; rng: Rng };
  inner.rng = new Rng(11);
  scene.show(0);
  const steps = new Map<number, string[]>();
  let [most, used] = [0, 0];
  for (let t = 0; t < seconds; t += 0.05) {
    inner.update(0.05);
    const users = [...inner.actors.values()].filter((a) => a.toilet);
    most = Math.max(most, users.length);
    for (const { id, toilet } of users) {
      const list = steps.get(id) ?? [];
      if (list.at(-1) !== toilet!.step) steps.set(id, [...list, toilet!.step]);
      if (toilet!.step !== 'go') used += 0.05;
    }
  }
  return { steps, most, share: used / seconds };
}
test.each([[1280, 620], [390, 590]])('猫は1匹ずつ、掘る・しゃがむ・砂をかけるの順に使う(%i x %i)', async (w, h) => {
  const { steps, most, share } = await live(w, h, 400);
  expect(most).toBe(1);
  expect(steps.size).toBeGreaterThan(2);
  expect(steps.has(1)).toBe(false);
  expect(share).toBeGreaterThan(0.04);
  expect(share).toBeLessThan(0.3);
  const all = [...steps.values()].map((l) => l.join(' '));
  expect(all.some((l) => l.includes('go in dig squat cover out'))).toBe(true);
  for (const l of all) expect(l.replaceAll('go in dig squat cover out', '').replace(/go( in( dig( squat( cover)?)?)?)?$/, '').replaceAll('go', '').trim()).toBe('');
}, 60_000);
test('動きを減らす設定では、中でしゃがむだけになる', async () => {
  reduced = true;
  const { steps } = await live(1280, 620, 400);
  reduced = false;
  expect(steps.size).toBeGreaterThan(2);
  expect(new Set([...steps.values()].flat())).toEqual(new Set(['squat']));
}, 60_000);
