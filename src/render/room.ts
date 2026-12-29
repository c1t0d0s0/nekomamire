import { L } from '../i18n';
import { Rng } from '../rng';
import { floorOf, PER_FLOOR, roomName, themeOf, type Theme } from '../sim/mansion';
import { Art, fade, tone, type Ctx, type Perch } from './art';
import {
  alcove, armchair, basket, bed, bookshelf, bunting, cabinet, catTower, floorLamp, hanging, ladder, lowTable, pendant, picture, planter, plant,
  dishes, litterTray, shoji, sideTable, sofa, tableLamp, tent, toyBox, vase, wallStep, wardrobe, wicker, windowPane, zabuton, type Season,
} from './furniture';

export interface Size { w: number; h: number; floor: number }
export interface Door { x: number; y: number; w: number; h: number; to: number }

export function sizeFor(cssW: number, cssH: number): Size {
  const aspect = cssW / cssH;
  // 20 匹が重なりすぎない広さを、画面の縦横比に合わせて取る
  const w = Math.sqrt(600000 * aspect);
  const h = w / aspect;
  return { w, h, floor: Math.max(190, h * (aspect > 1 ? 0.4 : 0.27)) };
}

export function doorsOf(place: number, rooms: number, s: Size): Door[] {
  const h = Math.min(s.floor * 0.72, 165);
  const y = s.floor - h;
  if (place >= 0) return rooms > 1 ? [{ x: s.w * 0.9 - 40, y, w: 80, h, to: -floorOf(place) - 1 }] : [];
  const f = floorOf(place);
  const doors: Door[] = [];
  for (let i = 0; i < PER_FLOOR && f * PER_FLOOR + i < rooms; i++) {
    doors.push({ x: s.w * (0.3 + i * 0.19) - 36, y, w: 72, h, to: f * PER_FLOOR + i });
  }
  const floors = Math.ceil(rooms / PER_FLOOR);
  // 上り下りの両方がある階では、階段を横に並べる
  const [up, down] = [f + 1 < floors, f > 0];
  const both = up && down;
  const [w, mid] = both ? [56, Math.max(s.w * 0.1, 72)] : [80, s.w * 0.1];
  if (up) doors.push({ x: mid - (both ? 62 : 40), y, w, h, to: place - 1 });
  if (down) doors.push({ x: mid - (both ? -6 : 40), y, w, h, to: place + 1 });
  return doors;
}

/** 猫トイレ。x と y は中に立つ猫の足元、row はその列の奥行き(0〜1)、k は大きさ、door は出入りする猫が立つ横位置 */
export interface Tray { x: number; y: number; row: number; k: number; door: number }
/** 各部屋の左端に 1 つ。廊下にはない */
export function trayOf(place: number, s: Size): Tray | undefined {
  if (place < 0) return undefined;
  // 図書室は敷物が端まで来るので、縦長の画面では壁に寄せる
  const row = themeOf(place) === '図書室' && s.w < s.h ? 0.12 : 0.26;
  const k = 0.8 + row * 0.28;
  const x = 18 + 64 * k;
  return { x, y: s.floor + 16 + row * (s.h - s.floor - 26), row, k, door: x + 124 * k };
}
const TRAYS: Record<Theme, string> = { 居間: '#8fb0a2', 和室: '#a97a52', ひだまり: '#e0b765', 遊び部屋: '#e09a84', 図書室: '#7f9a72', 寝室: '#a7a5cc' };

/** 餌と水の器。x と y は 2 つの器の中央で、猫が立つ列。gap は中央から器まで */
export interface Dishes { x: number; y: number; row: number; k: number; gap: number }
/** 各部屋の右側に 1 組。餌を食べる猫は左、水を飲む猫は右に立つので、壁との間をあける */
export function dishesOf(place: number, s: Size): Dishes | undefined {
  if (place < 0) return undefined;
  const row = s.w < s.h ? 0.8 : 0.5; // 縦長の画面では、敷物より手前
  const k = 0.8 + row * 0.28;
  return { x: s.w - 152 * k, y: s.floor + 16 + row * (s.h - s.floor - 26), row, k, gap: 24 };
}
/** 器の色と、敷物の色 */
const DISHES: Record<Theme, [string, string]> = {
  居間: ['#d98a72', '#8fb0a2'], 和室: ['#7f97a6', '#b08a5c'], ひだまり: ['#86ad84', '#e6c884'], 遊び部屋: ['#7fa9cf', '#edc062'], 図書室: ['#c9a25e', '#6f8f6a'], 寝室: ['#d9a3ae', '#a7a5cc'],
};

export type { Season };
export const seasonOf = (month: number): Season =>
  month >= 3 && month <= 5 ? 'spring' : month >= 6 && month <= 8 ? 'summer' : month >= 9 && month <= 11 ? 'autumn' : 'winter';

// ---- 床。横位置 u(奥の壁での座標)と奥行き z(0〜1)を画面へ写す。手前ほど広がり、猫の大きさの変化とそろう
const SPREAD = 0.35;
class Floor {
  readonly depth: number;
  constructor(readonly a: Art, readonly s: Size) { this.depth = s.h - s.floor; }
  at(u: number, z: number): [number, number] {
    const t = (1 / (1 - z * (1 - 1 / (1 + SPREAD))) - 1) / SPREAD;
    return [this.s.w / 2 + (u - this.s.w / 2) * (1 + SPREAD * t), this.s.floor + this.depth * t];
  }
  quad(...p: [number, number][]): string { return `M${p.map(([u, z]) => this.at(u, z).map((v) => v.toFixed(1)).join(' ')).join('L')}Z`; }
  slab(u0: number, u1: number, z0: number, z1: number): string { return this.quad([u0, z0], [u1, z0], [u1, z1], [u0, z1]); }

