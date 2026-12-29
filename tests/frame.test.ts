import { expect, test } from 'vitest';
import { areaAt, photoName, photoSize, ZOOMS, type Shape } from '../src/render/frame';
import { sizeFor } from '../src/render/room';

const screens = [[1280, 560], [390, 600], [390, 300], [2400, 700]].map(([w, h]) => sizeFor(w, h));

test('枠はどこを狙っても部屋の外へ出ず、狙った点を含み、縦横比が決まっている', () => {
  for (const s of screens) for (const shape of ['tall', 'wide'] as Shape[]) for (let z = 0; z < ZOOMS.length; z++) {
    for (const x of [0, 0.05, 0.5, 0.95, 1]) for (const y of [0, 0.3, 0.99]) {
      const a = areaAt(s, shape, z, x * s.w, y * s.h);
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.x + a.w).toBeLessThanOrEqual(s.w + 1e-6);
      expect(a.y + a.h).toBeLessThanOrEqual(s.h + 1e-6);
      expect(x * s.w >= a.x - 1e-6 && x * s.w <= a.x + a.w + 1e-6 && y * s.h >= a.y - 1e-6 && y * s.h <= a.y + a.h + 1e-6).toBe(true);
      expect(photoSize(a)).toEqual(shape === 'tall' ? [1536, 2048] : [2048, 1536]);
    }
  }
});
test('部屋全体は、見えている部屋と同じ縦横比になる', () => {
  for (const s of screens) {
    const a = areaAt(s, 'room', 1, 10, 10);
    expect(a).toEqual({ x: 0, y: 0, w: s.w, h: s.h });
    const [w, h] = photoSize(a);
    expect(Math.max(w, h)).toBe(2048);
    expect(Math.abs(w / h / (s.w / s.h) - 1)).toBeLessThan(0.01);
  }
});
test('写真の名前には、ファイル名に使えない文字を入れない', () => {
  const at = new Date(2026, 11, 9, 8, 7, 6);
  expect(photoName('小太郎', at)).toBe('nekomamire-小太郎-20261209-080706.png');
  expect(photoName('../a b:c?"', at)).toBe('nekomamire-a-bc-20261209-080706.png');
  expect(photoName('///', at)).toBe('nekomamire-20261209-080706.png');
});
