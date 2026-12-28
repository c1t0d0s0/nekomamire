import { Rng } from '../rng';
import { NONE, type Cat, type World } from '../sim/world';

/** 1 匹 24 文字。localStorage(約 5MB)に 20 万匹前後が収まる */
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const VALUE = new Map([...DIGITS].map((c, i) => [c, i]));
const WIDTH = 24;
const BIRTH_OFFSET = 20000;
const VERSION = 1;

function put(n: number, width: number): string {
  if (!Number.isInteger(n) || n < 0 || n >= 64 ** width) throw new RangeError(`保存できない値です: ${n}`);
  let s = '';
  for (let i = 0; i < width; i++) { s = DIGITS[n % 64] + s; n = Math.floor(n / 64); }
  return s;
}

export function serialize(w: World): string {
  const cats = w.cats.map((c) => put(c.genotype, 4) + put(c.seed, 4) + put(c.birth + BIRTH_OFFSET, 3)
    + put(c.mother + 1, 3) + put(c.father + 1, 3) + put(c.mate + 1, 3) + put(c.due + 1, 3) + put(c.neutered ? 1 : 0, 1));
  return JSON.stringify({ version: VERSION, day: w.day, rng: w.rng.state, cats: cats.join('') });
}

export function deserialize(text: string): World {
  const d = JSON.parse(text);
  if (d?.version !== VERSION) throw new Error('対応していない保存データの版です');
  if (typeof d.cats !== 'string' || d.cats.length % WIDTH || !Number.isInteger(d.day) || !Number.isInteger(d.rng)) {
    throw new Error('保存データが壊れています');
  }
  const total = d.cats.length / WIDTH;
  const cats: Cat[] = [];
  for (let id = 0; id < total; id++) {
    let p = id * WIDTH;
    const get = (width: number) => {
      let n = 0;
      for (let i = 0; i < width; i++) {
        const v = VALUE.get(d.cats[p++]);
        if (v === undefined) throw new Error('保存データが壊れています');
        n = n * 64 + v;
      }
      return n;
    };
    const c: Cat = {
      id, genotype: get(4), seed: get(4), birth: get(3) - BIRTH_OFFSET,
      mother: get(3) - 1, father: get(3) - 1, mate: get(3) - 1, due: get(3) - 1, neutered: get(1) === 1,
    };
    if (c.mother >= id || c.father >= id || c.mate >= total || (c.due !== NONE && c.mate === NONE)) throw new Error('保存データが壊れています');
    cats.push(c);
  }
  return { day: d.day, rng: new Rng(d.rng), cats };
}
