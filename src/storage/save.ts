import { L } from '../i18n';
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
  if (d?.app !== 'nekomamire') throw new Error(L('猫まみれの保存ファイルではありません', "This isn't a Nekomamire save file"));
  if (d.version !== 1) throw new Error(L('対応していない保存データの版です', "This version of the save data isn't supported"));
  if (![d.speed, d.at, d.carry].every(Number.isFinite)) throw new Error(L('保存データが壊れています', 'The save data is damaged'));
  return {
    world: deserialize(d.world),
    rooms: String(d.rooms).split(' ').map((r) => parseInt(r, 36)),
    clock: new Clock(clampSpeed(d.speed), d.paused === true, d.at, Math.min(1, Math.max(0, d.carry))),
    finished: d.finished === true,
  };
}

/** 記録の時刻(ミリ秒)をずらす。端末の時刻とサーバーの時刻を行き来するときに使う */
export function shift(text: string, ms: number): string {
  const d = JSON.parse(text);
  return JSON.stringify({ ...d, at: d.at + ms });
}

/** ブラウザに保存できないときも、この端末の最新の記録を渡せるように控えておく */
let latest: string | null = null;
/** 保存できたら true */
export function store(s: Session): boolean {
  latest = pack(s);
  try { localStorage.setItem(SAVE_KEY, latest); return true; } catch { return false; }
}
export function stored(): string | null {
  try { return localStorage.getItem(SAVE_KEY) ?? latest; } catch { return latest; }
}
export function erase(): void {
  latest = null;
  try { localStorage.removeItem(SAVE_KEY); } catch { /* 保存領域が使えない環境では消すものもない */ }
}
