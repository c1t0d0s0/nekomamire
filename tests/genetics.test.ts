import { expect, test } from 'vitest';
import { breed, decode, encode, isMale, karyotype, type AlleleSpec } from '../src/genetics/genotype';
import { CATEGORIES, categoryOf, coatName, genotypeFor, phenotype, selectable } from '../src/genetics/phenotype';
import { Rng } from '../src/rng';

const cat = (p: Partial<AlleleSpec>) => encode({
  sex: 'XX', O: [0, 0], K: [0, 0], A: [0, 0], B: [0, 0], D: [0, 0], Ti: [0, 0], Mc: [0, 0], C: [0, 0], I: [0, 0], ...p,
});
const N = 20000;
const litter = (m: number, f: number, xxy?: number) => {
  const r = new Rng(7);
  return Array.from({ length: N }, () => breed(m, f, r, xxy));
};
const share = (gs: number[], fn: (g: number) => boolean) => gs.filter(fn).length / gs.length;
const near = (v: number, e: number) => expect(Math.abs(v - e), `${v} vs ${e}`).toBeLessThan(0.015);

test('符号化は往復する', () => {
  const s = decode(cat({ O: [1, 0], K: [2, 1], B: [1, 2], I: [1, 0], C: [0, 1] }));
  expect(decode(encode(s))).toEqual(s);
});
test('性別は1:1', () => near(share(litter(cat({}), cat({ sex: 'XY' })), isMale), 0.5));

test.each([
  // 父, 母 の O → オスの子, メスの子
  [1, [1, 1], ['full'], ['full']], [1, [0, 0], ['none'], ['mosaic']],
  [0, [1, 1], ['full'], ['mosaic']], [0, [0, 0], ['none'], ['none']],
  [1, [0, 1], ['full', 'none'], ['full', 'mosaic']], [0, [0, 1], ['full', 'none'], ['mosaic', 'none']],
] as const)('オレンジの交配表 父%s 母%s', (f, m, sons, daughters) => {
  const kids = litter(cat({ O: [...m] }), cat({ sex: 'XY', O: [f, 0] }), 0);
  const looks = (male: boolean) => [...new Set(kids.filter((k) => isMale(k) === male).map((k) => phenotype(k).orange))].sort();
  expect(looks(true)).toEqual([...sons].sort());
  expect(looks(false)).toEqual([...daughters].sort());
});
test('希釈 Dd×Dd は 3:1、dd×dd はすべて淡色', () => {
  near(share(litter(cat({ D: [0, 1] }), cat({ sex: 'XY', D: [0, 1] })), (g) => phenotype(g).dilute), 0.25);
  expect(share(litter(cat({ D: [1, 1] }), cat({ sex: 'XY', D: [1, 1] })), (g) => phenotype(g).dilute)).toBe(1);
});
test('白斑は不完全優性で 1:2:1、優性白はほかの色を隠す', () => {
  const k = litter(cat({ K: [0, 1] }), cat({ sex: 'XY', K: [0, 1] }));
  [0.25, 0.5, 0.25].forEach((p, i) => near(share(k, (g) => phenotype(g).white === i), p));
  near(share(litter(cat({ K: [2, 0] }), cat({ sex: 'XY' })), (g) => categoryOf(phenotype(g)) === '白'), 0.5);
});
test('優劣: B > b > bl、ティックド > マッカレル > クラシック', () => {
  expect(phenotype(cat({ B: [1, 2] })).pigment).toBe('chocolate');
  expect(phenotype(cat({ B: [2, 2], D: [1, 1] })).pigment).toBe('fawn');
  expect(phenotype(cat({ Ti: [0, 1], Mc: [1, 1] })).tabby).toBe('ticked');
  expect(phenotype(cat({ Mc: [0, 1] })).tabby).toBe('mackerel');
  expect(phenotype(cat({ Mc: [1, 1] })).tabby).toBe('classic');
});
test('オスの三毛・サビは XXY だけ', () => {
  const kids = litter(cat({ O: [0, 1] }), cat({ sex: 'XY', O: [1, 0] }), 0.1);
  const males = kids.filter((g) => isMale(g) && phenotype(g).orange === 'mosaic');
  expect(males.length).toBeGreaterThan(0);
  expect(males.every((g) => karyotype(g) === 'XXY')).toBe(true);
  near(share(kids, (g) => karyotype(g) === 'XXY'), 0.05);
});
test('選んだ毛色の猫を用意できる', () => {
  const r = new Rng(3);
  for (const c of CATEGORIES) for (const male of [true, false]) {
    if (!selectable(c, male)) { expect(() => genotypeFor(c, male, r)).toThrow(); continue; }
    const g = genotypeFor(c, male, r);
    expect(categoryOf(phenotype(g))).toBe(c);
    expect(isMale(g)).toBe(male);
    expect(coatName(phenotype(g))).not.toContain('undefined');
  }
});