  boards(color: string, width = 40): void {
    const { a, s } = this;
    const { rng } = a;
    let grain = '';
    for (let u = 0; u < s.w; u += width) {
      for (let z = -rng.range(0, 0.35); z < 1;) {
        const end = z + rng.range(0.28, 0.55);
        // 手前の端に切れ端を残さない
        const [z0, z1] = [Math.max(0, z), end > 0.93 ? 1 : end];
        if (z1 > z0) {
          const d = this.slab(u, u + width, z0, z1);
          a.path(d, tone(color, rng.range(-0.09, 0.1)), fade(tone(color, -0.5), 0.45), 1);
          for (let i = 0; i < 5; i++) {
            const v = u + width * rng.range(0.08, 0.92);
            const [p, q, m] = [this.at(v, z0), this.at(v, z1), this.at(v + rng.range(-3, 3), (z0 + z1) / 2)];
            grain += `M${p.join(' ')}Q${m.join(' ')} ${q.join(' ')}`;
          }
        }
        z = z1 === 1 ? 1 : end;
      }
    }
    a.path(grain, null, fade(tone(color, -0.6), 0.13), 1);
  }
  herringbone(color: string): void {
    const { a, s } = this;
    const [n, unit] = [4, 19];
    const far = this.depth * 1.15;
    const r = Math.SQRT1_2 * unit;
    // 45 度に傾けた升目を床へ写す
    const cell = (x: number, y: number): [number, number] => [s.w / 2 + (x - y) * r, ((x + y) * r) / far];
    const block = (x: number, y: number, w: number, h: number) => {
      const c = [cell(x, y), cell(x + w, y), cell(x + w, y + h), cell(x, y + h)];
      if (c.every(([, z]) => z < 0) || c.every(([, z]) => z > 1.05) || c.every(([u]) => u < 0) || c.every(([u]) => u > s.w)) return;
      a.path(this.quad(...c.map(([u, z]): [number, number] => [u, Math.min(1.4, z)])), tone(color, (w > h ? 0.05 : -0.05) + a.rng.range(-0.08, 0.08)), fade(tone(color, -0.55), 0.4), 0.9);
    };
    const m = Math.ceil((s.w + far) / unit);
    a.clip(`M0 ${s.floor}h${s.w}V${s.h}H0Z`, () => {
      for (let i = -m; i < m; i++) for (let k = -Math.ceil(m / n); k < m / n; k++) {
        block(i + 2 * n * k, i, n, 1);
        block(i, i - 2 * n + 1 + 2 * n * k, 1, n);
      }
    });
  }
  tiles(light: string, dark: string): void {
    const { a, s } = this;
    const [cols, rows] = [Math.round(s.w / 66), Math.max(4, Math.round((this.depth * 1.15) / 66))];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const c = tone((i + j) % 2 ? dark : light, a.rng.range(-0.04, 0.06));
      const [[x0, y0], [x1, y1]] = [this.at((s.w * i) / cols, j / rows), this.at((s.w * (i + 1)) / cols, (j + 1) / rows)];
      a.path(this.slab((s.w * i) / cols, (s.w * (i + 1)) / cols, j / rows, (j + 1) / rows), a.ramp(x0, y0, x1, y1, tone(c, 0.14), c, tone(c, -0.05)), '#fbf1de', 2);
    }
  }
  tatami(): void {
    const { a, s } = this;
    const mat = s.w / Math.max(2, Math.round(s.w / 330));
    const rows = Math.max(2, Math.round((this.depth * 1.15) / 165));
    for (let r = 0; r < rows; r++) for (let u = r % 2 ? -mat / 2 : 0, i = 0; u < s.w; u += mat, i++) {
      const [z0, z1] = [r / rows, (r + 1) / rows];
      const c = (i + r) % 2 ? '#cdcb98' : '#c3c58e';
      a.path(this.slab(u, u + mat, z0, z1), c);
      // い草の目
      let weave = '';
      for (let v = u + 4; v < u + mat; v += 6) weave += `M${this.at(v, z0).join(' ')}L${this.at(v, z1).join(' ')}`;
      a.path(weave, null, 'rgba(112,116,62,.17)', 1);
      weave = '';
      for (let k = 1; k < 26; k++) weave += `M${this.at(u, z0 + ((z1 - z0) * k) / 26).join(' ')}L${this.at(u + mat, z0 + ((z1 - z0) * k) / 26).join(' ')}`;
      a.path(weave, null, 'rgba(250,246,205,.3)', 1);
      // 縁
      const b = 0.045 / rows;
      for (const [e0, e1] of [[z0, z0 + b], [z1 - b, z1]]) {
        a.path(this.slab(u, u + mat, e0, e1), '#64744f');
        const [p, q] = [this.at(u, (e0 + e1) / 2), this.at(u + mat, (e0 + e1) / 2)];
        a.g.setLineDash([3, 7]);
        a.path(`M${p.join(' ')}L${q.join(' ')}`, null, 'rgba(226,208,140,.75)', 1.6);
        a.g.setLineDash([]);
      }
      a.path(this.slab(u, u + mat, z0, z1), null, 'rgba(70,74,44,.55)', 1);
    }
  }
  /** 壁ぎわの陰と、手前へ向かう落ち着き */
  light(): void {
    const { a, s } = this;
    a.rect(a.ramp(0, s.floor, 0, s.floor + 46, 'rgba(74,47,51,.34)', 'rgba(74,47,51,0)'), 0, s.floor, s.w, 46);
    a.soft(s.w * 0.45, s.floor + this.depth * 0.45, s.w * 0.6, this.depth * 0.55, 0.22, '#fff3d2');
    a.rect(a.ramp(0, s.h - this.depth * 0.4, 0, s.h, 'rgba(74,47,60,0)', 'rgba(74,47,60,.14)'), 0, s.h - this.depth * 0.4, s.w, this.depth * 0.4);
  }
  /** 窓から床へ落ちる日差し */
  sun(x: number, w: number, reach: number, season: Season, panes = 2): void {
    const { a, s } = this;
    const power = { spring: 0.5, summer: 0.6, autumn: 0.5, winter: 0.36 }[season];
    const len = Math.min(0.8, reach / this.depth);
    a.clip(`M0 ${s.floor}h${s.w}V${s.h}H0Z`, () => {
      const pw = w / panes;
      for (let i = 0; i < panes; i++) for (const [k0, k1] of [[0.07, 0.5], [0.54, 1]]) {
        const slide = (z: number) => z * 130;
        const [z0, z1] = [len * k0, len * k1];
        const [l, r] = [x + pw * i + 3, x + pw * (i + 1) - 3];
        a.blur(this.quad([l + slide(z0), z0], [r + slide(z0), z0], [r + slide(z1), z1], [l + slide(z1), z1]), `rgba(255,238,176,${power * (1 - k0 * 0.5)})`, 6);
      }
    });
  }
  roundRug(cx: number, z: number, r: number, colors: string[]): void {
    const { a } = this;
    const [x, y] = this.at(cx, z);
    const ry = Math.min(r * 0.42, this.depth * 0.3);
    a.soft(x, y + 4, r * 1.1, ry * 1.13, 0.4);
    let fringe = '';
    for (let i = 0; i < 150; i++) { const t = (i / 150) * 6.283; fringe += `M${x + Math.cos(t) * r} ${y + Math.sin(t) * ry}L${x + Math.cos(t) * (r + 6)} ${y + Math.sin(t) * (ry + 4)}`; }
    a.path(fringe, null, tone(colors[0], 0.25), 2);
    [1, 0.88, 0.8, 0.5, 0.43].forEach((k, i) => a.oval(tone(colors[i % colors.length], i % 2 ? 0.12 : 0), x, y, r * k, ry * k, fade(tone(colors[i % colors.length], -0.4), 0.45)));
    for (let i = 0; i < 28; i++) { const t = (i / 28) * 6.283; a.oval(tone(colors[1 % colors.length], 0.45), x + Math.cos(t) * r * 0.65, y + Math.sin(t) * ry * 0.65, 5, 3, null, t); }
    a.paw(x, y - 1, Math.min(r * 0.17, ry * 0.42), tone(colors[0], -0.12));
    // 織り目
    let rib = '';
    for (let k = 0.06; k < 1; k += 0.05) { const e = Math.sqrt(1 - (k * 2 - 1) ** 2); rib += `M${x - r * e} ${y + ry * (k * 2 - 1)}H${x + r * e}`; }
    a.path(rib, null, 'rgba(255,250,235,.17)', 1);
  }
  rug(u0: number, u1: number, z0: number, z1: number, c: string, trim: string): void {
    const { a } = this;
    a.blur(this.slab(u0 - 2, u1 + 2, z0, z1 + 0.012), 'rgba(74,47,51,.4)', 8);
    let fringe = '';
    for (const [u, d] of [[u0, -8], [u1, 8]]) for (let i = 0; i <= 40; i++) { const [x, y] = this.at(u, z0 + ((z1 - z0) * i) / 40); fringe += `M${x} ${y}l${d} 1`; }
    a.path(fringe, null, '#f1e3c3', 1.8);
    const inset = (d: number, color: string) => { const k = (d / (u1 - u0)) * ((u1 - u0) / (this.depth * 1.35)); a.path(this.slab(u0 + d, u1 - d, z0 + k, z1 - k), color, fade(tone(c, -0.5), 0.5), 1); };
    inset(0, c); inset(7, trim); inset(12, tone(c, -0.12)); inset(29, trim); inset(33, tone(c, 0.05));
    const [mu, mz] = [(u0 + u1) / 2, (z0 + z1) / 2];
    const [hu, hz] = [(u1 - u0) / 2, (z1 - z0) / 2];
    for (const [k, color] of [[0.6, trim], [0.55, tone(c, -0.18)], [0.34, tone(c, 0.25)], [0.29, c]] as const) a.path(this.quad([mu - hu * k, mz], [mu, mz - hz * k], [mu + hu * k, mz], [mu, mz + hz * k]), color);
    const n = Math.round((u1 - u0) / 34);
    for (let i = 1; i < n; i++) for (const z of [z0 + hz * 0.17, z1 - hz * 0.17]) { const [x, y] = this.at(u0 + ((u1 - u0) * i) / n, z); a.oval(i % 2 ? trim : tone(c, 0.35), x, y, 5, 2.6); }
    for (const [su, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const [x, y] = this.at(mu + su * hu * 0.68, mz + sz * hz * 0.52); a.oval(trim, x, y, 10, 5); a.oval(tone(c, -0.1), x, y, 5, 2.5); }
  }
}

