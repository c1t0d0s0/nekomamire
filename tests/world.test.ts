import { expect, test } from 'vitest';
import { isMale, randomGenotype } from '../src/genetics/genotype';
import { Rng } from '../src/rng';
import { count, cross } from '../src/sim/stats';
import { advance, createWorld, END_DAY, kinship, NONE, RETIRE_DAYS, YEAR, type World } from '../src/sim/world';
import { alleles } from '../src/genetics/genotype';
import { deserialize, serialize } from '../src/storage/codec';

function start(pairs: number, seed: number): World {
  const r = new Rng(seed);
  return createWorld(Array.from({ length: pairs * 2 }, (_, i) => randomGenotype(i % 2 ? 'XY' : 'XX', r)), seed);
}

test('20年間、繁殖の決まりを守る', () => {
  let kittens = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const w = start(5, seed);
    const mothers = new Set<number>();
    const fathers = new Set<number>();
    advance(w, END_DAY + 100, {
      onPair: (a, b) => {
        expect(kinship(w.cats, a.id, b.id)).toBe(4);
        for (const c of [a, b]) {
          expect(w.day - c.birth).toBeGreaterThanOrEqual(YEAR);
          expect(w.day - c.birth).toBeLessThan(RETIRE_DAYS);
        }
      },
      onBirth: (m, k) => {
        const f = w.cats[k[0].father];
        expect(mothers.has(m.id)).toBe(false);
        expect(fathers.has(f.id)).toBe(false);
        mothers.add(m.id); fathers.add(f.id);
        expect(m.neutered && f.neutered).toBe(true);
        expect(kinship(w.cats, m.id, f.id)).toBe(4);
        for (const p of [m, f]) {
          expect(w.day - 63 - p.birth).toBeGreaterThanOrEqual(YEAR);
          expect(w.day - 67 - p.birth).toBeLessThan(RETIRE_DAYS);
        }
        expect(k.length).toBeGreaterThanOrEqual(1);
        expect(k.length).toBeLessThanOrEqual(6);
        kittens += k.length;
      },
    });
    expect(w.day).toBe(END_DAY);
  }
  expect(kittens).toBeGreaterThan(100);
});

test('親等を数えられる', () => {
  const w = start(4, 1);
  const add = (mother: number, father: number) => {
    w.cats.push({ ...w.cats[0], id: w.cats.length, mother, father, mate: NONE });
    return w.cats.length - 1;
  };
  const [a, b, half] = [add(0, 1), add(0, 1), add(0, 3)];
  const [kidA, kidB] = [add(a, 5), add(b, 7)];
  expect(kinship(w.cats, 0, a)).toBe(1);
  expect(kinship(w.cats, a, b)).toBe(2);
  expect(kinship(w.cats, a, half)).toBe(2);
  expect(kinship(w.cats, 0, kidA)).toBe(2);
  expect(kinship(w.cats, b, kidA)).toBe(3);
  expect(kinship(w.cats, kidA, kidB)).toBe(4); // いとこ
  expect(kinship(w.cats, 0, 1)).toBe(4);
});

test('分けて進めても、途中で保存・復元しても結果は同じ', () => {
  const a = start(4, 11);
  let b = start(4, 11);
  advance(a, END_DAY);
  for (let i = 0; b.day < END_DAY; i++) { advance(b, 1 + (i * 37) % 400); b = deserialize(serialize(b)); }
  expect(serialize(b)).toBe(serialize(a));
});

test('壊れた保存データは読み込まない', () => {
  const s = serialize(start(3, 1));
  expect(() => deserialize(s.replace('"version":2', '"version":9'))).toThrow();
  expect(() => deserialize(s.replace(/.{5}"}$/, '"}'))).toThrow();
});

test('統計の合計は総数と一致する', () => {
  const w = start(5, 3);
  advance(w, END_DAY);
  const sum = (m: Map<string, number>) => [...m.values()].reduce((x, y) => x + y, 0);
  for (const axis of ['coat', 'sex', 'age'] as const) expect(sum(count(w, axis))).toBe(w.cats.length);
  const rows = cross(w, 'coat', 'sex');
  for (const [k, n] of count(w, 'coat')) expect(sum(rows.get(k)!)).toBe(n);
  expect(count(w, 'sex').get('オス')).toBe(w.cats.filter((c) => isMale(c.genotype)).length);
});

test('目と肌の遺伝子がない古い記録も読み込め、親子のつじつまが合う', () => {
  const w = start(8, 2);
  advance(w, 365 * 6);
  const now = JSON.parse(serialize(w));
  // 版 1 は遺伝子型が下位 24 ビット(4 文字)だけだった
  const old = JSON.stringify({ ...now, version: 1, cats: now.cats.replace(/(.{26})/g, (c: string) => c.slice(2)) });
  const a = deserialize(old);
  expect(serialize(deserialize(old))).toBe(serialize(a));
  expect(a.cats.length).toBe(w.cats.length);
  expect(a.cats.some((c) => c.mother >= 0)).toBe(true);
  a.cats.forEach((c, i) => {
    expect({ ...c, genotype: c.genotype & 0xffffff }).toEqual({ ...w.cats[i], genotype: w.cats[i].genotype & 0xffffff });
    if (c.mother < 0) return;
    for (const l of ['Ia', 'Ib', 'Eb', 'Sk'] as const) {
      const [m, f] = alleles(c.genotype, l);
      expect(alleles(a.cats[c.mother].genotype, l)).toContain(m);
      expect(alleles(a.cats[c.father].genotype, l)).toContain(f);
    }
  });
});
