import { NONE, type World } from '../sim/world';

export const CARD_W = 108;
export const CARD_H = 124;
const COUPLE_GAP = 26;
const SIDE_GAP = 14;
const ROW = CARD_H + 74;
const TOGGLE_W = 100;
export const TOGGLE_H = 32;
const PAD = 60;

export type Role = 'self' | 'blood' | 'mate';
export interface Item {
  key: string; x: number; y: number; w: number; h: number; id: number;
  kind: Role | 'kids' | 'parents';
  /** kids: 子の数と開閉。elsewhere は同じ子がすでに出ている枝の猫 */
  count?: number; open?: boolean; elsewhere?: number;
  /** parents: 開く祖先の位置 */
  path?: string;
}
/** 夫婦を結ぶ横線(x1〜x2)と、その中央から子へ下りる線 */
export interface Family { x1: number; x2: number; y: number; busY: number; kids: number[] }
export interface Layout { items: Item[]; families: Family[]; width: number; height: number }

export type Litters = Map<number, number[]>;
export function litters(w: World): Litters {
  const m: Litters = new Map();
  for (const c of w.cats) for (const p of [c.mother, c.father]) {
    if (p === NONE) continue;
    const list = m.get(p);
    if (list) list.push(c.id); else m.set(p, [c.id]);
  }
  return m;
}
export function descendants(kids: Litters, id: number): Set<number> {
  const found = new Set<number>();
  const queue = [id];
  for (let i = 0; i < queue.length; i++) for (const k of kids.get(queue[i]) ?? []) if (!found.has(k)) { found.add(k); queue.push(k); }
  return found;
}

interface Unit {
  id: number; mate: number; own: number; count: number; kids: Unit[]; elsewhere?: number;
  /** 親の中央から見た横の位置と、段ごとの左端・右端(自分の中央から) */
  dx: number; left: number[]; right: number[];
}

/**
 * focus を中心に、上へ先祖、横へきょうだい、下へ子孫を並べる。
 * open は子を開いている猫、up は両親を開いている先祖の位置('m' = 母、'mf' = 母の父)。
 */
