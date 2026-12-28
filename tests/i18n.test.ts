import { afterEach, expect, test, vi } from 'vitest';
import { make } from '../src/genetics/genotype';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
const kana = /[ぁ-んァ-ヶ一-龠]/;
/** html の lang を決めてから読み込み直す */
async function load(lang: string) {
  vi.resetModules();
  vi.stubGlobal('document', { documentElement: { lang } });
  const [coat, clock, names, stats, i18n, mansion] = await Promise.all([import('../src/genetics/phenotype'), import('../src/sim/clock'),
    import('../src/sim/names'), import('../src/sim/stats'), import('../src/i18n'), import('../src/sim/mansion')]);
  return { ...coat, ...clock, ...names, ...stats, ...i18n, ...mansion };
}

test('英語では、すべての毛色・分類・名前に日本語が残らない', async () => {
  const m = await load('en');
  const looks = new Set<string>();
  const pairs = [[0, 0], [1, 0], [1, 1]] as [number, number][];
  for (const K of [...pairs, [2, 0] as [number, number]]) for (const O of pairs) for (const A of [pairs[0], pairs[2]]) for (const b of [0, 1, 2]) for (const D of [pairs[0], pairs[2]])
    for (const I of [pairs[0], pairs[2]]) for (const C of [pairs[0], pairs[2]]) for (const [Ti, Mc] of [[pairs[0], pairs[0]], [pairs[2], pairs[0]], [pairs[0], pairs[2]]]) {
      looks.add(m.coatName(m.phenotype(make({ K, O, A, B: [b, b], D, I, C, Ti, Mc }))));
    }
  const names = Array.from({ length: 200 }, (_, i) => m.nameOf(i << 5));
  const terms = [...m.CATEGORIES, ...m.AGE_BANDS, ...m.SEXES, ...Array.from({ length: 6 }, (_, i) => m.themeOf(i))].map(m.term);
  for (const s of [...looks, ...names, ...terms]) { expect(s).toMatch(/^[A-Z0-9]/); expect(s).not.toMatch(kana); expect(s).not.toContain('undefined'); }
  expect(m.coatName(m.phenotype(make({ A: [1, 0], Mc: [1, 1] })))).toBe('Brown tabby (classic)');
  expect(m.coatName(m.phenotype(make({ O: [1, 0], K: [1, 0], D: [1, 1] })))).toBe('Dilute calico with some white');
  expect([m.speedText(m.speedAt(0)), m.speedText(m.speedAt(1)), m.dateText(400), m.ageText(1), m.ageText(800)])
    .toEqual(['1 month = 1 day', '1 year = 1 min', '1 yr 1 mo', '1 day', '2 yr']);
});

test('同じ猫は、日本語でも英語でも同じ順の名前になる', async () => {
  const [en, ja] = [await load('en'), await load('ja')];
  const table = new Map<string, string>();
  for (let i = 0; i < 200; i++) table.set(ja.nameOf(i << 5), en.nameOf(i << 5));
  expect([table.get('ミケ'), table.get('コタロウ'), table.get('サクラ'), table.get('キンツバ')]).toEqual(['Mike', 'Kotaro', 'Sakura', 'Kintsuba']);
  expect(new Set(table.values()).size).toBe(table.size);
});
