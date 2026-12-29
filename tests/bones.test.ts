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
      expect([b.legs.length, ...b.legs.map((l) => l.length), b.tail.length], id).toEqual([4, 11, 11, 11, 11, 10]);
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
  // 表情は体が半分移るまで前のまま
  const f = new Motion();
  f.step('sit', sit, 0, 1);
  f.face({ eyes: 'open' });
  f.step('walkBack', walk, 0, 0.1);
  expect(f.face({ down: true }).down).toBeUndefined();
  f.step('walkBack', walk, 0, 0.2);
  expect(f.face({ down: true }).down).toBe(true);
  expect(mix(sit, walk, 0.5).coats).toHaveLength(2);
  expect(Object.keys(AGES)).toHaveLength(3);
});

test('体の向きを変えても、足は床に着き、形は飛ばずにつながる', () => {
  for (const id of ['walk', 'run'] as const) for (let t = 0; t < 1; t += 0.05) {
    let last = POSES[id].at(t, -Math.PI / 2).bones;
    for (let yaw = -90; yaw <= 90; yaw++) {
      const b = POSES[id].at(t, (yaw * Math.PI) / 180).bones;
      expect(numbers(b).every(Number.isFinite)).toBe(true);
      // どの向きでも床より下へ沈まない(足先の半径は 5.6)
      expect(Math.max(...b.legs.map((l) => l[4] + l[5])), `${id} ${yaw}`).toBeLessThan(5);
      const [p, q] = [last, b].map((v) => [...v.hip, ...v.chest, ...v.head, ...v.tail.slice(0, 9)]);
      expect(Math.max(...q.map((n, i) => Math.abs(n - p[i]))), `${id} ${yaw}`).toBeLessThan(2);
      last = b;
    }
  }
});

test('斜めに歩くとき、足は遠い順に重なり、奥行きは急に変わらない', () => {
  for (const id of ['walk', 'run'] as const) for (const sign of [1, -1]) {
    let last = POSES[id].at(0.3, 0).bones.legs.map((l) => l[8]);
    for (let deg = 1; deg <= 90; deg++) {
      const d = POSES[id].at(0.3, (sign * deg * Math.PI) / 180).bones.legs.map((l) => l[8]);
      // 同じ組の左右では、いつも見ている側の足が手前
      expect(d[0], `${id} ${sign * deg}`).toBeLessThan(d[1]);
      expect(d[2], `${id} ${sign * deg}`).toBeLessThan(d[3]);
      expect(Math.max(...d.map((v, i) => Math.abs(v - last[i])))).toBeLessThan(0.05);
      last = d;
    }
    // 正面と真後ろでは、進む側の 2 本だけが胴より手前
    expect(last.map((v) => v <= 0.5)).toEqual(sign > 0 ? [false, false, true, true] : [true, true, false, false]);
  }
});

test('足を動かしても、縞の数と色を決める基準は一緒に動かない', () => {
  for (const [id, leg] of [['scratch', 2], ['scratch', 3], ['groom', 3], ['wand', 3], ['walk', 0], ['run', 2], ['wrestle', 0], ['stretch', 2]] as const) {
    const root = POSES[id].at(0).bones.legs[leg];
    let [foot, rest] = [0, 0];
    for (let t = 0; t < 4; t += 0.02) {
      const l = POSES[id].at(t).bones.legs[leg];
      foot = Math.max(foot, Math.hypot(l[3] - l[0] - root[3] + root[0], l[4] - l[1] - root[4] + root[1]));
      rest = Math.max(rest, Math.hypot(l[9] - l[0] - root[9] + root[0], l[10] - l[1] - root[10] + root[1]));
    }
    expect(foot, id).toBeGreaterThan(1.9);
    expect(rest, id).toBeLessThan(foot * 0.5);
  }
  // 左右を入れ替えても、足先との位置関係は変わらない
  const l = POSES.scratch.at(0.1).bones;
  expect(place(l, 5, true).legs[2][9]).toBeCloseTo(5 - l.legs[2][9]);
});

test('奥へ向くと、背中の模様は頭の方向へ傾き、頭は背中の向こうにあるものとして描く', () => {
  for (const id of ['walk', 'run'] as const) for (const deg of [-90, -75, -60, -50]) {
    const { bones, face } = POSES[id].at(0.3, (deg * Math.PI) / 180);
    const { layout, frame: [x, y, , , rot] } = bones.coats.at(-1)!;
    expect([layout, face.behind]).toEqual(['back', true]);
    expect(Math.sin(rot) * (y - bones.head[1])).toBeCloseTo(Math.cos(rot) * (bones.head[0] - x));
  }
  expect(POSES.walk.at(0.3, Math.PI / 2).face.behind).toBe(false);
  expect(POSES.gomen.at(0).face.behind).toBeUndefined(); // 伏せた頭は手前にある
});
