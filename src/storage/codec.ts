import { L } from '../i18n';
import { addTraits } from '../genetics/genotype';
import { Rng } from '../rng';
import { cleanName } from '../sim/names';
import { NONE, type Cat, type World } from '../sim/world';

/** 1 匹 26 文字。localStorage(約 5MB)に 20 万匹前後が収まる */
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const VALUE = new Map([...DIGITS].map((c, i) => [c, i]));
const BIRTH_OFFSET = 20000;
const VERSION = 2;
/** 版ごとの、遺伝子型の文字数。版 1 には目と肌の遺伝子がない */
const GENE_WIDTH: Record<number, number> = { 1: 4, 2: 6 };

function put(n: number, width: number): string {
  if (!Number.isInteger(n) || n < 0 || n >= 64 ** width) throw new RangeError(`保存できない値です: ${n}`);
  let s = '';
  for (let i = 0; i < width; i++) { s = DIGITS[n % 64] + s; n = Math.floor(n / 64); }
  return s;
}

export function serialize(w: World): string {
  const cats = w.cats.map((c) => put(c.genotype, GENE_WIDTH[VERSION]) + put(c.seed, 4) + put(c.birth + BIRTH_OFFSET, 3)
    + put(c.mother + 1, 3) + put(c.father + 1, 3) + put(c.mate + 1, 3) + put(c.due + 1, 3) + put(c.neutered ? 1 : 0, 1));
  const named = w.cats.filter((c) => c.name).map((c) => [c.id, c.name]);
  return JSON.stringify({ version: VERSION, day: w.day, rng: w.rng.state, cats: cats.join(''), ...(named.length ? { names: Object.fromEntries(named) } : {}) });
}

export function deserialize(text: string): World {
  const d = JSON.parse(text);
  const genes = GENE_WIDTH[d?.version];
  if (!genes) throw new Error(L('対応していない保存データの版です', "This version of the save data isn't supported"));
  const WIDTH = genes + 20;
  if (typeof d.cats !== 'string' || d.cats.length % WIDTH || !Number.isInteger(d.day) || !Number.isInteger(d.rng)) {
    throw new Error(L('保存データが壊れています', 'The save data is damaged'));
  }
  const total = d.cats.length / WIDTH;
  const cats: Cat[] = [];
  for (let id = 0; id < total; id++) {
    let p = id * WIDTH;
    const get = (width: number) => {
      let n = 0;
      for (let i = 0; i < width; i++) {
        const v = VALUE.get(d.cats[p++]);
        if (v === undefined) throw new Error(L('保存データが壊れています', 'The save data is damaged'));
        n = n * 64 + v;
      }
      return n;
    };
    const c: Cat = {
      id, genotype: get(genes), seed: get(4), birth: get(3) - BIRTH_OFFSET,
      mother: get(3) - 1, father: get(3) - 1, mate: get(3) - 1, due: get(3) - 1, neutered: get(1) === 1,
    };
    if (c.mother >= id || c.father >= id || c.mate >= total || (c.due !== NONE && c.mate === NONE)) throw new Error(L('保存データが壊れています', 'The save data is damaged'));
    // 親は必ず先に並んでいるので、順に補えば親子のつじつまが合う
    if (d.version === 1) c.genotype = addTraits(c.genotype, new Rng(c.seed ^ 0x6e7e5), cats[c.mother]?.genotype, cats[c.father]?.genotype);
    const name = d.names?.[id];
    if (typeof name === 'string') c.name = cleanName(name);
    cats.push(c);
  }
  return { day: d.day, rng: new Rng(d.rng), cats };
}
