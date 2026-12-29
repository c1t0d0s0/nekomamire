import { breed, isMale } from '../genetics/genotype';
import { canBreed } from '../genetics/phenotype';
import { Rng } from '../rng';

export const YEAR = 365;
export const END_DAY = 20 * YEAR;
export const ADULT_DAYS = YEAR; // 1歳から
export const RETIRE_DAYS = 12 * YEAR; // 12歳の誕生日まで
export const NONE = -1;
const LITTERS = [1, 2, 3, 3, 4, 4, 5, 6]; // 平均 3.5 匹
const CONCEIVE_PER_DAY = 1 / (2 * YEAR); // カップル成立から平均 2 年
const MEET_PER_DAY = 1 / 30;

export interface Cat {
  id: number;
  genotype: number;
  /** 模様・名前・目の色を決める 24 ビットの種 */
  seed: number;
  birth: number;
  mother: number;
  father: number;
  mate: number;
  /** 出産予定日 */
  due: number;
  neutered: boolean;
  /** 付けてもらった名前。なければ、種から決まる名前で呼ぶ */
  name?: string;
}
export interface World { day: number; rng: Rng; cats: Cat[] }

export const ageDays = (w: World, c: Cat): number => w.day - c.birth;
export const inBreedingAge = (w: World, c: Cat): boolean => ageDays(w, c) >= ADULT_DAYS && ageDays(w, c) < RETIRE_DAYS;
/** 寄り添ってよい相手か。パートナーが決まった猫は、その相手とだけ寄り添う */
export const faithful = (a: Cat, b: Cat): boolean => (a.mate === NONE && b.mate === NONE) || a.mate === b.id;
const available = (w: World, c: Cat): boolean => !c.neutered && canBreed(c.genotype) && inBreedingAge(w, c);

function addCat(w: World, genotype: number, birth: number, mother = NONE, father = NONE): Cat {
  const c: Cat = {
    id: w.cats.length, genotype, seed: w.rng.int(1 << 24), birth, mother, father, mate: NONE, due: NONE, neutered: false,
  };
  w.cats.push(c);
  return c;
}

/** 最初の猫は 1〜2 歳で、互いに血縁はない。looks には選んだ模様の種を、more には名前と年齢(日数)を渡せる */
export function createWorld(genotypes: number[], seed: number, looks: number[] = [], more: { name?: string; age?: number }[] = []): World {
  const w: World = { day: 0, rng: new Rng(seed), cats: [] };
  genotypes.forEach((g, i) => {
    const c = addCat(w, g, -YEAR - w.rng.int(YEAR));
    c.seed = looks[i] ?? c.seed;
    if (more[i]?.age !== undefined) c.birth = -more[i].age!;
    if (more[i]?.name) c.name = more[i].name;
  });
  return w;
}

/** 3 世代前までの先祖と、そこまでの親等 */
function ancestors(cats: Cat[], id: number): Map<number, number> {
  const found = new Map([[id, 0]]);
  let layer = [id];
  for (let d = 1; d <= 3; d++) {
    const next: number[] = [];
    for (const i of layer) for (const p of [cats[i].mother, cats[i].father]) {
      if (p !== NONE && !found.has(p)) { found.set(p, d); next.push(p); }
    }
    layer = next;
  }
  return found;
}
/** 4 親等未満なら実際の親等、4 親等以上または血縁なしなら 4 を返す */
export function kinship(cats: Cat[], a: number, b: number): number {
  const x = ancestors(cats, a);
  let best = 4;
  for (const [id, d] of ancestors(cats, b)) {
    const e = x.get(id);
    if (e !== undefined) best = Math.min(best, d + e);
  }
  return best;
}

export interface Listener { onBirth?(mother: Cat, kittens: Cat[]): void; onPair?(a: Cat, b: Cat): void }

function giveBirth(w: World, mother: Cat, on?: Listener): void {
  const father = w.cats[mother.mate];
  mother.due = NONE;
  mother.neutered = true;
  const kittens: Cat[] = [];
  for (let n = w.rng.pick(LITTERS); n > 0; n--) {
    kittens.push(addCat(w, breed(mother.genotype, father.genotype, w.rng), w.day, mother.id, father.id));
  }
  on?.onBirth?.(mother, kittens);
}

function pair(a: Cat, b: Cat): void {
  a.mate = b.id;
  b.mate = a.id;
}

/**
 * days 日ぶん進める。20 年で止まる。
 * 何回に分けて進めても結果が同じになるよう、猫は必ず id 順に扱う。
 */
export function advance(w: World, days: number, on?: Listener): void {
  const until = Math.min(END_DAY, w.day + days);
  // 繁殖を終えた猫は二度と対象にならないので、日ごとの走査から外す
  let active = w.cats.filter((c) => c.due !== NONE || (!c.neutered && ageDays(w, c) < RETIRE_DAYS && canBreed(c.genotype)));
  while (w.day < until) {
    w.day++;
    const born = w.cats.length;
    let finished = 0;
    // 一度決まったパートナーとは、相手が先に引退しても別れない
    const free = (c: Cat) => available(w, c) && c.mate === NONE;
    let males: Cat[] | undefined;
    for (const c of active) {
      if (c.due !== NONE) {
        if (c.due <= w.day) giveBirth(w, c, on);
      } else if (!isMale(c.genotype) && available(w, c)) {
        if (free(c)) {
          if (w.rng.chance(MEET_PER_DAY)) {
            males ??= active.filter((m) => isMale(m.genotype) && free(m));
            for (let k = 0; k < 20 && males.length; k++) {
              const m = w.rng.pick(males);
              if (!free(m) || kinship(w.cats, c.id, m.id) < 4) continue;
              pair(c, m);
              on?.onPair?.(c, m);
              break;
            }
          }
        } else if (c.mate !== NONE && available(w, w.cats[c.mate]) && w.rng.chance(CONCEIVE_PER_DAY)) {
          c.due = w.day + 63 + w.rng.int(5);
          w.cats[c.mate].neutered = true;
        }
      }
      if (c.due === NONE && (c.neutered || ageDays(w, c) >= RETIRE_DAYS)) finished++;
    }
    if (finished) active = active.filter((c) => c.due !== NONE || (!c.neutered && ageDays(w, c) < RETIRE_DAYS));
    for (let i = born; i < w.cats.length; i++) if (canBreed(w.cats[i].genotype)) active.push(w.cats[i]);
  }
}
