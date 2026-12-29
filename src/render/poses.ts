import { L } from '../i18n';
import { drawBody, line, type AgeClass, type Ctx, type Face } from './body';
import { HEAD_H, mix, place, type Bones, type Coat } from './bones';
import type { Layout, Skin } from './skin';

export type PoseKind = '動き' | '遊び' | '寝姿' | 'くつろぎ';
export type { AgeClass };
const { sin, cos, PI, abs, max, min } = Math;
const TAU = PI * 2;

export interface Age { name: string; scale: number; head: number }
export const AGES: Record<AgeClass, Age> = {
  kitten: { name: L('子猫', 'Kitten'), scale: 0.62, head: 0.94 },
  adult: { name: L('成猫', 'Adult'), scale: 1, head: 0.77 },
  senior: { name: L('高齢猫', 'Senior'), scale: 0.98, head: 0.77 },
};

const frac = (v: number) => v - Math.floor(v);
const ease = (k: number) => k * k * (3 - 2 * k);
/** k が a から b へ進む間に 0 → 1 */
const ramp = (a: number, b: number, k: number) => ease(max(0, min(1, (k - a) / (b - a))));
const WAG = 1.6;

/** 1 匹のある瞬間 */
export interface Still { bones: Bones; face: Face }

/** 動かす足に、基準の姿勢での足先の位置を付ける */
const held = (l: number[], x: number, y: number): number[] => [...[...l, 0, 0, 0].slice(0, 9), x, y];

function body(layout: Layout, hip: number[], chest: number[], head: number[], legs: number[][], tail: number[], frame?: number[]): Bones {
  const [dx, dy] = [chest[0] - hip[0], chest[1] - hip[1]];
  const r = (hip[2] + chest[2]) / 2;
  const auto = [(hip[0] + chest[0]) / 2, (hip[1] + chest[1]) / 2, Math.hypot(dx, dy) / 2 + r, r, Math.atan2(dy, dx)];
  return {
    hip, chest, head: [head[0], head[1], head[2] ?? 0, head[3] ?? 1],
    legs: legs.map((l) => (l.length > 9 ? l : held(l, l[3], l[4]))),
    tail: tail.length === 8 ? [...tail, 9.5, 0] : tail,
    coats: [{ layout, frame: frame ?? auto, alpha: 1 }],
  };
}

// ---- 四つ足の姿
type Foot = [dx: number, lift: number];
interface Stand {
  y?: number; pitch?: number; stretch?: number; feet?: Foot[]; air?: number; head?: number[]; tail?: number; sway?: number; face?: Face;
  /** 体の向き。0 で真横、π/2 で手前、-π/2 で奥 */
  yaw?: number;
  /** 正面や後ろから見たときの、左右への体重移動 */
  waddle?: number;
}
/** 床の奥行きが、画面の縦にどれだけ縮んで見えるか */
const TILT = 0.4;
function standing(t: number, o: Stand = {}): Still {
  const { y = 0, pitch = 0, stretch: s = 1, air = 0, feet = [[0, 0], [0, 0], [0, 0], [0, 0]], yaw = 0, waddle = 0 } = o;
  const [c, q] = [cos(yaw), sin(yaw)];
  const a = abs(q);
  // 体の前後 f、左右 l(真横のとき手前が正)、高さ up を画面へ写す。いちばん近い足が床の線に乗る
  const at = (f: number, l: number, up: number): [number, number] => [f * c - l * q, -up + (f * q - 27 * a) * TILT];
  const r = (14.8 / Math.sqrt(s)) * (1 + a * 0.13);
  const [low, high] = [29 - y + pitch + air - a * 3.5, 29.5 - y - pitch + air - a * 3.5];
  const hip = [...at(-18 * s, waddle * a, low), r];
  const chest = [...at(14 * s, waddle * a, high), r];
  const side = [-22, -14, 11, 19];
  const legs = side.map((f0, i) => {
    const near = i % 2 === 0;
    const f = (f0 + ((i < 2 ? -18 : 15) - f0) * a) * s;
    const l = (near ? 1 : -1) * (i < 2 === q > 0 ? 10.5 : 8.5);
    const [x, top] = at(f, l * a, (i < 2 ? low : high) - 7);
    const [fx, fy] = at(f + feet[i][0], l * a, 5.6 + feet[i][1] * (1 + a * 0.3) + air);
    // 足の奥行き。近い側の 2 本のうち奥の足は、ほぼ正面を向くまで胴の後ろに置く
    const lead = i < 2 === q < 0;
    const rear = i < 2 ? 0.1 : 0; // 真横では、前足を後ろ足より手前に重ねる
    const deep = near ? (lead ? rear * (1 - a) : rear + (1 - rear * 2) * min(a, 0.5) + 0.48 * ramp(0.5, 0.85, a)) : lead ? 1 - 0.5 * ramp(0.3, 0.79, a) - 0.2 * ramp(0.79, 1, a) : 1;
    const front = deep <= 0.5;
    return [x, top, 6.6, fx, fy, 5.6, front ? 0.62 - a * 0.14 : 0, 0, deep, ...at(f, l * a, 5.6 + air)];
  });
  // しっぽは付け根から先へ遅れて揺れる
  const w = o.sway ?? 1;
  const up = (o.tail ?? 0) + a * 15;
  const wave = (d: number) => sin(t * WAG * 2 - d) * 4 * w;
  const [bx, by] = at(-18 * s - 11, waddle * a, low + 5);
  const h = o.head ?? [0, 0, 0];
  const [hx, hy] = at(14 * s + 13 + h[0], waddle * a * 0.6, high + 19 - h[1] + (q > 0 ? 6 : -3) * a);
  const layout: Layout = q > 0 ? 'front' : 'back';
  const turn = ramp(0.68, 0.78, a);
  const still = body('side', hip, chest, [hx, hy, h[2] * c], legs,
    [bx, by, bx - 15 * c - 3 * a, by + 2 - up * 0.2, bx - 9 * c - 7 * a + wave(0.7), by - 20 - up, bx + 12 * a - 17 * c + wave(1.5), by - 27 - up, 9.5, q < -0.45 ? 2 : 0]);
  const [mx, my] = [(hip[0] + chest[0]) / 2, (hip[1] + chest[1]) / 2 + 5];
  // 斜め奥を向くときは、背骨の縞が頭の縞へつながるよう、背中の模様を頭のほうへ傾ける
  const across: Coat = { layout, frame: [mx, my, 19.5, 23, q < 0 ? Math.atan2(hx - mx, my - hy) : 0], alpha: turn };
  if (turn) still.coats = turn < 1 ? [...still.coats, across] : [across];
  // 奥へ向くと顔は頭の向こうへ回り込んで見えなくなる
  return { bones: still, face: { look: [3 * c + (q < 0 ? 8 * a : 0), q > 0 ? q : 0], down: q < -0.75, behind: q < -0.75, ...o.face } };
}

