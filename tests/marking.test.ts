import { expect, test } from 'vitest';
import type { Look } from '../src/genetics/phenotype';
import { markingOf, type Marking } from '../src/render/skin';

test('白斑の柄は猫ごとに変わらず、白の量に合うものだけが出る', () => {
  const base = { pigment: 'black', dilute: false, orange: 'none', agouti: false, tabby: 'mackerel', silver: false, point: false, dominantWhite: false } as Omit<Look, 'white'>;
  const share = (white: 0 | 1 | 2) => {
    const n = new Map<Marking, number>();
    for (let seed = 0; seed < 20_000; seed++) {
      const m = markingOf({ ...base, white }, seed);
      expect(markingOf({ ...base, white }, seed)).toBe(m);
      n.set(m, (n.get(m) ?? 0) + 1 / 20_000);
    }
    return n;
  };
  expect([...share(0).keys()]).toEqual(['none']);
  expect([...share(1).keys()].sort()).toEqual(['low', 'mitted', 'socks']);
  expect([...share(2).keys()].sort()).toEqual(['high', 'patched', 'van']);
  expect(share(1).get('socks')).toBeCloseTo(0.3, 1);
  expect(share(2).get('patched')).toBeCloseTo(0.45, 1);
  // 全身の白に柄はなく、合わない柄を望んでも無視する
  expect(markingOf({ ...base, white: 1, dominantWhite: true }, 1)).toBe('none');
  expect(markingOf({ ...base, white: 0 }, 1, 'patched')).toBe('none');
});
