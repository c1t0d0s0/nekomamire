import { floorOf } from '../sim/mansion';
import type { Door, Size } from './room';

/** ドアや階段を通り抜けるのにかかる秒数 */
export const PASS_TIME = 0.9;

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const smooth = (a: number, b: number, v: number): number => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

export type Way = 'door' | 'up' | 'down';
export const wayOf = (place: number, d: Door): Way => (place >= 0 || d.to >= 0 ? 'door' : floorOf(d.to) > floorOf(place) ? 'up' : 'down');

/** 廊下の trip.from や trip.to へ通じる出入り口。別の階なら階段 */
export function gateTo(doors: readonly Door[], place: number, target: number): Door | undefined {
  const step = floorOf(target) - floorOf(place);
  if (!step) return doors.find((d) => d.to === target);
  return doors.find((d) => d.to < 0 && Math.sign(floorOf(d.to) - floorOf(place)) === Math.sign(step));
}

export interface Threshold { x: number; y: number; k: number; alpha: number; /** これより下は床に隠れて見えない */ below?: number }
/** 出入り口を通る途中の見え方。p は 0 で前に立っていて、1 で見えなくなる */
export function through(way: Way, d: Door, s: Size, p: number): Threshold {
  const x = d.x + d.w / 2;
  const [front, sill] = [s.floor + 16, s.floor - 1];
  if (way === 'door') return { x, y: mix(front, s.floor - 9, p), k: mix(0.8, 0.66, p), alpha: 1 - smooth(0.5, 1, p) };
  // まず敷居まで歩き、そこから登る、または降りる
  const [a, b] = [Math.min(1, p / 0.3), Math.max(0, (p - 0.3) / 0.7)];
  const y = mix(front, sill, a);
  if (way === 'up') return { x, y: y - b * d.h * 0.42, k: mix(0.8, 0.54, p), alpha: 1 - smooth(0.5, 1, p) };
  return { x, y: y + b * 84, k: mix(0.8, 0.7, p), alpha: 1, below: b > 0 ? sill : undefined };
}

/** 折れ線の上を u(0〜1)だけ進んだ位置と、何本目の線にいるか */
export function along(points: readonly (readonly [number, number])[], u: number): { x: number; y: number; leg: number } {
  const len = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  let rest = u * len.reduce((a, b) => a + b, 0);
  let leg = 0;
  while (leg < len.length - 1 && rest > len[leg]) rest -= len[leg++];
  const k = len[leg] ? Math.min(1, rest / len[leg]) : 1;
  return { x: mix(points[leg][0], points[leg + 1][0], k), y: mix(points[leg][1], points[leg + 1][1], k), leg };
}