/** 接地している間は床と同じ速さで後ろへ流れる足。滑って見えない */
function step(phase: number, stride: number, stance: number, height: number): Foot {
  const p = frac(phase);
  if (p < stance) return [stride * (0.5 - p / stance), 0];
  const k = (p - stance) / (1 - stance);
  return [stride * (ease(k) - 0.5), sin(k * PI) * height];
}
const WALK = { stride: 17, stance: 0.62, rate: 1.7 };
const RUN = { stride: 28, stance: 0.36, rate: 2 };
/** 仕草の時間 1 秒あたりに進む距離。これに合わせて動かすと足が滑らない */
export const WALK_SPEED = (WALK.stride / WALK.stance) * WALK.rate;
export const RUN_SPEED = (RUN.stride / RUN.stance) * RUN.rate;

function walking(t: number, yaw = 0): Still {
  const p = t * WALK.rate;
  const bob = sin(p * 2 * TAU);
  return standing(t, {
    feet: [0, 0.5, 0.45, 0.95].map((d) => step(p + d, WALK.stride, WALK.stance, 5.5)),
    yaw, waddle: sin(p * TAU) * 1.6, y: bob * 0.6, pitch: sin(p * 2 * TAU + 1) * 0.3, sway: 1.1,
    head: [sin(p * 2 * TAU - 0.8) * 0.8, sin(p * 2 * TAU - 1.2) * 0.9, sin(p * TAU) * 0.025],
  });
}
function running(t: number, yaw = 0): Still {
  const p = t * RUN.rate;
  const k = sin(p * TAU); // 1 で体が伸び、-1 で縮む
  return standing(t, {
    feet: [0, 0.1, 0.5, 0.6].map((d) => step(p + d, RUN.stride, RUN.stance, 9)),
    yaw, y: -3 - abs(sin(p * TAU + 0.6)) * 4, pitch: cos(p * TAU) * 3, stretch: 1.04 + k * 0.05, tail: -14, sway: 1.3,
    head: [k * 1.5, -cos(p * TAU - 0.5) * 2, cos(p * TAU - 0.5) * 0.05], face: { eyes: 'wide', mouth: 'open' },
  });
}
export const JUMP_TIME = 1.9;
function jumping(t: number): Still {
  const k = frac(t / JUMP_TIME);
  const crouch = ramp(0, 0.16, k) * (1 - ramp(0.27, 0.4, k));
  const land = ramp(0.7, 0.75, k) * (1 - ramp(0.78, 0.97, k));
  const u = max(0, min(1, (k - 0.36) / 0.36));
  const air = 4 * u * (1 - u) * 36;
  const fly = sin(u * PI);
  const wiggle = crouch * sin(t * 24) * 1.1;
  const lean = (u - 0.5) * 2 * min(1, fly * 2); // 上がるときは頭が上、下りるときは頭が下
  const back = -11 * fly * (1 - u) * 1.6;
  const front = 12 * fly;
  return standing(t, {
    y: crouch * 7 + land * 6, air, pitch: lean * 8 * fly + crouch * 1.5 + wiggle * 0.4,
    stretch: 1 + fly * 0.1 - (crouch + land) * 0.05,
    feet: [[back + wiggle, -2 * fly], [back + 4 * fly - wiggle, -1 * fly], [front, 5 * fly], [front + 2, 7 * fly]],
    tail: -lean * 10 - crouch * 16, sway: 1 - fly * 0.7, head: [wiggle * 0.5, crouch * 2, lean * 0.12],
    face: land > 0.3 ? { eyes: 'happy' } : { eyes: 'wide', look: [3, crouch ? -1.5 : 0] },
  });
}