// ---- 壁
type Pattern = 'stripe' | 'sprig' | 'star' | 'lattice' | 'plaster';
interface Wall { color: string; pattern: Pattern; panel?: string }
function wall(a: Art, s: Size, o: Wall): void {
  const { w, floor: f } = s;
  const { rng } = a;
  const ink = tone(o.color, -0.24);
  a.rect(a.ramp(0, 0, 0, f, tone(o.color, -0.05), tone(o.color, 0.12), o.color), 0, 0, w, f);
  if (o.pattern === 'stripe') {
    for (let x = 0; x < w; x += 46) { a.rect(fade(tone(o.color, 0.45), 0.45), x, 0, 21, f); a.path(`M${x + 25} 0v${f}m17 ${-f}v${f}`, null, fade(ink, 0.35), 0.8); }
  } else if (o.pattern === 'plaster') {
    for (let i = 0; i < w * 1.3; i++) a.oval(fade(i % 2 ? '#fff8e0' : '#8e7f58', 0.22), rng.next() * w, rng.next() * f, rng.range(0.6, 1.7), 0.7, null, rng.range(0, 3));
  } else {
    for (let r = 0, y = 26; y < f; r++, y += 30) for (let x = (r % 2) * 27 + 10; x < w + 20; x += 54) {
      if (o.pattern === 'lattice') { a.path(`M${x - 27} ${y}L${x} ${y - 30}L${x + 27} ${y}L${x} ${y + 30}Z`, null, fade(ink, 0.3), 1); a.oval(fade(ink, 0.45), x, y, 2.4, 2.4); }
      else if (o.pattern === 'star') a.path(`M${x} ${y - 5}l1.5 3.5l3.5 1.5l-3.5 1.5l-1.5 3.5l-1.5 -3.5l-3.5 -1.5l3.5 -1.5Z`, fade(tone(o.color, 0.6), 0.9));
      else {
        a.path(`M${x} ${y + 9}q-2 -9 1 -18`, null, fade(ink, 0.5), 1);
        for (const [dy, d] of [[5, -1], [2, 1], [-3, -1], [-5, 1]]) a.oval(fade(ink, 0.42), x + d * 4, y + dy, 3.6, 1.6, null, d * -0.6);
        a.oval(fade(tone(o.color, 0.7), 0.9), x + 1, y - 11, 2.4, 2.4);
      }
    }
  }
  if (o.panel) { // 腰板
    const [top, c] = [f * 0.66, o.panel];
    a.rect(a.ramp(0, top, 0, f, tone(c, 0.1), c), 0, top, w, f - top);
    const pw = w / Math.round(w / 78);
    for (let x = 0; x < w - 1; x += pw) {
      const [px, py, qw, qh] = [x + 9, top + 13, pw - 18, f - top - 34];
      a.rect(fade(tone(c, 0.5), 0.5), px, py, qw, qh);
      a.path(`M${px} ${py + qh}V${py}h${qw}`, null, fade(tone(c, -0.5), 0.45), 1.4);
      a.path(`M${px + qw} ${py}v${qh}h${-qw}`, null, 'rgba(255,255,255,.85)', 1.4);
    }
    a.rect('rgba(74,47,51,.16)', 0, top + 5, w, 4);
    a.rect(a.ramp(0, top - 3, 0, top + 6, tone(c, 0.5), tone(c, -0.12)), 0, top - 3, w, 8);
  }
  // 天井ぎわの回り縁と、部屋の隅の陰
  a.rect(a.ramp(0, 10, 0, 34, 'rgba(74,47,60,.2)', 'rgba(74,47,60,0)'), 0, 10, w, 24);
  for (const [x, d] of [[0, 1], [w, -1]]) a.rect(a.ramp(x, 0, x + d * 110, 0, 'rgba(74,47,60,.09)', 'rgba(74,47,60,0)'), Math.min(x, x + d * 110), 0, 110, f);
}
function trims(a: Art, s: Size, color: string): void {
  const { w, floor: f } = s;
  a.rect(a.ramp(0, 0, 0, 11, tone(color, 0.3), tone(color, -0.12)), 0, 0, w, 11);
  a.path(`M0 11h${w}M0 6h${w}`, null, fade(tone(color, -0.5), 0.35), 1);
  a.rect(a.ramp(0, f - 14, 0, f, tone(color, 0.3), color, tone(color, -0.14)), 0, f - 14, w, 14);
  a.path(`M0 ${f - 14}h${w}M0 ${f - 10}h${w}`, null, fade(tone(color, -0.5), 0.35), 1);
}

