import type { Size } from './room';

/** 縦型、横型、部屋全体 */
export type Shape = 'tall' | 'wide' | 'room';
/** 写る範囲。部屋の座標で、左上と大きさ */
export interface Area { x: number; y: number; w: number; h: number }
/** 寄り具合ごとの、枠の長い辺。猫の高さはおよそ 90 */
export const ZOOMS = [660, 460, 320];
/** 写真の長い辺(ピクセル) */
export const PHOTO = 2048;

/** 中心がなるべく (cx, cy) に来て、部屋の外へは出ない枠 */
export function areaAt(s: Pick<Size, 'w' | 'h'>, shape: Shape, zoom: number, cx: number, cy: number): Area {
  if (shape === 'room') return { x: 0, y: 0, w: s.w, h: s.h };
  const long = ZOOMS[zoom];
  let [w, h] = shape === 'tall' ? [long * 0.75, long] : [long, long * 0.75];
  const fit = Math.min(1, s.w / w, s.h / h);
  [w, h] = [w * fit, h * fit];
  const inside = (c: number, len: number, max: number) => Math.max(0, Math.min(max - len, c - len / 2));
  return { x: inside(cx, w, s.w), y: inside(cy, h, s.h), w, h };
}
export function photoSize(a: Area): [number, number] {
  const k = PHOTO / Math.max(a.w, a.h);
  return [Math.round(a.w * k), Math.round(a.h * k)];
}
/** ファイル名に使えない文字を除いた、写真の名前 */
export function photoName(title: string, at: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const day = `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
  const name = title.replace(/[\\/:*?"<>|\p{C}]/gu, '').trim().replace(/\s+/g, '-').replace(/^\.+|\.+$/g, '');
  return ['nekomamire', name, day].filter(Boolean).join('-') + '.png';
}
