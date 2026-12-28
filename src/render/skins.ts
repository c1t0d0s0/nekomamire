import { phenotype, type Look } from '../genetics/phenotype';
import type { Cat } from '../sim/world';
import { Skin, type EyeColor, type Marking } from './skin';

/** 毛皮の画像は大きいので、使った順に一定数だけ残す */
const LIMIT = 90;
const cache = new Map<string, Skin>();

export function skinFor(look: Look, seed: number, eye: EyeColor | 'auto' = 'auto', marking?: Marking): Skin {
  const key = `${JSON.stringify(look)}${seed}${eye}${marking ?? ''}`;
  const s = cache.get(key) ?? new Skin(look, seed, eye, marking);
  cache.delete(key);
  cache.set(key, s);
  if (cache.size > LIMIT) cache.delete(cache.keys().next().value!);
  return s;
}
export const skinOfCat = (c: Pick<Cat, 'genotype' | 'seed'>): Skin => skinFor(phenotype(c.genotype), c.seed);
