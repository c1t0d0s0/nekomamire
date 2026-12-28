import type { Layout } from './skin';

/** 模様を掛ける枠。x, y, rx, ry, rot。rx が負なら左右反転 */
export interface Coat { layout: Layout; frame: number[]; alpha: number }
/**
 * どの仕草にも共通の骨組み。数値だけなので、2 つの仕草の間をなめらかにつなげる。
 * 足元の中央が原点で、床は y = 0。
 */
export interface Bones {
  /** x, y, 半径 */
  hip: number[];
  chest: number[];
  /** x, y, 傾き, 大きさ */
  head: number[];
  /** 後ろ手前、後ろ奥、前手前、前奥。付け根 x, y, 半径、足先 x, y, 半径、線を引く割合、重なり(1 顔より前、2 小物より前)、奥行き(0 がいちばん手前、1 がいちばん奥。0.5 を超えると胴の後ろ)、基準の姿勢での足先 x, y(足の縞の数と色は、動いている間も変わらないよう、ここから決める) */
  legs: number[][];
  /** 3 次ベジェの 4 点、太さ、手前に重ねるか(1 なら胴より前、2 なら頭よりも前) */
  tail: number[];
  coats: Coat[];
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const between = (a: number[], b: number[], k: number) => a.map((v, i) => lerp(v, b[i], k));

export function mix(a: Bones, b: Bones, k: number): Bones {
  const [from, to] = [a.coats[a.coats.length - 1], b.coats[0]];
  const frame = between(from.frame.map((v, i) => (i === 2 ? Math.abs(v) : v)), to.frame.map((v, i) => (i === 2 ? Math.abs(v) : v)), k);
  const as = (c: Coat, alpha: number): Coat => ({ layout: c.layout, frame: frame.map((v, i) => (i === 2 ? v * Math.sign(c.frame[2]) : v)), alpha });
  const same = from.layout === to.layout && from.frame[2] * to.frame[2] > 0;
  return {
    hip: between(a.hip, b.hip, k), chest: between(a.chest, b.chest, k), head: between(a.head, b.head, k),
    legs: a.legs.map((l, i) => between(l, b.legs[i], k).map((v, j) => (j === 7 ? (k < 0.5 ? l : b.legs[i])[7] : v))),
    tail: between(a.tail, b.tail, k),
    coats: same ? [as(to, 1)] : [as(from, 1), as(to, k)],
  };
}
/** 横へずらす。flip なら左右も入れ替える */
export function place(b: Bones, dx: number, flip = false): Bones {
  const f = flip ? -1 : 1;
  const x = (v: number) => v * f + dx;
  return {
    hip: [x(b.hip[0]), b.hip[1], b.hip[2]], chest: [x(b.chest[0]), b.chest[1], b.chest[2]],
    head: [x(b.head[0]), b.head[1], b.head[2] * f, b.head[3]],
    legs: b.legs.map((l) => l.map((v, i) => (i === 0 || i === 3 || i === 9 ? x(v) : v))),
    tail: b.tail.map((v, i) => (i < 8 && i % 2 === 0 ? x(v) : v)),
    coats: b.coats.map((c) => ({ ...c, frame: [x(c.frame[0]), c.frame[1], c.frame[2] * f, c.frame[3], c.frame[4] * f] })),
  };
}

export const HEAD_W = 30;
export const HEAD_H = 24;
export const TAIL_STEPS = 8;
export function tailPoint(p: number[], t: number): [number, number] {
  const u = 1 - t;
  const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [a * p[0] + b * p[2] + c * p[4] + d * p[6], a * p[1] + b * p[3] + c * p[5] + d * p[7]];
}

// ---- 輪郭。各部位までの距離をなめらかに混ぜ、0 になるところを 1 本の線でなぞる
const STEP = 3.2;
let core = new Float32Array(0);
let field = new Float32Array(0);
/** k の範囲でなめらかに溶け合わせる */
const melt = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
function capsule(px: number, py: number, ax: number, ay: number, ar: number, bx: number, by: number, br: number): number {
  // 1 匹につき数千回呼ぶので、遅い Math.hypot や配列は使わない
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  const x = px - ax - dx * t;
  const y = py - ay - dy * t;
  return Math.sqrt(x * x + y * y) - ar - (br - ar) * t;
}

export function silhouette(b: Bones): Path2D {
  const [hw, hh] = [HEAD_W * b.head[3], HEAD_H * b.head[3]];
  const xs = [b.hip[0] - b.hip[2], b.hip[0] + b.hip[2], b.chest[0] - b.chest[2], b.chest[0] + b.chest[2], b.head[0] - hw, b.head[0] + hw];
  const ys = [b.hip[1] - b.hip[2], b.chest[1] - b.chest[2], b.head[1] - hw];
  for (const l of b.legs) { xs.push(l[0] - l[2], l[0] + l[2], l[3] - l[5], l[3] + l[5]); ys.push(l[1] - l[2], l[4] - l[5]); }
  const w = b.tail[8] / 2;
  for (let i = 0; i < 8; i += 2) { xs.push(b.tail[i] - w, b.tail[i] + w); ys.push(b.tail[i + 1] - w); }
  const x0 = Math.min(...xs) - 6;
  const y0 = Math.min(...ys) - 6;
  const nx = Math.ceil((Math.max(...xs) + 6 - x0) / STEP) + 1;
  const ny = Math.ceil((6 - y0) / STEP) + 1;
  if (core.length < nx * ny) { core = new Float32Array(nx * ny); field = new Float32Array(nx * ny); }

  const [cos, sin] = [Math.cos(b.head[2]), Math.sin(b.head[2])];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * STEP;
    const y = y0 + j * STEP;
    const body = capsule(x, y, b.hip[0], b.hip[1], b.hip[2], b.chest[0], b.chest[1], b.chest[2]);
    const dx = x - b.head[0];
    const dy = y - b.head[1];
    // 頭は、横に広いまる。下ぶくれにする
    const u = dx * cos + dy * sin;
    const v = dy * cos - dx * sin;
    const wide = hw * (v < 0 ? 1 - 0.1 * (v / hh) ** 2 : 1);
    const p = u / wide;
    const q = v / hh;
    const k0 = Math.sqrt(p * p + q * q);
    const k1 = Math.sqrt((p / wide) ** 2 + (q / hh) ** 2) || 1;
    core[j * nx + i] = field[j * nx + i] = melt(body, (k0 * (k0 - 1)) / k1, 6);
  }
  // 足としっぽは胴とだけ溶け合う(足どうしはくっつかない)
  let soft = 3.5; // 足は形がくずれないよう、付け根だけなじませる
  const limb = (l: number, r: number, t: number, d: (x: number, y: number) => number) => {
    const [i0, i1] = [Math.max(0, Math.floor((l - 9 - x0) / STEP)), Math.min(nx - 1, Math.ceil((r + 9 - x0) / STEP))];
    for (let j = Math.max(0, Math.floor((t - 9 - y0) / STEP)); j < ny; j++) for (let i = i0; i <= i1; i++) {
      const n = j * nx + i;
      if (core[n] < -8) continue; // 体の奥は輪郭に関わらない
      field[n] = Math.min(field[n], melt(core[n], d(x0 + i * STEP, y0 + j * STEP), soft));
    }
  };
  for (const l of b.legs) {
    if (l[7] || l[8] > 0.5) continue;
    limb(Math.min(l[0] - l[2], l[3] - l[5]), Math.max(l[0] + l[2], l[3] + l[5]), Math.min(l[1] - l[2], l[4] - l[5]),
      (x, y) => capsule(x, y, l[0], l[1], l[2], l[3], l[4], l[5]));
  }
  const tail = Array.from({ length: TAIL_STEPS + 1 }, (_, i) => tailPoint(b.tail, i / TAIL_STEPS));
  limb(Math.min(...tail.map((p) => p[0])) - w, Math.max(...tail.map((p) => p[0])) + w, Math.min(...tail.map((p) => p[1])) - w, (x, y) => {
    let best = 1e9;
    for (let i = 0; i < TAIL_STEPS; i++) {
      const d = capsule(x, y, tail[i][0], tail[i][1], w, tail[i + 1][0], tail[i + 1][1], w);
      if (d < best) { best = d; soft = Math.max(1, 11 - i * 3.3); } // 先へ行くほど溶け合わない
    }
    return best;
  });
  // 床に触れるところは、もちのように平らになる
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const n = j * nx + i;
    field[n] = -melt(-field[n], -(y0 + j * STEP), 5);
  }
  return trace(x0, y0, nx, ny);
}