export function layoutTree(w: World, kidsOf: Litters, focus: number, open: ReadonlySet<number>, up: ReadonlySet<string>): Layout {
  const items: Item[] = [];
  const families: Family[] = [];
  const self = w.cats[focus];

  // ---- 子孫。いとこ同士の子は両方の枝に当てはまるので、中心に近い枝へ一度だけ出す
  const shown = new Map<number, number>();
  const unit = (id: number): Unit => {
    const litter = kidsOf.get(id) ?? [];
    const first = litter.length ? w.cats[litter[0]] : undefined;
    const mate = first ? (first.mother === id ? first.father : first.mother) : w.cats[id].mate;
    return { id, mate, own: mate === NONE ? CARD_W : CARD_W * 2 + COUPLE_GAP, count: litter.length, kids: [], dx: 0, left: [], right: [] };
  };
  const center = unit(focus);
  const row = self.mother === NONE ? [center] : (kidsOf.get(self.mother) ?? [focus]).map((id) => (id === focus ? center : unit(id)));
  const order = [center, ...row.filter((u) => u !== center)];
  const motherOf = (u: Unit) => w.cats[kidsOf.get(u.id)![0]].mother;
  for (let i = 0; i < order.length; i++) {
    const u = order[i];
    if (!u.count || !open.has(u.id) || shown.has(motherOf(u))) continue;
    shown.set(motherOf(u), u.id);
    u.kids = kidsOf.get(u.id)!.map(unit);
    order.push(...u.kids);
  }
  /** 段ごとの端がぶつからないところまで詰めて並べる。返すのは並び全体の端 */
  const pack = (list: Unit[]): [number[], number[]] => {
    const [left, right]: [number[], number[]] = [[], []];
    for (const u of list) {
      u.dx = 0;
      for (let d = 0; d < Math.min(right.length, u.left.length); d++) u.dx = Math.max(u.dx, right[d] + SIDE_GAP - u.left[d]);
      u.left.forEach((l, d) => { left[d] ??= u.dx + l; right[d] = u.dx + u.right[d]; });
    }
    const mid = list.length ? (list[0].dx + list[list.length - 1].dx) / 2 : 0;
    for (const u of list) u.dx -= mid;
    return [left.map((l) => l - mid), right.map((r) => r - mid)];
  };
  for (const u of order.slice().reverse()) {
    if (u.count && !u.kids.length) u.elsewhere = shown.get(motherOf(u));
    const [left, right] = pack(u.kids);
    u.left = [-u.own / 2, ...left];
    u.right = [u.own / 2, ...right];
  }
  pack(row);
  /** 並べて置き、血のつながる猫のカード中央を返す */
  const placeRow = (list: Unit[], mid: number, y: number): number[] => {
    return list.map((u) => {
      const c = mid + u.dx;
      const x = c - u.own / 2;
      items.push({ key: `c${u.id}`, kind: u.id === focus ? 'self' : 'blood', id: u.id, x, y, w: CARD_W, h: CARD_H });
      if (u.mate !== NONE) items.push({ key: `m${u.id}`, kind: 'mate', id: u.mate, x: x + CARD_W + COUPLE_GAP, y, w: CARD_W, h: CARD_H });
      if (u.count) {
        items.push({ key: `k${u.id}`, kind: 'kids', id: u.id, x: c - TOGGLE_W / 2, y: y + CARD_H + 8, w: TOGGLE_W, h: TOGGLE_H, count: u.count, open: u.kids.length > 0, elsewhere: u.elsewhere });
      }
      const kids = u.kids.length ? placeRow(u.kids, c, y + ROW) : [];
      if (u.mate !== NONE) families.push({ x1: x + CARD_W, x2: x + CARD_W + COUPLE_GAP, y: y + CARD_H / 2, busY: y + ROW - 16, kids });
      return x + CARD_W / 2;
    });
  };
  const children = placeRow(row, 0, 0);

  // ---- 先祖。カードは自分の両親の真下に置く
  const placeUp = (id: number, path: string, left: number, y: number): { mid: number; width: number; put: Item[]; lines: Family[] } => {
    const c = w.cats[id];
    const card = (mid: number): Item => ({ key: `a${path}`, kind: 'blood', id, x: mid - CARD_W / 2, y, w: CARD_W, h: CARD_H });
    if (c.mother === NONE || !up.has(path)) {
      const mid = left + CARD_W / 2;
      const put = [card(mid)];
      if (c.mother !== NONE) put.push({ key: `u${path}`, kind: 'parents', id, path, x: mid - TOGGLE_W / 2, y: y - TOGGLE_H - 8, w: TOGGLE_W, h: TOGGLE_H });
      return { mid, width: CARD_W, put, lines: [] };
    }
    const a = placeUp(c.mother, `${path}m`, left, y - ROW);
    const b = placeUp(c.father, `${path}f`, left + a.width + COUPLE_GAP, y - ROW);
    const mid = (a.mid + b.mid) / 2;
    return {
      mid, width: a.width + COUPLE_GAP + b.width, put: [...a.put, ...b.put, card(mid)],
      lines: [...a.lines, ...b.lines, { x1: a.mid + CARD_W / 2, x2: b.mid - CARD_W / 2, y: y - ROW + CARD_H / 2, busY: y - 16, kids: [mid] }],
    };
  };
  if (self.mother !== NONE) {
    const a = placeUp(self.mother, 'm', 0, -ROW);
    const b = placeUp(self.father, 'f', a.width + COUPLE_GAP, -ROW);
    const dx = -(a.mid + b.mid) / 2;
    for (const i of [...a.put, ...b.put]) items.push({ ...i, x: i.x + dx });
    for (const f of [...a.lines, ...b.lines]) families.push({ ...f, x1: f.x1 + dx, x2: f.x2 + dx, kids: f.kids.map((k) => k + dx) });
    families.push({ x1: a.mid + dx + CARD_W / 2, x2: b.mid + dx - CARD_W / 2, y: -ROW + CARD_H / 2, busY: -16, kids: children });
  }

  // ---- 左上を原点にそろえ、上から読む順に並べる
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const i of items) { l = Math.min(l, i.x); t = Math.min(t, i.y); r = Math.max(r, i.x + i.w); b = Math.max(b, i.y + i.h); }
  const [dx, dy] = [PAD - l, PAD - t];
  for (const i of items) { i.x += dx; i.y += dy; }
  for (const f of families) { f.x1 += dx; f.x2 += dx; f.y += dy; f.busY += dy; f.kids = f.kids.map((k) => k + dx); }
  items.sort((p, q) => p.y - q.y || p.x - q.x);
  return { items, families, width: r - l + PAD * 2, height: b - t + PAD * 2 };
}