// ---- 部屋。right はドアの手前までの幅で、狭い画面では置く物を減らす
type Furnish = (a: Art, s: Size, fl: Floor, season: Season, right: number, wide: boolean) => void;
const ROOMS: Record<Theme, { wall: Wall; trim: string; floor(f: Floor): void; furnish: Furnish }> = {
  居間: {
    wall: { color: '#c5d8cf', pattern: 'sprig', panel: '#f1e9da' }, trim: '#f3ebdc', floor: (f) => f.boards('#cd9f70'),
    furnish(a, s, fl, season, right, wide) {
      const { floor: f } = s;
      const wx = wide ? 120 : right * 0.5 - 88;
      const ww = wide ? 210 : 176;
      windowPane(a, wx, 40, ww, f * 0.66 - 62, { season, cols: 3, curtain: '#e3b482' });
      fl.sun(wx, ww, 260, season, 3);
      if (wide) {
        cabinet(a, wx + 18, f + 6, 174, 58, 3, 2);
        vase(a, wx + 48, f - 55, '#8fb3ae', '#ec9d9f');
        tableLamp(a, wx + 160, f - 55);
        const x = right * 0.52;
        picture(a, x + 40, 34, 62, 50, 1); picture(a, x + 114, 26, 48, 60, 0); picture(a, x + 174, 38, 54, 44, 2);
        sofa(a, x, f + 8, 270, '#c97f6b');
        floorLamp(a, x + 306, f + 8, 150);
      } else {
        sofa(a, right * 0.5 - 116, f + 8, 232, '#c97f6b');
        floorLamp(a, right - 26, f + 8, 158);
      }
      plant(a, wide ? 52 : 44, f + 10, 'rubber', wide ? 1.05 : 0.95, '#efe4cd');
      fl.roundRug(s.w * 0.47, 0.5, Math.min(250, s.w * 0.34), ['#8fb0a2', '#f0e6cf', '#d99a72']);
    },
  },
  和室: {
    wall: { color: '#d8cba4', pattern: 'plaster' }, trim: '#8a6142', floor: (f) => f.tatami(),
    furnish(a, s, fl, season, right, wide) {
      const { floor: f } = s;
      const n = wide ? 4 : 2;
      const sw = wide ? 400 : 216;
      const x = wide ? 46 : 22;
      a.wood('#8a6142', 0, f * 0.115, s.w, 9, 0, false); // 長押
      shoji(a, x, f * 0.115 + 14, sw, f * 0.885 - 16, n, season);
      fl.sun(x, sw, 230, season, n);
      const ax = x + sw + (wide ? 34 : 24);
      alcove(a, ax, f, Math.min(230, right - ax - 6), season);
      if (wide) {
        cabinet(a, ax + 252, f + 5, 104, 92, 2, 4, '#7d5239');
        a.path(`M${ax + 288} ${f - 90}q-2 -20 7 -22q-3 -8 0 -13l5 4h6l5 -4q3 6 0 13q9 3 7 22Z`, a.ramp(ax + 288, 0, ax + 320, 0, '#fffaf0', '#e6d9c4'), '#8f7a64', 1.2); // 招き猫
        a.path(`M${ax + 298} ${f - 99}h14`, null, '#c0564a', 3);
        a.ball('#e2b64c', ax + 305, f - 96, 2.8);
        for (const d of [-1, 1]) a.path(`M${ax + 305 + d * 5 - 2} ${f - 109}q2 -2.4 4 0`, null, '#5a4540', 1.2);
        a.path(`M${ax + 302.5} ${f - 106}q1.2 1.8 2.5 0q1.2 1.8 2.5 0`, null, '#5a4540', 1);
      }
      const [tx, tw] = [s.w * (wide ? 0.44 : 0.34), 150];
      zabuton(a, tx - 44, f + 50, 34, '#8c7aa0'); zabuton(a, tx + tw + 44, f + 50, 34, '#7f9a86');
      for (const x of [tx - 44, tx + tw + 44]) a.perch(x, f + 46, 34, { flat: true, depth: 34 / (s.h - f - 26) });
      lowTable(a, tx, f + 54, tw, season === 'winter');
    },
  },
  ひだまり: {
    wall: { color: '#f1dfb4', pattern: 'lattice' }, trim: '#fbf4e4', floor: (f) => f.tiles('#f1dfc2', '#dfb48c'),
    furnish(a, s, fl, season, right, wide) {
      const { floor: f } = s;
      const n = wide ? 4 : 3;
      const gap = 32;
      const ww = (right - 24 - gap * (n - 1)) / n;
      for (let i = 0; i < n; i++) {
        const x = 24 + i * (ww + gap);
        windowPane(a, x, 34, ww, f - 86, { season, cols: 2, rows: 3, arch: true });
        fl.sun(x, ww, 420, season);
      }
      for (let i = 1; i < n; i++) hanging(a, 24 + i * (ww + gap) - gap / 2, i % 2 ? 48 : 34, 0.92);
      if (wide) {
        planter(a, 250, f + 8, 150);
        wicker(a, right * 0.56, f + 10);
        sideTable(a, right * 0.56 + 104, f + 10, 44, 40); vase(a, right * 0.56 + 126, f - 30, '#8fb3ae', '#f4d27a');
        plant(a, right - 30, f + 12, 'snake', 0.95, '#8fb3ae');
        plant(a, 158, f + 12, 'snake', 0.85);
        basket(a, 458, f + 14, '#b98a5b');
      } else { wicker(a, right * 0.42, f + 10); plant(a, right - 26, f + 12, 'snake', 0.9, '#8fb3ae'); planter(a, right * 0.42 + 104, f + 8, 74); }
      plant(a, wide ? 60 : 62, f + 14, 'palm', wide ? 1.15 : 1.1, '#efe4cd');
      fl.roundRug(s.w * 0.52, 0.55, Math.min(190, s.w * 0.27), ['#a9c39a', '#f6edd6', '#e8c06a']);
    },
  },
  遊び部屋: {
    wall: { color: '#bcd6e2', pattern: 'star', panel: '#f6efe1' }, trim: '#fbf5e8', floor: (f) => f.boards('#dcb98e', 46),
    furnish(a, s, fl, season, right, wide) {
      const { floor: f } = s;
      bunting(a, 14, right - 8, 20);
      const x = wide ? 176 : 30;
      const ww = wide ? 170 : 140;
      windowPane(a, x, 62, ww, f * 0.66 - 86, { season, cols: 2, curtain: wide ? '#f0cd7c' : undefined });
      fl.sun(x, ww, 250, season);
      if (wide) {
        tent(a, 24, f + 10, 116, 122);
        toyBox(a, 226, f + 8);
        let step: number | undefined;
        for (const [dx, y] of [[0, 0.62], [84, 0.47], [168, 0.62]]) step = wallStep(a, right * 0.45 + dx, f * y - 6, 62, step);
        catTower(a, right - 146, f + 10, 138);
      } else {
        toyBox(a, 48, f + 8);
        wallStep(a, 288, f * 0.37, 58, wallStep(a, 214, f * 0.5, 58));
        catTower(a, right - 142, f + 10, 146);
        tent(a, 172, f + 12, 104, 100);
      }
      fl.roundRug(s.w * 0.45, 0.52, Math.min(240, s.w * 0.34), ['#eec468', '#fdf3da', '#8fb9ae']);
    },
  },
  図書室: {
    wall: { color: '#9fb09a', pattern: 'lattice', panel: '#8d6848' }, trim: '#94694a', floor: (f) => f.herringbone('#b88355'),
    furnish(a, s, fl, season, right, wide) {
      const { floor: f } = s;
      const h = f - 34;
      if (wide) {
        bookshelf(a, 26, f + 4, 178, h); bookshelf(a, 212, f + 4, 178, h);
        ladder(a, 150, f + 14, h - 4);
        windowPane(a, 474, 42, 176, f * 0.66 - 64, { season, cols: 3, curtain: '#a9625a' });
        fl.sun(474, 176, 250, season, 3);
        armchair(a, 466, f + 8, '#7f9a72'); sideTable(a, 566, f + 8); tableLamp(a, 589, f - 34);
        basket(a, 680, f + 12, '#a9625a');
        bookshelf(a, right - 190, f + 4, 176, h);
      } else {
        bookshelf(a, 16, f + 4, 158, h);
        windowPane(a, 246, 44, 128, f * 0.66 - 66, { season, curtain: '#a9625a' });
        fl.sun(246, 128, 260, season);
        armchair(a, 236, f + 8, '#7f9a72'); sideTable(a, 336, f + 8, 44); tableLamp(a, 358, f - 34);
        bookshelf(a, right - 88, f + 4, 84, h);
      }
      pendant(a, wide ? right * 0.45 : right * 0.42, 58);
      fl.rug(s.w * 0.2, s.w * 0.72, 0.25, 0.8, '#a85a50', '#e0bd7c');
    },
  },
  寝室: {
    wall: { color: '#cdcbe0', pattern: 'star', panel: '#f1ecea' }, trim: '#f6f0ec', floor: (f) => f.boards('#c4a184', 44),
    furnish(a, s, fl, season, right, wide) {
      const { floor: f } = s;
      const bw = wide ? 330 : 270;
      const x = wide ? 40 : 14;
      if (wide) { picture(a, 120, 40, 64, 52, 0); picture(a, 200, 32, 50, 62, 3); }
      const wx = wide ? 482 : 226;
      const ww = wide ? 190 : 150;
      windowPane(a, wx, 42, ww, f * 0.66 - 64, { season, cols: wide ? 3 : 2, curtain: '#a7a5cc' });
      fl.sun(wx, ww, 250, season, wide ? 3 : 2);
      if (!wide) picture(a, 62, 60, 60, 52, 0);
      bed(a, x, f + 14, bw);
      const nx = x + bw + 14;
      cabinet(a, nx, f + 6, 56, 48, 1, 2, '#c49a6c'); tableLamp(a, nx + 28, f - 45);
      if (wide) {
        cabinet(a, 500, f + 6, 156, 56, 3, 2, '#d8c3a0'); vase(a, 540, f - 53, '#e3c49a', '#b9a5d6'); a.ball('#efb6b0', 610, f - 61, 8);
        wardrobe(a, right - 200, f + 5, 128, f - 42);
        plant(a, right - 36, f + 10, 'rubber', 0.95, '#efe4cd');
      } else plant(a, right - 34, f + 10, 'snake', 1.05, '#efe4cd');
      fl.roundRug(s.w * 0.5, 0.55, Math.min(230, s.w * 0.33), ['#a7a5cc', '#f7f1ea', '#e6c4bd']);
    },
  },
};