/** field が 0 になる線をたどって閉じた曲線にする */
function trace(x0: number, y0: number, nx: number, ny: number): Path2D {
  const next = new Map<number, number>();
  const points = new Map<number, [number, number]>();
  // 格子の辺に番号を付ける: 横の辺は 2n、縦の辺は 2n + 1
  const cross = (edge: number) => {
    if (points.has(edge)) return edge;
    const n = edge >> 1;
    const m = edge & 1 ? n + nx : n + 1;
    const t = field[n] / (field[n] - field[m]);
    const [i, j] = [n % nx, Math.floor(n / nx)];
    points.set(edge, edge & 1 ? [x0 + i * STEP, y0 + (j + t) * STEP] : [x0 + (i + t) * STEP, y0 + j * STEP]);
    return edge;
  };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const n = j * nx + i;
    const c = (field[n] < 0 ? 1 : 0) | (field[n + 1] < 0 ? 2 : 0) | (field[n + nx + 1] < 0 ? 4 : 0) | (field[n + nx] < 0 ? 8 : 0);
    if (c === 0 || c === 15) continue;
    const [top, right, bottom, left] = [2 * n, 2 * (n + 1) + 1, 2 * (n + nx), 2 * n + 1];
    // 中を右手に見て進む
    const go = (a: number, z: number) => next.set(cross(a), cross(z));
    switch (c) {
      case 1: go(left, top); break;
      case 2: go(top, right); break;
      case 3: go(left, right); break;
      case 4: go(right, bottom); break;
      case 5: go(left, top); go(right, bottom); break;
      case 6: go(top, bottom); break;
      case 7: go(left, bottom); break;
      case 8: go(bottom, left); break;
      case 9: go(bottom, top); break;
      case 10: go(top, right); go(bottom, left); break;
      case 11: go(bottom, right); break;
      case 12: go(right, left); break;
      case 13: go(right, top); break;
      case 14: go(top, left); break;
    }
  }
  const path = new Path2D();
  while (next.size) {
    const loop: [number, number][] = [];
    let e = next.keys().next().value!;
    while (next.has(e)) {
      loop.push(points.get(e)!);
      const to = next.get(e)!;
      next.delete(e);
      e = to;
    }
    if (loop.length < 6) continue;
    const mid = (i: number): [number, number] => {
      const [a, b] = [loop[i], loop[(i + 1) % loop.length]];
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    };
    path.moveTo(...mid(0));
    for (let i = 1; i <= loop.length; i++) path.quadraticCurveTo(...loop[i % loop.length], ...mid(i % loop.length));
    path.closePath();
  }
  return path;
}
