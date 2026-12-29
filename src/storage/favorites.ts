import { alleles, karyotype } from '../genetics/genotype';
import { cleanName } from '../sim/names';
import type { Cat } from '../sim/world';
import { SAVE_KEY } from './save';

export const FAVORITES_KEY = `${SAVE_KEY}-favorites`;
/** お気に入りに入れられる数 */
export const FAVORITES_MAX = 200;
/** 外した印を残しておく数 */
const GONE_MAX = 500;

/** 猫の写し。見た目は遺伝子型と模様の種だけで決まる */
export interface Favorite {
  genotype: number; seed: number; name?: string;
  /** 入れた時刻と、最後に変えた時刻(ミリ秒) */
  added: number; at: number;
  /** 外した印。別の端末に残っている写しが、復活しないようにする */
  gone?: boolean;
}
type Looks = Pick<Cat, 'genotype' | 'seed'>;
export const keyOf = (c: Looks): string => `${c.genotype}.${c.seed}`;

/** 端末にもクラウドにも、この形で保存する。同じ中身なら必ず同じ文字列になる */
export function format(list: Favorite[]): string {
  const cats = [...list].sort((a, b) => a.genotype - b.genotype || a.seed - b.seed).map((f) => [f.genotype, f.seed, f.added, f.at, f.gone ? 1 : 0, ...(f.name ? [f.name] : [])]);
  return JSON.stringify({ app: FAVORITES_KEY, version: 1, cats });
}
const isCat = (g: unknown, seed: unknown): boolean => Number.isInteger(g) && (g as number) >= 0 && (g as number) < 2 ** 32 && karyotype(g as number) !== undefined
  && [...alleles(g as number, 'K'), ...alleles(g as number, 'B')].every((x) => x < 3) && Number.isInteger(seed) && (seed as number) >= 0 && (seed as number) < 2 ** 24;
/** 読めない形式なら null。壊れた猫は 1 匹ずつ飛ばす */
export function parse(text: string): Favorite[] | null {
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  if (d?.app !== FAVORITES_KEY || d.version !== 1 || !Array.isArray(d.cats)) return null;
  const found = new Map<string, Favorite>();
  for (const c of d.cats) {
    if (!Array.isArray(c)) continue;
    const [genotype, seed, added, at, gone, name] = c;
    if (!isCat(genotype, seed) || !Number.isFinite(added) || !Number.isFinite(at)) continue;
    const f: Favorite = { genotype, seed, added, at, ...(gone ? { gone: true } : {}) };
    const own = typeof name === 'string' ? cleanName(name) : undefined;
    if (own) f.name = own;
    found.set(keyOf(f), f);
  }
  return [...found.values()];
}
/** 2 つの一覧を合わせる。同じ猫は、あとから変えたほうを残す。どちらから合わせても同じ結果になる */
export function merge(a: Favorite[], b: Favorite[]): Favorite[] {
  const all = new Map(a.map((f) => [keyOf(f), f]));
  for (const f of b) {
    const g = all.get(keyOf(f));
    if (!g || f.at > g.at || (f.at === g.at && format([f]) > format([g]))) all.set(keyOf(f), f);
  }
  const gone = [...all.values()].filter((f) => f.gone).sort((x, y) => y.at - x.at || (keyOf(x) < keyOf(y) ? -1 : 1));
  for (const f of gone.slice(GONE_MAX)) all.delete(keyOf(f));
  return [...all.values()];
}

/** ブラウザに保存できないときも、開いている間は使えるように控えておく */
let latest: string | null = null;
const watchers = new Set<() => boolean>();
/** 変わるたびに呼ぶ。false を返したら、もう呼ばない */
export function watch(f: () => boolean): void { watchers.add(f); }
export function changed(): void { for (const f of watchers) if (!f()) watchers.delete(f); }

/** 外した印も含めたすべて。別のタブでも変わるので、毎回読み直す */
export function everything(): Favorite[] {
  let text = latest;
  try { text = localStorage.getItem(FAVORITES_KEY) ?? latest; } catch { /* 読めない環境では控えを使う */ }
  return (text && parse(text)) || [];
}
/** 保存できたら true */
export function replace(list: Favorite[]): boolean {
  const text = format(list);
  let ok = true;
  try { localStorage.setItem(FAVORITES_KEY, text); latest = null; } catch { latest = text; ok = false; }
  changed();
  return ok;
}
export function clear(): void {
  latest = null;
  try { localStorage.removeItem(FAVORITES_KEY); } catch { /* 保存領域が使えない環境では消すものもない */ }
  changed();
}

/** 新しく入れた順 */
export const favorites = (): Favorite[] => everything().filter((f) => !f.gone).sort((a, b) => b.added - a.added || (keyOf(a) < keyOf(b) ? -1 : 1));
export const isFavorite = (c: Looks): boolean => everything().some((f) => !f.gone && keyOf(f) === keyOf(c));

/** 前の変更より必ずあとの時刻にして、時計のずれた端末の変更にも負けないようにする */
function put(c: Looks & { name?: string }, change: Partial<Favorite>): boolean {
  const list = everything();
  const old = list.find((f) => keyOf(f) === keyOf(c));
  const at = Math.max(Date.now(), (old?.at ?? 0) + 1);
  const f: Favorite = { genotype: c.genotype, seed: c.seed, added: old && !old.gone ? old.added : at, at, ...(c.name ? { name: c.name } : {}), ...change };
  return replace(merge(list, [f]));
}
/** full は、いっぱいで入れられなかったとき */
export function addFavorite(c: Looks & { name?: string }): 'ok' | 'full' | 'unsaved' {
  if (!isFavorite(c) && favorites().length >= FAVORITES_MAX) return 'full';
  return put(c, {}) ? 'ok' : 'unsaved';
}
export function removeFavorite(c: Looks): void { if (isFavorite(c)) put(c, { gone: true }); }
/** お気に入りの猫の名前が変わったら、写しの名前も合わせる */
export function renameFavorite(c: Looks & { name?: string }): void { if (isFavorite(c)) put(c, {}); }
