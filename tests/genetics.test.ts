import { expect, test } from 'vitest';
import { BLANK, breed, decode, encode, isMale, karyotype, make, type AlleleSpec } from '../src/genetics/genotype';
import { CATEGORIES, categoryOf, coatName, genotypeFor, phenotype, SAMPLES, selectable } from '../src/genetics/phenotype';
import { eyesOf } from '../src/render/skin';
import { Rng } from '../src/rng';
import { randomGenotype } from '../src/genetics/genotype';

const cat = (p: Partial<AlleleSpec>) => encode({
  ...BLANK, ...p,
});
const N = 20000;
const litter = (m: number, f: number, xxy?: number) => {
  const r = new Rng(7);
  return Array.from({ length: N }, () => breed(m, f, r, xxy));
};
const share = (gs: number[], fn: (g: number) => boolean) => gs.filter(fn).length / gs.length;
const near = (v: number, e: number) => expect(Math.abs(v - e), `${v} vs ${e}`).toBeLessThan(0.015);

test('符号化は往復する', () => {
  const s = decode(cat({ O: [1, 0], K: [2, 1], B: [1, 2], I: [1, 0], C: [0, 1], Ia: [0, 1], Eb: [1, 0], Sk: [1, 1] }));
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
  const white = ['黒白', 'グレー白', 'キジ白', 'サバ白', '茶白', '三毛'];
  expect(new Set(CATEGORIES.map((c) => coatName(phenotype(make(SAMPLES[c]))))).size).toBe(CATEGORIES.length);
  for (const c of CATEGORIES) {
    const look = phenotype(make(SAMPLES[c]));
    expect([categoryOf(look), look.white > 0]).toEqual([c, white.includes(c)]);
  }
  for (const c of CATEGORIES) for (const male of [true, false]) {
    if (!selectable(c, male)) { expect(() => genotypeFor(c, male, r)).toThrow(); continue; }
    const g = genotypeFor(c, male, r);
    expect(categoryOf(phenotype(g))).toBe(c);
    if (c !== '白') expect(phenotype(g).white > 0).toBe(white.includes(c)); // 選んだ猫が見本と違って見えない
    expect(isMale(g)).toBe(male);
    expect(coatName(phenotype(g))).not.toContain('undefined');
  }
});
test('目の色と肌の濃さは両親から半分ずつ受け継ぐ', () => {
  const kids = litter(cat({ Ia: [1, 0], Ib: [1, 0], Sk: [1, 0] }), cat({ sex: 'XY', Ia: [1, 0], Ib: [1, 0], Sk: [1, 0] }));
  [1, 4, 6, 4, 1].forEach((n, i) => near(share(kids, (g) => phenotype(g).iris === i), n / 16));
  [0.25, 0.5, 0.25].forEach((p, i) => near(share(kids, (g) => phenotype(g).tone === i), p));
  const pale = litter(cat({ Ia: [0, 0], Ib: [0, 0], Sk: [0, 0] }), cat({ sex: 'XY', Ia: [0, 0], Ib: [0, 0], Sk: [1, 1] }));
  expect(pale.every((g) => phenotype(g).iris === 0 && phenotype(g).tone === 1)).toBe(true);
  near(share(litter(cat({ Eb: [1, 0] }), cat({ sex: 'XY' })), (g) => phenotype(g).blueEyed), 0.5);
});
test('オッドアイは稀で、遺伝する体質の猫に出る', () => {
  const r = new Rng(5);
  const odd = (g: number, seed: number) => { const [a, b] = eyesOf(phenotype(g), seed); return a !== b; };
  const all = Array.from({ length: 100_000 }, (_, i) => odd(randomGenotype(i % 2 ? 'XY' : 'XX', r), r.int(1 << 24))).filter(Boolean).length / 100_000;
  expect(all).toBeGreaterThan(0.008);
  expect(all).toBeLessThan(0.03);
  const rate = (g: number) => Array.from({ length: N }, (_, i) => odd(g, i)).filter(Boolean).length / N;
  expect(rate(cat({}))).toBe(0);
  near(rate(cat({ K: [2, 0] })), 0.15);
  near(rate(cat({ Eb: [1, 0] })), 0.35);
  expect(rate(cat({ C: [1, 1], Eb: [1, 0] }))).toBe(0);
  for (let i = 0; i < 500; i++) { const [a, b] = eyesOf(phenotype(cat({ K: [2, 0] })), i); if (a !== b) expect([a, b]).toContain('blue'); }
});