/** 家具へ飛び乗る、飛び降りる。u は 0 で踏み切り、1 で着地 */
export const LEAP_TIME = 0.85;
export const leapAt = (t: number): number => max(0, min(1, (t / LEAP_TIME - 0.28) / 0.5));
function leaping(t: number): Still {
  const k = frac(t / LEAP_TIME);
  const u = leapAt(k * LEAP_TIME);
  const crouch = ramp(0, 0.18, k) * (1 - ramp(0.22, 0.42, k));
  const land = ramp(0.74, 0.84, k) * (1 - ramp(0.86, 1, k));
  const fly = sin(u * PI);
  const lean = (u - 0.5) * 2 * min(1, fly * 2);
  return standing(t, {
    y: crouch * 7 + land * 5, air: 4 * u * (1 - u) * 24, pitch: lean * 6 * fly + crouch * 1.5, stretch: 1 + fly * 0.08,
    feet: [[-9 * fly, -2 * fly], [-6 * fly, -fly], [11 * fly, 5 * fly], [13 * fly, 7 * fly]],
    tail: -lean * 6 - crouch * 8, sway: 0.5, head: [0, crouch * 2, lean * 0.1], face: { eyes: 'wide' },
  });
}

/** ぶつかって驚く */
export const BUMP_TIME = 1.2;
function bumping(t: number, yaw = 0): Still {
  const k = frac(t / BUMP_TIME);
  const hit = ramp(0, 0.12, k) * (1 - ramp(0.3, 0.62, k));
  return standing(t, {
    yaw, y: hit * 4, pitch: hit * 4, stretch: 1 - hit * 0.07, feet: [[0, 0], [0, 0], [-2 * hit, hit * 5], [1 * hit, hit * 2]],
    tail: hit * 12, sway: 1 - hit * 0.6, head: [-4 * hit, -1.5 * hit, -0.14 * hit],
    face: k < 0.34 ? { eyes: 'closed' } : { eyes: 'wide' },
  });
}

// ---- 座った姿。前足は [x, y, 重なり, 基準の x, y] を渡すと持ち上がる
function sitting(t: number, o: { head?: number[]; left?: number[]; right?: number[]; face?: Face; tail?: number } = {}): Still {
  const b = sin(t * 2) * 0.45;
  const [hx, hy, rot] = o.head ?? [0, 0, 0];
  const w = sin(t * WAG) * 5 * (o.tail ?? 1);
  const w2 = sin(t * WAG - 0.9) * 6 * (o.tail ?? 1);
  const paw = (s: number, up?: number[]) => (up
    ? held([10 * s, -25, 6.5, up[0], up[1], 5.8, 0.72, up[2] ?? 1], up[3] ?? up[0], up[4] ?? up[1])
    : [5.6 * s, -20, 5, 5.6 * s, -5.3, 5.3, 0.42]);
  return {
    bones: body('front', [0, -16, 20.5 + b * 0.3], [hx * 0.4, -33 - b, 14], [hx, -55 - b * 1.6 + hy, rot],
      [[-13, -9, 8, -16, -5, 5.2], [13, -9, 8, 16, -5, 5.2], paw(-1, o.left), paw(1, o.right)],
      [-14, -8, -30, -3, -37, -5 - abs(w) * 0.5, -41, -14 - w2], [0, -23, 21, 23, 0]),
    face: o.face ?? {},
  };
}

/** 丸まった体の中へしまった足 */
const tucked = (x0: number, x1: number, y = -12) => [[x0, y, 6, x0, y, 6], [x0, y, 6, x0, y, 6], [x1, y, 6, x1, y, 6], [x1, y, 6, x1, y, 6]];

// ---- 小物
function shape(g: Ctx, color: string, d: string): void { g.fillStyle = color; g.fill(new Path2D(d)); }
function zzz(x: number, y: number) {
  return (g: Ctx, t: number, flip: boolean) => {
    g.save();
    g.translate(x, y);
    if (flip) g.scale(-1, 1);
    g.fillStyle = '#5b7f9c';
    g.textAlign = 'center';
    const alpha = g.globalAlpha;
    for (let i = 0; i < 3; i++) {
      const k = frac(t * 0.35 + i / 3);
      g.globalAlpha = sin(k * PI) * alpha;
      g.font = `700 ${7 + k * 7}px sans-serif`;
      g.fillText('z', (flip ? -1 : 1) * k * 16, -k * 24);
    }
    g.restore();
  };
}
const WOOD = '#7a5a3c';
/** 猫じゃらしの先 */
const toy = (t: number): [number, number] => [38 + sin(t * 3.4) * 9, -76 + abs(sin(t * 3.4)) * 8];
const ballAt = (t: number) => { const k = frac(t / 1.7); return 55 + sin(k * PI) * 14; };