function sign(a: Art, text: string, x: number, y: number, w: number): void {
  a.path(`M${x - w * 0.32} ${y - 8}V${y}M${x + w * 0.32} ${y - 8}V${y}`, null, '#8a6d50', 1.4);
  a.cast(x - w / 2, y, w, 20, 0.35, 3);
  a.wood('#e9cd9f', x - w / 2, y, w, 20, 5, false);
  a.text(text, x, y + 14.5, 12.5, '#51382c');
}
function door(a: Art, d: Door, label: string, color: string): void {
  const { x, y, w, h } = d;
  a.cast(x - 8, y - 8, w + 16, h + 6, 0.3, 5);
  a.box('#f8f0e1', x - 8, y - 8, w + 16, h + 9, [4, 4, 0, 0], 0.06);
  a.path(`M${x - 4} ${y + h}V${y - 4}h${w + 8}V${y + h}`, null, '#cdbda2', 1);
  a.wood(color, x, y, w, h, [2, 2, 0, 0]);
  const pane = (px: number, py: number, pw: number, ph: number) => {
    a.rect(fade(tone(color, -0.4), 0.22), px, py, pw, ph);
    a.path(`M${px} ${py + ph}V${py}h${pw}`, null, fade(tone(color, -0.6), 0.6), 1.5);
    a.path(`M${px + pw} ${py}v${ph}h${-pw}`, null, fade(tone(color, 0.6), 0.6), 1.5);
  };
  // すりガラスの小窓
  const gx = x + w / 2;
  const glass = `M${gx - 18} ${y + h * 0.36}V${y + 28}a18 17 0 0 1 36 0V${y + h * 0.36}Z`;
  a.path(glass, a.ramp(gx - 18, y, gx + 18, y + h * 0.36, '#fff3cd', '#f7dfa4', '#fdf0cb'), tone(color, -0.5), 2);
  a.path(`M${gx} ${y + 12}V${y + h * 0.36}M${gx - 18} ${y + h * 0.24}h36`, null, tone(color, -0.2), 2.4);
  pane(x + 10, y + h * 0.43, w - 20, h * 0.19);
  a.ball('#e2bb62', x + w - 10, y + h * 0.55, 4);
  // 猫用の出入り口
  const low = y + h;
  a.path(`M${gx - 19} ${low}V${low - 24}a19 18 0 0 1 38 0V${low}Z`, '#e9cd9f', '#94703f', 1.3);
  a.path(`M${gx - 14.5} ${low}V${low - 23}a14.5 14 0 0 1 29 0V${low}Z`, a.ramp(0, low - 38, 0, low, '#4a3436', '#80615a'), '#5e4540', 1);
  a.paw(gx, low - 41 + 18, 6, 'rgba(255,236,196,.5)');
  a.rect(a.ramp(0, low - 5, 0, low, 'rgba(50,30,34,0)', 'rgba(50,30,34,.3)'), x, low - 5, w, 5);
  sign(a, label, gx, y - 33, 74);
}
function mat(a: Art, x: number, y: number): void {
  a.soft(x, y + 6, 56, 12, 0.3);
  const d = `M${x - 40} ${y}h80l7 15h-94Z`;
  a.path(d, a.ramp(0, y, 0, y + 15, '#bb8f63', '#cfa678'), '#7f5c3c', 1.2);
  a.path(`M${x - 38} ${y + 3}h76l4 9h-84Z`, null, '#f1dcb4', 1.2);
}

