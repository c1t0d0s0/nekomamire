import { expect, test } from 'vitest';
import { blocker, clearance, heading, nearness, type Body } from '../src/render/steer';

const bounds = { x0: 0, y0: 0, x1: 1000, y1: 500 };
const cat = (x: number, y: number): Body => ({ x, y, rx: 33, ry: 20 });

/** 目的地まで歩かせ、途中でいちばん近づいた距離を返す */
function walk(cats: { me: Body; goal: [number, number] }[], still: Body[] = []) {
  let closest = Infinity;
  const dir = cats.map(({ me, goal }) => Math.atan2(goal[1] - me.y, goal[0] - me.x));
  const done = new Set<number>();
  for (let n = 0; n < 4000 && done.size < cats.length; n++) cats.forEach(({ me, goal }, i) => {
    const d = Math.hypot(goal[0] - me.x, goal[1] - me.y);
    if (d < 3) { done.add(i); return; }
    const others = [...still, ...cats.filter((c) => c.me !== me).map((c) => c.me)];
    const way = heading(me, Math.atan2(goal[1] - me.y, goal[0] - me.x), dir[i], Math.min(d, 95), others, bounds);
    dir[i] = way.angle;
    const [x, y] = [me.x + Math.cos(way.angle), me.y + Math.sin(way.angle)];
    if (!blocker(me, x, y, others)) { me.x = x; me.y = y; }
    closest = Math.min(closest, ...others.map((o) => nearness(me, o)));
  });
  return { done: done.size, closest };
}

test('進む先に猫がいると、そこまでの距離がわかる', () => {
  expect(clearance(cat(100, 250), 0, [cat(300, 250)], bounds)).toBeCloseTo(200 - 66 * 1.08);
  expect(clearance(cat(100, 250), Math.PI, [cat(300, 250)], bounds)).toBeCloseTo(100); // 反対側は壁まで
  // 重なっていても、離れる向きには動ける
  expect(blocker(cat(100, 250), 101, 250, [cat(120, 250)])).toBeDefined();
  expect(blocker(cat(100, 250), 99, 250, [cat(120, 250)])).toBeUndefined();
});
test('座っている猫を回り込み、すり抜けない', () => {
  const r = walk([{ me: cat(100, 250), goal: [900, 250] }], [cat(400, 250), cat(620, 235), cat(620, 300)]);
  expect(r.done).toBe(1);
  expect(r.closest).toBeGreaterThanOrEqual(1);
});
test('向かい合って歩く猫は、よけてすれ違う', () => {
  for (const off of [0, 5, -12, 25]) {
    const r = walk([{ me: cat(100, 250), goal: [900, 250] }, { me: cat(900, 250 + off), goal: [100, 250 + off] }]);
    expect(r.done, String(off)).toBe(2);
    expect(r.closest).toBeGreaterThanOrEqual(0.99);
  }
});