type Prop = (g: Ctx, t: number, flip: boolean) => void;
export interface Pose {
  name: string;
  kind: PoseKind;
  /** yaw は体の向き。歩く・走るだけが使う */
  at(t: number, yaw?: number): Still;
  /** 2 匹で行う仕草の、相手側 */
  other?(t: number): Still;
  duo?: boolean;
  back?: Prop;
  front?: Prop;
}

/** 猫トイレの砂。前足がかいた砂が、後ろへ飛ぶ */
const SAND = ['#f3ead6', '#d9c8a4', '#e8dcc0'];
const grains = (rate: number): Prop => (g, t) => {
  for (let i = 0; i < 7; i++) {
    const n = t * rate + i / 7;
    const k = frac(n);
    const r = frac(sin(Math.floor(n) * 12.9 + i * 78.2) * 43758.5);
    g.save();
    g.globalAlpha *= 1 - k * k;
    g.fillStyle = SAND[i % 3];
    g.beginPath(); g.arc(24 - k * (22 + r * 20), -4 - sin(k * PI) * (7 + r * 11), 1.5 + r, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(140,116,76,.6)'; g.lineWidth = 0.6; g.stroke();
    g.restore();
  }
};
/** 前足を伸ばして、手前へかく。k は 0〜1 */
const scoop = (k: number, long: number): Foot => { const p = frac(k); return p < 0.55 ? [long * (0.6 - ease(p / 0.55)), 0] : [long * (ease((p - 0.55) / 0.45) - 0.4), sin(((p - 0.55) / 0.45) * PI) * 7]; };

const poses = {
  walk: { name: L('歩く', 'Walking'), kind: '動き', at: walking },
  run: { name: L('走る', 'Running'), kind: '動き', at: running },
  walkFront: { name: L('手前へ歩く', 'Walking toward you'), kind: '動き', at: (t) => walking(t, PI / 2) },
  walkBack: { name: L('奥へ歩く', 'Walking away'), kind: '動き', at: (t) => walking(t, -PI / 2) },
  leap: { name: L('飛び乗る', 'Leaping up'), kind: '動き', at: leaping },
  bump: {
    name: L('ぶつかる', 'Bumping'), kind: '動き', at: bumping,
    front(g, t) {
      const k = frac(t / BUMP_TIME) / 0.55;
      if (k >= 1) return;
      g.globalAlpha *= sin(min(1, k * 1.15) * PI) ** 0.5 || 0;
      for (const a of [-0.75, 0, 0.75]) {
        const [x, y, r] = [14 + sin(a) * (16 + k * 20), -66 - cos(a) * (12 + k * 14), 5.5 - abs(a) * 1.5];
        let d = '';
        for (let i = 0; i < 10; i++) { const [q, s] = [(i / 10) * TAU - PI / 2 + k, i % 2 ? r * 0.45 : r]; d += `${i ? 'L' : 'M'}${x + cos(q) * s} ${y + sin(q) * s}`; }
        line(g, new Path2D(`${d}Z`), 1.6, '#a8762c');
        shape(g, '#f7cf57', `${d}Z`);
      }
    },
  },
  dig: {
    name: L('砂を掘る', 'Digging in litter'), kind: '動き',
    at(t) {
      const k = sin(t * 2.6 * TAU);
      return standing(t, {
        y: 3 + abs(k) * 0.5, pitch: 3.5, feet: [[0, 0], [1, 0], scoop(t * 2.6, 13), scoop(t * 2.6 + 0.5, 13)], tail: 6, sway: 0.8,
        head: [3, 8 + k * 0.7, 0.2], face: { look: [2.5, 2] },
      });
    },
    front: grains(2.6),
  },
  squat: {
    name: L('しゃがむ', 'Using the litter box'), kind: '動き',
    at(t) {
      const b = sin(t * 2.2) * 0.5;
      return {
        bones: body('side', [-12, -17 + b * 0.3, 16.5], [4, -29 - b * 0.4, 14.5], [15, -53 - b, -0.03],
          [[-13, -10, 8.5, -9, -5.5, 5.6, 0.5], [-7, -10, 8, -2, -5.5, 5.6, 0, 0, 1], [8, -21, 6.4, 12, -5.6, 5.6, 0.6], [13, -21, 6.4, 20, -5.6, 5.6, 0, 0, 1]],
          [-25, -22, -37, -22, -44, -30, -47 + sin(t * 3) * 1.2, -43]),
        face: { eyes: 'half', look: [2, 0] },
      };
    },
  },
  cover: {
    name: L('砂をかける', 'Covering litter'), kind: '動き',
    at(t) {
      const sniff = sin(t * 1.9);
      return standing(t, {
        y: 2, pitch: 2.5, feet: [[0, 0], [0, 0], scoop(t * 1.4, 21), [2, 0]], tail: 9, sway: 1.1,
        head: [4 + sniff, 6 + sniff * 1.5, 0.16 + sniff * 0.04], face: { look: [3, 2] },
      });
    },
    front: grains(1.4),
  },
  eat: {
    name: L('食べる', 'Eating'), kind: 'くつろぎ',
    at(t) {
      const up = ramp(0.68, 0.76, frac(t / 3.2)) * (1 - ramp(0.9, 0.99, frac(t / 3.2))); // ときどき顔を上げて、かむ
      const bite = sin(t * 9);
      return standing(t, {
        y: 6, pitch: 5, feet: [[2, 0], [3, 0], [-3, 0], [-4, 0]], tail: -8, sway: 0.7,
        head: [5 - up * 2, 15 - up * 6 + bite * (1 - up) * 1.1, 0.2 - up * 0.12 + bite * 0.015],
        face: up > 0.5 ? { eyes: 'happy', look: [2, 0], mouth: sin(t * 14) > 0 ? 'open' : 'w' } : { eyes: 'half', look: [2, 2] },
      });
    },
  },
  drink: {
    name: L('水を飲む', 'Drinking'), kind: 'くつろぎ',
    at(t) {
      const lap = sin(t * 15);
      return standing(t, {
        y: 6, pitch: 5, feet: [[2, 0], [3, 0], [-3, 0], [-4, 0]], tail: -4, sway: 0.9,
        head: [5, 14 + lap * 0.6, 0.2], face: { eyes: sin(t * 0.9) > 0.3 ? 'closed' : 'half', look: [2, 2], mouth: 'tongue' },
      });
    },
  },
  lick: {
    name: L('口をなめる', 'Licking lips'), kind: 'くつろぎ',
    at(t) {
      const k = sin(t * 4);
      return standing(t, { y: 1, head: [k * 0.8, 1 + k * 0.5, k * 0.04], face: { eyes: 'happy', mouth: frac(t * 1.3) < 0.6 ? 'tongue' : 'w' } });
    },
  },
  jump: { name: L('ジャンプ', 'Jumping'), kind: '動き', at: jumping },
  sit: { name: L('座る', 'Sitting'), kind: 'くつろぎ', at: (t) => sitting(t, { head: [sin(t * 0.7) * 1.2, 0, sin(t * 0.7) * 0.06], face: { look: [sin(t * 0.7) * 2, 0] } }) },
  loaf: {
    name: L('香箱座り', 'Loaf'), kind: 'くつろぎ',
    at(t) {
      const b = sin(t * 1.8) * 0.5;
      return {
        bones: body('side', [-15, -17 - b * 0.4, 19 + b], [9, -16 - b * 0.4, 18.5 + b], [18, -38 - b * 1.4, sin(t * 0.5) * 0.02], tucked(-14, 8),
          [-30, -9, -42, -4, -50, -5, -54, -10 + sin(t * 1.3) * 2]),
        face: { look: [2, 0], eyes: sin(t * 0.4) > 0 ? 'half' : 'closed' },
      };
    },
  },
  groom: {
    name: L('毛づくろい', 'Grooming'), kind: 'くつろぎ',
    at(t) {
      const k = sin(t * 5.5);
      return sitting(t, { head: [3, 3 + k * 1.6, 0.13 + k * 0.05], right: [8 + k * 0.6, -34.5 - k * 2, 1, 8, -34.5], face: { eyes: 'closed', mouth: 'tongue' }, tail: 0.6 });
    },
  },
  stretch: {
    name: L('伸び', 'Stretching'), kind: 'くつろぎ',
    at(t) {
      const k = 0.5 - 0.5 * cos(t * 1.5);
      return {
        bones: body('side', [-19 - k * 2, -30 - k * 2, 15], [11 + k * 2, -19 + k * 3.5, 13.5], [25 + k * 2, -34 + k * 2, 0.05 + k * 0.06],
          [[-23, -24, 7, -25, -5.6, 5.6, 0.55], [-14, -24, 7, -14, -5.6, 5.6, 0, 0, 1], held([14, -9, 6, 43 + k * 7, -5.4, 5.4, 0.45, 1], 43, -5.4), held([18, -11, 6, 51 + k * 7, -5.4, 5.4, 0, 0, 1], 51, -5.4)],
          [-29, -38, -42, -42, -36, -58, -45 + sin(t * 3) * 3, -66 - k * 3]),
        face: { look: [3, 1], eyes: 'happy', mouth: k > 0.7 ? 'open' : 'w' },
      };
    },
  },
  scratch: {
    name: L('爪とぎ', 'Scratching'), kind: '遊び',
    back(g) {
      shape(g, '#b98d5e', 'M18 0h34v-6H18Z');
      shape(g, '#dfc08f', 'M28 -5h14v-84H28Z');
      for (let i = 0; i < 13; i++) line(g, new Path2D(`M28 ${-11 - i * 6} l14 -3`), 1.1, '#b98d5e');
      line(g, new Path2D('M28 -5v-84h14v84M18 0v-6h34v6Z'), 1.7, WOOD);
    },
    at(t) {
      const k = sin(t * 11);
      return {
        bones: body('side', [-11, -18, 16.5], [-3, -38 + abs(k) * 0.5, 14.5], [-10, -64 + abs(k), -0.12 + k * 0.012],
          [[-14, -10, 8, -18, -5.6, 5.6], [-4, -10, 8, 2, -5.6, 5.6], held([2, -31, 6.4, 29, -40 - k * 4.5, 5.6, 0.72, 1], 29, -40), held([4, -37, 6.4, 30, -53 + k * 4.5, 5.6, 0, 0, 1], 30, -53)],
          [-22, -9, -38, -6, -40, -18, -46 + sin(t * 3) * 5, -26]),
        face: { look: [3, -1], eyes: 'happy' },
      };
    },
  },
  wand: {
    name: L('猫じゃらし', 'Wand toy'), kind: '遊び',
    at(t) {
      const a = sin(t * 3.4);
      const [x, y] = toy(t - 0.12); // 少し遅れて追いかける
      const hit = max(0, sin(t * 6.8));
      return sitting(t, {
        head: [-3 + a * 1.5, 0, a * 0.07], left: [-19 - hit * 2, -34 - hit * 5, 1, -19, -34], right: [21 + (x - 21) * hit * 0.55, -34 + (y + 40) * hit * 0.6, 1, 21, -34],
        face: { eyes: 'wide', look: [2.5 + a, -2], mouth: hit > 0.7 ? 'open' : 'w', soles: true }, tail: 1.6,
      });
    },
    front(g, t) {
      const a = sin(t * 3.4);
      const [x, y] = toy(t);
      line(g, new Path2D(`M62 -100 Q${50 + a * 6} -98 ${x} ${y}`), 1.5, WOOD);
      for (let i = -2; i <= 2; i++) {
        g.save(); g.translate(x, y); g.rotate(i * 0.38 + cos(t * 3.4) * 0.5);
        g.fillStyle = i % 2 ? '#e2604b' : '#f4c542';
        g.beginPath(); g.ellipse(0, 7, 2.7, 8, 0, 0, TAU); g.fill();
        g.restore();
      }
    },
  },
  ball: {
    name: L('ボール遊び', 'Playing with a ball'), kind: '遊び',
    at(t) {
      const k = frac(t / 1.7);
      const hit = k < 0.2 ? sin((k / 0.2) * PI) - 0.35 * (1 - ramp(0, 0.12, k)) : k > 0.86 ? -ramp(0.86, 1, k) * 0.35 : 0;
      return standing(t, {
        y: 5 - hit, pitch: 2 + sin(t * 3) * 0.5, feet: [[1, 0], [0, 0], [3 + hit * 13, max(0, hit) * 5 + max(0, -hit) * 12], [0, 0]], tail: 4, sway: 1.5,
        head: [hit * 2, 3, 0.03 + hit * 0.04], face: { eyes: 'wide', look: [3.5, 1.5] },
      });
    },
    front(g, t) {
      const x = ballAt(t);
      g.save(); g.translate(x, -8); g.rotate((x - 55) / 8);
      g.fillStyle = '#e2604b'; g.beginPath(); g.arc(0, 0, 8, 0, TAU); g.fill();
      line(g, new Path2D('M-7 -3 Q0 -7 7 -3 M-7.6 1 Q0 -2 7.6 1 M-6 5 Q0 3 6 5'), 1.2, '#f6b5a6');
      const c = new Path2D(); c.arc(0, 0, 8, 0, TAU); line(g, c, 1.7, '#8e3629');
      g.restore();
    },
  },
  wrestle: {
    name: L('じゃれ合い', 'Play fighting'), kind: '遊び', duo: true,
    at(t) {
      const k = sin(t * 6);
      const q = sin(t * 6 + 1.6);
      const s: Still = {
        bones: body('belly', [-19, -15, 15.5], [8, -15 + k * 0.5, 15], [27, -27 + k * 0.8, 0.35 + k * 0.04],
          [held([-20, -20, 7.5, -15 + k * 4, -38, 5.6], -15, -38), held([-10, -20, 7.5, -3 + q * 4, -40, 5.6], -3, -40),
            held([6, -22, 6.5, 12 + q * 4, -41, 5.6], 12, -41), held([12, -22, 6.5, 20 - k * 3, -40, 5.6], 20, -40)],
          [-31, -9, -42, -4, -48, -8, -54, -16 + k * 4]),
        face: { eyes: 'happy', mouth: 'open', soles: true },
      };
      return { ...s, bones: place(s.bones, -34) };
    },
    other(t) {
      const k = sin(t * 6 + 0.8);
      const s = standing(t, {
        y: -1 + k, pitch: -3 + k * 1.2, tail: 8, sway: 1.8, feet: [[0, 0], [1, 0], [9 + k * 4, 13 + k * 4], [4, 0]],
        head: [2, 4 + k * 1.5, 0.08], face: { eyes: 'wide', look: [3, 2] },
      });
      return { ...s, bones: place(s.bones, 48, true) };
    },
  },
  cuddle: {
    name: L('寄り添い', 'Snuggling'), kind: 'くつろぎ', duo: true,
    at: (t) => nestle(t, -1),
    other: (t) => nestle(t, 1),
    front(g, t) {
      const k = frac(t * 0.4);
      g.globalAlpha *= sin(k * PI);
      shape(g, '#e2604b', `M0 ${-86 - k * 12} c-9 -8 -14 -1 -11 4 c2 4 7 7 11 10 c4 -3 9 -6 11 -10 c3 -5 -2 -12 -11 -4Z`);
    },
  },
  ammonite: {
    name: L('アンモナイト', 'Curled up'), kind: '寝姿',
    at(t) {
      const b = sin(t * 1.5) * 0.7;
      return {
        bones: body('curl', [-13, -20 - b * 0.5, 21 + b], [9, -20 - b * 0.5, 21 + b], [15, -21 - b * 0.3, 0.3, 0.88], tucked(-10, 6),
          [-32, -15, -34, 0, -10, -5, 13, -5, 9.5, 1], [-2, -20, 33, 21, 0]),
        face: { eyes: 'closed' },
      };
    },
    front: zzz(34, -50),
  },
  gomen: {
    name: L('ごめん寝', 'Face down'), kind: '寝姿',
    at(t) {
      const b = sin(t * 1.5) * 0.7;
      return {
        bones: body('side', [-15, -19 - b * 0.5, 19 + b], [8, -16 - b * 0.3, 16], [26, -21, 0.12],
          [[-17, -9, 7, -8, -5.4, 5.4, 0.5], [-14, -9, 7, -14, -8, 5.4], [18, -8, 6, 52, -5.2, 5.2], [16, -8, 6, 34, -5.2, 5.2]],
          [-31, -8, -43, -4, -50, -4, -56, -7]),
        face: { down: true },
      };
    },
    front: zzz(40, -50),
  },
  hesoten: {
    name: L('へそ天', 'Belly up'), kind: '寝姿',
    at(t) {
      const b = sin(t * 1.5);
      const paw = max(0, sin(t * 0.8)) * sin(t * 9) * 1.5;
      return {
        bones: body('belly', [-20, -15 - b * 0.3, 15.5 + b * 0.5], [9, -15 - b * 0.3, 15 + b * 0.6], [33, -28, 1.28],
          [[-22, -19, 7.5, -30, -34, 5.6], [-13, -19, 7.5, -12, -37, 5.6], held([2, -22, 6.5, -1 + paw, -37, 5.4], -1, -37), held([10, -22, 6.5, 13 + paw, -39, 5.4], 13, -39)],
          [-32, -9, -44, -4, -52, -5, -60, -7 + sin(t * 1.2) * 2]),
        face: { eyes: 'closed', mouth: 'open', soles: true },
      };
    },
    front: zzz(48, -64),
  },
  side: {
    name: L('横向き寝', 'On its side'), kind: '寝姿',
    at(t) {
      const b = sin(t * 1.5) * 0.6;
      const flick = max(0, sin(t * 0.9)) ** 4 * 6;
      return {
        bones: body('side', [-18, -14 - b * 0.4, 14.5 + b], [9, -14 - b * 0.4, 14.5 + b], [27, -27 - b * 0.3, 0.32],
          [[-19, -8, 7, -1, -5.4, 5.4, 0.6], [-16, -8, 7, -10, -6, 5.4], [6, -9, 6.5, 25, -5.2, 5.2, 0.6, 1], [8, -9, 6.5, 40, -5.2, 5.2]],
          [-31, -8, -44, -4, -52, -4, -59, -7 - flick]),
        face: { eyes: 'closed' },
      };
    },
    front: zzz(44, -54),
  },
  box: {
    name: L('箱の中', 'In a box'), kind: '寝姿',
    back: (g) => shape(g, '#a97a4b', 'M-34 -32h68v14h-68Z'),
    at(t) {
      const k = sin(t * 0.6);
      return {
        bones: body('front', [0, -14, 14], [0, -20, 14], [0, -49 + k * 1.5, sin(t * 0.4) * 0.03],
          [[-5, -10, 6, -5, -8, 5], [5, -10, 6, 5, -8, 5], [-15, -28, 5.4, -15, -23, 5.8, 1, 2], [15, -28, 5.4, 15, -23, 5.8, 1, 2]],
          [0, -10, 4, -10, 8, -10, 10, -10], [0, -23, 21, 23, 0]),
        face: { eyes: k > 0.1 ? 'half' : 'closed' },
      };
    },
    front(g, t, flip) {
      shape(g, '#d3a26c', 'M-36 -26h72v26h-72Z');
      shape(g, '#e2b984', 'M-36 -26h-12l5 11h7Z M36 -26h12l-5 11h-7Z');
      shape(g, '#ecd2a4', 'M-6 -26h12v11h-12Z');
      line(g, new Path2D('M-36 -26h72v26h-72Z M-36 -26h-12l5 11h7 M36 -26h12l-5 11h-7'), 2, WOOD);
      if (sin(t * 0.6) <= 0.1) zzz(30, -68)(g, t, flip);
    },
  },
} satisfies Record<string, Pose>;

function nestle(t: number, s: number): Still {
  const b = sin(t * 1.7);
  const one = sitting(t * 0.85, { head: [9, 4 - b * 0.3, 0.13 + b * 0.015], face: { eyes: 'happy' }, tail: 0.7 });
  return { ...one, bones: place(one.bones, 24 * s, s > 0) };
}

export type PoseId = keyof typeof poses;
export const POSES: Record<PoseId, Pose> = poses;
export const POSE_IDS = Object.keys(poses) as PoseId[];

function aged(s: Still, age: AgeClass): Still {
  const head = s.bones.head.slice();
  const { chest } = s.bones;
  // 頭の大きさを変えた分だけ胴へ寄せ(大きければ離し)、首の長さを保つ
  const near = (HEAD_H * (1 - AGES[age].head) * 0.85) / Math.hypot(chest[0] - head[0], chest[1] - head[1]);
  head[0] += (chest[0] - head[0]) * near;
  head[1] += (chest[1] - head[1]) * near;
  head[3] *= AGES[age].head;
  return { ...s, bones: { ...s.bones, head } };
}
const turned = (s: Still, left: boolean): Still => (left
  ? { bones: place(s.bones, 0, true), face: { ...s.face, look: s.face.look && [-s.face.look[0], s.face.look[1]] } } : s);

/** 前の姿から次の姿へ、形ごとなめらかに移る。1 匹に 1 つ持つ */
export class Motion {
  private key = '';
  private from?: Bones;
  private last?: Bones;
  private before?: Face;
  private shown?: Face;
  private x = 0;
  private k = 1;
  /** x は体の大きさを 1 とした横位置。仕草と同時に立ち位置が変わっても、体は飛ばない */
  step(key: string, to: Bones, x: number, dt: number): Bones {
    if (key !== this.key) {
      const dx = this.x - x;
      this.from = this.last && abs(dx) < 90 ? place(this.last, dx) : undefined;
      this.before = this.shown;
      this.k = 0;
      this.key = key;
    }
    this.k += dt / 0.42;
    this.x = x;
    this.last = this.from && this.k < 1 ? mix(this.from, to, ease(this.k)) : to;
    return this.last;
  }
  /** 表情は、体が半分ほど移ってから切り替える。step のあとに呼ぶ */
  face(to: Face): Face {
    this.shown = (this.from && this.k < 0.5 && this.before) || to;
    return this.shown;
  }
  get settled(): number { return this.from ? min(1, this.k) : 1; }
}
export interface Moving { motion: Motion; partner?: Motion; x: number; dt: number }
export interface DrawOptions { pose: PoseId; t: number; yaw?: number; age?: AgeClass; left?: boolean; partner?: Skin; moving?: Moving }

/** (0,0) を足元の中央として猫を描く。成猫の高さはおよそ 90 */
export function drawCat(g: Ctx, skin: Skin, o: DrawOptions): void {
  const { t, moving: m, left = false, age = 'adult' } = o;
  const pose = POSES[o.pose];
  const s = AGES[age].scale;
  const key = `${o.pose}${left}`;
  const still = (at: Still, motion?: Motion, side = ''): Still => {
    const v = turned(aged(at, age), left);
    if (!m || !motion) return v;
    const bones = motion.step(key + side, v.bones, m.x / s, m.dt);
    return { bones, face: motion.face(v.face) };
  };
  g.save();
  g.scale(s, s);
  const main = still(pose.at(t, o.yaw), m?.motion);
  const prop = (p?: Prop) => {
    if (!p) return;
    g.save();
    g.globalAlpha *= m?.motion.settled ?? 1;
    if (left) g.scale(-1, 1);
    p(g, t, left);
    g.restore();
  };
  prop(pose.back);
  if (pose.other) {
    const mate = still(pose.other(t), m?.partner, 'b');
    drawBody(g, o.partner ?? skin, mate.bones, mate.face, age, t + 0.7);
  }
  drawBody(g, skin, main.bones, main.face, age, t, () => prop(pose.front));
  g.restore();
}