function corridor(a: Art, s: Size, place: number, doors: Door[]): void {
  const { w, floor: f } = s;
  const fl = new Floor(a, s);
  wall(a, s, { color: '#dfd6bd', pattern: 'stripe', panel: '#83a39b' });
  trims(a, s, '#f3ead8');
  fl.boards('#c79b70', 40);
  fl.light();
  // 端から端まで続く敷物
  const c = '#a9584f';
  const band = (z0: number, z1: number, color: string) => { const [y0, y1] = [fl.at(0, z0)[1], fl.at(0, z1)[1]]; a.rect(a.ramp(0, y0, 0, y1, tone(color, -0.04), tone(color, 0.07)), 0, y0, w, y1 - y0); return [y0, y1]; };
  const [r0, r1] = [0.27, 0.8];
  const [top, low] = [fl.at(0, r0)[1], fl.at(0, r1)[1]];
  a.blur(`M-40 ${top}H${w + 40}V${low + 5}H-40Z`, 'rgba(74,47,51,.4)', 9);
  band(r0, r1, c); band(r0 + 0.025, r0 + 0.04, '#e3c07f'); band(r1 - 0.04, r1 - 0.025, '#e3c07f'); band(r0 + 0.1, r1 - 0.1, tone(c, -0.1));
  band(r0 + 0.1, r0 + 0.108, '#e3c07f'); band(r1 - 0.108, r1 - 0.1, '#e3c07f');
  const rows = Math.max(1, Math.round((low - top) / 95) - 1);
  for (let u = 0; u < w; u += 42) {
    for (const z of [r0 + 0.07, r1 - 0.07]) { const [x, y] = fl.at(u + 21, z); a.path(`M${x - 8} ${y}l8 -4l8 4l-8 4Z`, '#ecd3a0'); }
    for (let r = 0; r < rows; r++) {
      if ((u / 42 + r) % 2) continue;
      const [x, y] = fl.at(u + 21, r0 + 0.1 + ((r1 - r0 - 0.2) * (r + 0.5)) / rows);
      a.path(`M${x - 24} ${y}l24 -12l24 12l-24 12Z`, tone(c, 0.12), '#e3c07f', 1.3);
      a.paw(x, y, 6, '#ecd3a0');
    }
  }
  let weave = '';
  for (let y = top; y < low; y += 4) weave += `M0 ${y}h${w}`;
  a.path(weave, null, 'rgba(255,240,215,.1)', 1);

  // ドアの間の壁灯
  for (let i = 0; i < PER_FLOOR; i++) {
    const x = w * (0.205 + i * 0.19);
    const y = f * 0.36;
    if (doors.some((d) => d.to < 0 && d.x + d.w > x - 22)) continue; // 階段の枠に重なる
    a.soft(x, y, 62, 74, 0.6, '#ffe9ae');
    a.path(`M${x} ${y + 24}v-14`, null, '#b18a4c', 3);
    a.path(`M${x - 11} ${y + 10}L${x - 7} ${y - 13}H${x + 7}L${x + 11} ${y + 10}Z`, a.ramp(x - 11, 0, x + 11, 0, '#f1d295', '#fff7dc', '#eecb88'), '#b18a4c', 1.1);
  }
  const taken = new Set(doors.map((d) => d.to));
  for (let i = 0; i < PER_FLOOR; i++) { // まだ部屋のない場所
    if (taken.has(floorOf(place) * PER_FLOOR + i)) continue;
    const x = w * (0.3 + i * 0.19);
    picture(a, x - 30, f * 0.22, 60, 50, i);
    if (i % 2) plant(a, x, f + 10, 'rubber', 0.72, '#8fb3ae'); else { sideTable(a, x - 24, f + 8, 48, 40); vase(a, x, f - 32, '#e3c49a', '#ec9d9f'); }
  }
  if (!doors.some((d) => d.to < 0)) { picture(a, w * 0.1 - 24, f * 0.2, 48, 56, 0); plant(a, w * 0.1, f + 10, 'palm', w > 800 ? 0.95 : 0.7, '#efe4cd'); }
  for (const d of doors) {
    if (d.to >= 0) { door(a, d, roomName(d.to), ['#5f8f8a', '#b9786a', '#7f8fb0', '#8d9a66'][d.to % PER_FLOOR]); mat(a, d.x + d.w / 2, f + 6); continue; }
    stairs(a, d, floorOf(d.to) + 1, floorOf(d.to) > floorOf(place));
  }
}
function stairs(a: Art, d: Door, to: number, up: boolean): void {
  const { x, y, w, h } = d;
  a.cast(x - 5, y - 5, w + 10, h + 8, 0.3, 4);
  a.box('#f8f0e1', x - 5, y - 5, w + 10, h + 8, 3, 0.06);
  a.rect(a.ramp(0, y, 0, y + h, up ? '#f6dfae' : '#5f4a48', up ? '#c9a988' : '#8a6d62'), x, y, w, h);
  a.clip(`M${x} ${y}h${w}v${h}h${-w}Z`, () => {
    const n = 6;
    const rise = Math.min(h - 14, w * 1.1);
    for (let i = 0; i < n; i++) {
      const k = up ? i : n - 1 - i;
      const sh = (rise * (k + 1)) / n;
      const sx = x + (w * i) / n;
      a.rect(a.ramp(0, y + h - sh, 0, y + h, '#fbf3e3', '#d8c8ae'), sx, y + h - sh, w / n + 0.5, sh);
      a.wood('#b07c50', sx - 1, y + h - sh - 3, w / n + 2, 4.5, 1, false);
    }
    const [y0, y1] = up ? [h - 40, h - rise - 34] : [h - rise - 34, h - 40];
    for (let i = 0; i <= n; i++) { const t = i / n; const ry = y + y0 + (y1 - y0) * t; a.path(`M${x + w * t} ${ry}v30`, null, '#fbf3e3', 2.4); }
    a.path(`M${x} ${y + y0}L${x + w} ${y + y1}`, null, '#7d5338', 3.4);
  });
  a.path(`M${x} ${y}h${w}v${h}h${-w}Z`, null, '#a48f73', 1.2);
  const m = w < 70 ? 2 : 7;
  a.wood('#e9cd9f', x + m, y + 5, w - m * 2, 19, 5, false);
  a.text(`${L(`${to}階へ`, `Fl. ${to} `)}${up ? '▲' : '▼'}`, x + w / 2, y + 19, 12, '#51382c');
}

