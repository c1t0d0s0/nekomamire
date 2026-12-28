import { expect, test } from 'vitest';
import { mix, place } from '../src/render/bones';
import { AGES, Motion, POSES, POSE_IDS, WALK_SPEED } from '../src/render/poses';

const numbers = (v: unknown): number[] => (typeof v === 'number' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(numbers) : []);

test('どの仕草も同じ骨組みで、急に飛ばずに動く', () => {
  for (const id of POSE_IDS) for (const at of [POSES[id].at, POSES[id].other]) {
    if (!at) continue;
    let last = at(0).bones;
    for (let t = 0; t < 12; t += 1 / 60) {
      const b = at(t).bones;
      const v = numbers(b);
      expect(v.every(Number.isFinite), id).toBe(true);
      expect([b.legs.length, ...b.legs.map((l) => l.length), b.tail.length], id).toEqual([4, 9, 9, 9, 9, 10]);
      // 1 コマで動くのは、いちばん速い走る足でも数 px まで
      const p = numbers(last);
      expect(Math.max(...v.map((n, i) => Math.abs(n - p[i]))), `${id} ${t}`).toBeLessThan(7);
      last = b;
    }
  }
});

test('歩く足は、床に着いている間は体と同じ速さで後ろへ流れる', () => {
  const dt = 0.001;
  let planted = 0;
  for (let t = 0; t < 2; t += 0.01) {
    const [a, b] = [POSES.walk.at(t).bones.legs[0], POSES.walk.at(t + dt).bones.legs[0]];
    if (a[4] < -5.61 || b[4] < -5.61 || b[3] > a[3]) continue;
    planted++;
    expect((a[3] - b[3]) / dt).toBeCloseTo(WALK_SPEED, 3);
  }
  expect(planted).toBeGreaterThan(100);
});

test('仕草や向きが変わっても、体は飛ばずにつながる', () => {
  const m = new Motion();
  const sit = POSES.sit.at(1).bones;
  const walk = place(POSES.walk.at(1).bones, 0, true);
  m.step('sit', sit, 10, 1);
  // 立ち位置が同時に 5 動いても、画面上の頭の位置は変わらない
  expect(m.step('walk', walk, 15, 0).head[0] + 15).toBeCloseTo(sit.head[0] + 10);
  expect(m.step('walk', walk, 15, 1).head).toEqual(walk.head);
  expect(mix(sit, walk, 0.5).coats).toHaveLength(2);
  expect(Object.keys(AGES)).toHaveLength(3);
});
