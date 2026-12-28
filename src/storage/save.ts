import { clampSpeed, Clock } from '../sim/clock';
import type { World } from '../sim/world';
import { deserialize, serialize } from './codec';

export const SAVE_KEY = 'nekomamire';
export interface Session { world: World; rooms: number[]; clock: Clock; finished: boolean }

export function pack(s: Session): string {
  return JSON.stringify({
    app: 'nekomamire', version: 1, world: serialize(s.world), rooms: s.rooms.map((r) => r.toString(36)).join(' '),
    speed: s.clock.speed, paused: s.clock.paused, at: s.clock.at, carry: s.clock.carry, finished: s.finished,
  });
}
export function unpack(text: string): Session {
  const d = JSON.parse(text);
  if (d?.app !== 'nekomamire') throw new Error('猫まみれの保存ファイルではありません');
  if (d.version !== 1) throw new Error('対応していない保存データの版です');
  if (![d.speed, d.at, d.carry].every(Number.isFinite)) throw new Error('保存データが壊れています');
  return {
    world: deserialize(d.world),
    rooms: String(d.rooms).split(' ').map((r) => parseInt(r, 36)),
    clock: new Clock(clampSpeed(d.speed), d.paused === true, d.at, Math.min(1, Math.max(0, d.carry))),
    finished: d.finished === true,
  };
}

/** 保存できたら true */
export function store(s: Session): boolean {
  try { localStorage.setItem(SAVE_KEY, pack(s)); return true; } catch { return false; }
}
export function stored(): string | null {
  try { return localStorage.getItem(SAVE_KEY); } catch { return null; }
}
export function erase(): void {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* 保存領域が使えない環境では消すものもない */ }
}