/** 動かない背景を描き、猫が乗れる場所を返す。大きさか季節が変わるまで使い回せる */
export function drawPlace(g: Ctx, s: Size, place: number, rooms: number, season: Season): Perch[] {
  const a = new Art(g, new Rng((place + 77) * 7919));
  const doors = doorsOf(place, rooms, s);
  if (place < 0) corridor(a, s, place, doors);
  else {
    const o = ROOMS[themeOf(place)];
    const right = s.w * 0.9 - 62;
    const fl = new Floor(a, s);
    wall(a, s, o.wall);
    trims(a, s, o.trim);
    o.floor(fl);
    fl.light();
    o.furnish(a, s, fl, season, right, right > 700);
    const tray = trayOf(place, s)!;
    litterTray(a, tray.x, tray.y, tray.k, TRAYS[themeOf(place)], themeOf(place) === '和室');
    const dish = dishesOf(place, s)!;
    dishes(a, dish.x, dish.y, dish.k, dish.gap, ...DISHES[themeOf(place)]);
    for (const d of doors) { door(a, d, L('廊下へ', 'Hallway'), '#5f8f8a'); mat(a, d.x + d.w / 2, s.floor + 6); }
  }
  // 画面の端をわずかに落として、奥行きを出す
  const v = g.createRadialGradient(s.w / 2, s.h * 0.48, Math.min(s.w, s.h) * 0.45, s.w / 2, s.h * 0.48, Math.hypot(s.w, s.h) * 0.56);
  v.addColorStop(0, 'rgba(74,47,60,0)'); v.addColorStop(1, 'rgba(74,47,60,.11)');
  a.rect(v, 0, 0, s.w, s.h);
  return a.perches;
}
