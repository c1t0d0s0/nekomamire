/** 床の上で猫がふさいでいる範囲。真上から見た座標で、rx, ry は半径 */
export interface Body { x: number; y: number; rx: number; ry: number }
export interface Bounds { x0: number; y0: number; x1: number; y1: number }

/** 2 匹の近さ。1 で体が触れ合う */
export const nearness = (a: Body, b: Body, x = a.x, y = a.y): number => Math.hypot((x - b.x) / (a.rx + b.rx), (y - b.y) / (a.ry + b.ry));

/** その一歩で重なってしまう相手。もともと重なっていても、離れる向きなら動ける */
export function blocker<T extends Body>(me: Body, x: number, y: number, others: readonly T[]): T | undefined {
  return others.find((o) => { const n = nearness(me, o, x, y); return n < 1 && n < nearness(me, o); });
}

const MARGIN = 1.08;
/** angle の向きに、ほかの猫や壁に当たらず進める距離 */
export function clearance(me: Body, angle: number, others: readonly Body[], b: Bounds): number {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  let best = Infinity;
  if (c > 1e-6) best = Math.min(best, (b.x1 - me.x) / c); else if (c < -1e-6) best = Math.min(best, (b.x0 - me.x) / c);
  if (s > 1e-6) best = Math.min(best, (b.y1 - me.y) / s); else if (s < -1e-6) best = Math.min(best, (b.y0 - me.y) / s);
  for (const o of others) {
    const [rx, ry] = [(me.rx + o.rx) * MARGIN, (me.ry + o.ry) * MARGIN];
    const [px, py, vx, vy] = [(me.x - o.x) / rx, (me.y - o.y) / ry, c / rx, s / ry];
    const [A, B, C] = [vx * vx + vy * vy, px * vx + py * vy, px * px + py * py - 1];
    if (B >= 0) continue; // 離れていく
    if (C <= 0) return 0;
    const d = B * B - A * C;
    if (d > 0) best = Math.min(best, (-B - Math.sqrt(d)) / A);
  }
  return Math.max(0, best);
}

export const turnBy = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** 目的地 goal の向きへ、reach 先までの空き具合を見て進む向きを選ぶ */
export function heading(me: Body, goal: number, now: number, reach: number, others: readonly Body[], b: Bounds): { angle: number; clear: number } {
  let best = { angle: goal, clear: 0 };
  let low = Infinity;
  for (let i = 0; i <= 22; i++) {
    const off = ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 12;
    const clear = Math.min(reach, clearance(me, goal + off, others, b));
    // 遠回り、ふさがり、急な向き直しを嫌う。同じならどの猫も同じ側へよけるので、向かい合っても譲り合える
    const cost = (Math.abs(off) / Math.PI) * 1.6 + (1 - clear / reach) * 3 + (Math.abs(turnBy(now, goal + off)) / Math.PI) * 0.7 + (off < 0 ? 0.03 : 0);
    if (cost < low) { low = cost; best = { angle: goal + off, clear }; }
  }
  return best;
}
