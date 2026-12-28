import { expect, test } from 'vitest';
import { along, gateTo, through, wayOf } from '../src/render/passage';
import { doorsOf, sizeFor } from '../src/render/room';
import { corridorOf } from '../src/sim/mansion';

const sizes = [sizeFor(1280, 626), sizeFor(390, 590)];

test('廊下からの行き先ごとに、使うドアや階段が決まる', () => {
  for (const s of sizes) {
    const middle = corridorOf(1); // 3 階建ての 2 階
    const doors = doorsOf(middle, 11, s);
    const way = (to: number) => { const d = gateTo(doors, middle, to)!; return [d.to, wayOf(middle, d)]; };
    expect(way(6)).toEqual([6, 'door']);
    expect(way(2)).toEqual([corridorOf(0), 'down']);
    expect(way(corridorOf(0))).toEqual([corridorOf(0), 'down']);
    expect(way(9)).toEqual([corridorOf(2), 'up']);
    // どの出入り口も床から始まり、重ならずに画面に収まる
    const sorted = [...doors].sort((a, b) => a.x - b.x);
    sorted.forEach((d, i) => {
      expect(d.y + d.h).toBeCloseTo(s.floor);
      expect(d.x).toBeGreaterThanOrEqual(i ? sorted[i - 1].x + sorted[i - 1].w + 8 : 5);
    });
  }
});
test('出入り口の前から始まり、見えなくなって終わる', () => {
  for (const s of sizes) for (const d of doorsOf(corridorOf(1), 11, s)) {
    const way = wayOf(corridorOf(1), d);
    let last = through(way, d, s, 0);
    expect(last).toMatchObject({ x: d.x + d.w / 2, y: s.floor + 16, k: 0.8, alpha: 1 }); // 床の奥の端に立つ猫と同じ
    for (let p = 0.02; p <= 1.0001; p += 0.02) {
      const v = through(way, d, s, p);
      expect(Math.abs(v.y - last.y)).toBeLessThan(4);
      last = v;
    }
    if (way === 'down') expect(last.y - 100 * last.k).toBeGreaterThan(last.below! - 5);
    else expect(last.alpha).toBeCloseTo(0);
  }
});
test('折れ線の途中の位置がわかる', () => {
  const line: [number, number][] = [[0, 0], [0, 1], [3, 1]];
  expect(along(line, 0)).toEqual({ x: 0, y: 0, leg: 0 });
  expect(along(line, 0.125)).toEqual({ x: 0, y: 0.5, leg: 0 });
  expect(along(line, 0.625)).toEqual({ x: 1.5, y: 1, leg: 1 });
  expect(along(line, 1)).toEqual({ x: 3, y: 1, leg: 1 });
});
