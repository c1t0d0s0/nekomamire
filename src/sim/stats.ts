import { isMale } from '../genetics/genotype';
import { categoryOf, phenotype } from '../genetics/phenotype';
import { ageDays, YEAR, type Cat, type World } from './world';

export const AGE_BANDS = ['1歳未満', '1〜4歳', '5〜11歳', '12〜15歳', '16歳以上'] as const;
export const SEXES = ['オス', 'メス'] as const;
export type Axis = 'coat' | 'sex' | 'age';

export function ageBand(days: number): (typeof AGE_BANDS)[number] {
  const y = Math.floor(days / YEAR);
  return AGE_BANDS[y < 1 ? 0 : y < 5 ? 1 : y < 12 ? 2 : y < 16 ? 3 : 4];
}
export function keyOf(w: World, c: Cat, axis: Axis): string {
  if (axis === 'coat') return categoryOf(phenotype(c.genotype));
  return axis === 'sex' ? SEXES[isMale(c.genotype) ? 0 : 1] : ageBand(ageDays(w, c));
}
export function count(w: World, axis: Axis): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of w.cats) { const k = keyOf(w, c, axis); m.set(k, (m.get(k) ?? 0) + 1); }
  return m;
}
export function cross(w: World, a: Axis, b: Axis): Map<string, Map<string, number>> {
  const m = new Map<string, Map<string, number>>();
  for (const c of w.cats) {
    const row = m.get(keyOf(w, c, a)) ?? new Map<string, number>();
    const k = keyOf(w, c, b);
    row.set(k, (row.get(k) ?? 0) + 1);
    m.set(keyOf(w, c, a), row);
  }
  return m;
}
