import { expect, test } from 'vitest';
import { randomGenotype } from '../src/genetics/genotype';
import { Rng } from '../src/rng';
import { advance, createWorld, END_DAY, NONE } from '../src/sim/world';
import { descendants, layoutTree, litters } from '../src/ui/tree-layout';

test('家系図は重ならず、子孫を全員ちょうど1回ずつ出す', () => {
  let merged = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const r = new Rng(seed);
    const w = createWorld(Array.from({ length: 6 }, (_, i) => randomGenotype(i % 2 ? 'XY' : 'XX', r)), seed);
    advance(w, END_DAY);
    const kids = litters(w);
    for (const id of [0, 1, 6, Math.floor(w.cats.length / 2), w.cats.length - 1]) {
      if (!w.cats[id]) continue;
      const family = descendants(kids, id);
      const self = w.cats[id];
      const row = self.mother === NONE ? [id] : kids.get(self.mother)!;
      const { items, families, width, height } = layoutTree(w, kids, id, new Set([id, ...family]), new Set(['m', 'f', 'mm']));
      expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
      const blood = items.filter((i) => i.key[0] === 'c').map((i) => i.id).sort((a, b) => a - b);
      expect(blood).toEqual([...new Set([...row, ...family])].sort((a, b) => a - b));
      merged += items.filter((i) => i.elsewhere !== undefined).length;
      for (const y of new Set(items.map((i) => i.y))) {
        const list = items.filter((i) => i.y === y);
        list.sort((a, b) => a.x - b.x).forEach((i, n) => { if (n) expect(i.x).toBeGreaterThan(list[n - 1].x + list[n - 1].w); });
      }
      for (const i of items) expect(i.x >= 0 && i.y >= 0 && i.x + i.w <= width && i.y + i.h <= height).toBe(true);
      // 線の先には必ず猫がいる
      const mids = new Set(items.map((i) => `${Math.round(i.x + i.w / 2)},${i.y}`));
      for (const f of families) for (const k of f.kids) expect(mids.has(`${Math.round(k)},${f.busY + 16}`)).toBe(true);
    }
  }
  expect(merged).toBeGreaterThan(0); // いとこ婚で枝が合流する場合も通っている
});
