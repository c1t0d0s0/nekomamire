import { L } from '../i18n';
import type { Look, Pigment, Tabby } from '../genetics/phenotype';
import { Rng } from '../rng';

/** 体の向きごとの模様。nape は顔を伏せて手前に来た後頭部、hood は後ろ姿で背中の向こうにある後頭部。胴(または頭)が (-1,-1) から (1,1) に収まる座標で描き、外側は足先まで続ける */
export type Layout = 'head' | 'side' | 'curl' | 'front' | 'belly' | 'back' | 'nape' | 'hood';
const SIZE: Record<Layout, [number, number]> = {
  head: [200, 160], side: [240, 128], curl: [190, 120], front: [150, 132], belly: [240, 128],
  back: [130, 116], nape: [150, 120], hood: [150, 120],
};
/** 模様を描いておく範囲。胴の何倍までか */
export const REACH: Record<Layout, [number, number]> = {
  head: [1.25, 1.25], side: [1.9, 2.1], curl: [1.5, 1.5], front: [1.9, 1.5], belly: [1.9, 2.1],
  back: [1.9, 1.5], nape: [1.25, 1.25], hood: [1.25, 1.25],
};
/** 後ろ姿の後頭部(hood)の場所を、背中(back)の座標へ写す。首で模様がつながるようにする */
const onBack = (x: number, y: number): [number, number] => [x * 1.18, y * 0.8 - 1.22];

export const WHITE = '#fffefb';
const SOLID: Record<Pigment, string> = {
  black: '#45403f', blue: '#8f9aa8', chocolate: '#70482f', lilac: '#b39f9b', cinnamon: '#ab6a40', fawn: '#d0b39c',
};
/** [地色, 縞, 口元や腹の明るい色] */
type Tones = [string, string, string];
const TABBY: Record<Pigment, Tones> = {
  black: ['#b0916c', '#54443a', '#dfcaa9'], blue: ['#c3c5c4', '#8591a1', '#e2e2de'],
  chocolate: ['#cda57d', '#7a5034', '#ecd6bb'], lilac: ['#dccbbe', '#b09791', '#efe5dc'],
  cinnamon: ['#e2b88e', '#ad6b41', '#f4dfc6'], fawn: ['#ecdaca', '#cdab92', '#f7ede2'],
};
const SILVER: Record<Pigment, Tones> = {
  black: ['#cdd2d6', '#50535a', '#eef0f1'], blue: ['#e0e5ea', '#9aa7b6', '#f3f5f7'],
  chocolate: ['#e5ddd6', '#835d47', '#f5f0ec'], lilac: ['#ece6e4', '#b6a29f', '#f7f4f3'],
  cinnamon: ['#efe4da', '#b97d57', '#f9f3ee'], fawn: ['#f3ebe4', '#d3b7a3', '#faf6f2'],
};
const ORANGE: Tones = ['#f2ab5c', '#d67c30', '#fbdcae'];
const CREAM: Tones = ['#f7dcb2', '#e6bd87', '#fdf0d8'];
const CAMEO: Tones = ['#fae5cd', '#eda766', '#fdf4e8'];
const CAMEO_CREAM: Tones = ['#fbf0df', '#ecd0a5', '#fef8ef'];
const POINT_BODY = '#f5ebdd';

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function noise(seed: number) {
  const at = (x: number, y: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  return (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [smooth(0, 1, x - i), smooth(0, 1, y - j)];
    return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v);
  };
}

function mix(a: string, b: string, t: number): string {
  const p = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(lerp(p(a, i), p(b, i), t)).toString(16).padStart(2, '0')).join('')}`;
}
export function luminance(hex: string): number {
  const p = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
  return 0.3 * p(1) + 0.59 * p(3) + 0.11 * p(5);
}

type Ctx = CanvasRenderingContext2D;
function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** 目の色。[暗い毛の上の色, 明るい毛の上の色] */
export const EYES = {
  green: ['#93c05a', '#4c8428'], hazel: ['#c9c456', '#85801c'], gold: ['#f0bd3c', '#b07d06'],
  amber: ['#eb9a35', '#b8620c'], copper: ['#d9773a', '#8f3d12'], blue: ['#66b1e6', '#2b7cc0'],
} as const;
export type EyeColor = keyof typeof EYES;
export const EYE_NAMES: Record<EyeColor, string> = { green: L('緑', 'Green'), hazel: L('ヘーゼル', 'Hazel'), gold: L('金', 'Gold'), amber: L('こはく', 'Amber'), copper: L('銅', 'Copper'), blue: L('青', 'Blue') };
/** 虹彩の色素が少ない順 */
export const IRIS: EyeColor[] = ['green', 'hazel', 'gold', 'amber', 'copper'];

/** 左右の目の色。青い目やオッドアイになりやすさは遺伝し、実際になるかは猫ごとに決まる。割合はおおまかな値 */
export function eyesOf(look: Look, seed: number): [EyeColor, EyeColor] {
  const plain = IRIS[look.iris];
  if (look.point) return ['blue', 'blue'];
  const chances: [blue: number, odd: number][] = [[0, 0]];
  if (look.dominantWhite) chances.push([0.35, 0.15]);
  else if (look.white) chances.push(look.white === 2 ? [0.01, 0.03] : [0, 0.003]);
  if (look.blueEyed) chances.push([0.55, 0.35]);
  const [blue, odd] = chances.reduce((a, b) => (b[0] + b[1] > a[0] + a[1] ? b : a));
  const r = new Rng(seed ^ 0x3b9ac9f1);
  const n = r.next();
  if (n < blue) return ['blue', 'blue'];
  if (n < blue + odd) return r.chance(0.5) ? ['blue', plain] : [plain, 'blue'];
  return [plain, plain];
}

/** 色素のない肌(薄い順)と、毛の色素が出た肌 */
const PINK = ['#f8c6be', '#ec9d97', '#d47d75'];
const PINK_NAMES = [L('淡いピンク', 'Light pink'), L('ピンク', 'Pink'), L('濃いピンク', 'Deep pink')];
const BARE: Record<Pigment, [color: string, name: string]> = {
  black: ['#77676a', L('黒', 'Black')], blue: ['#626c7c', L('グレー', 'Gray')], chocolate: ['#a87562', L('チョコ', 'Chocolate')],
  lilac: ['#ad8c97', L('ラベンダー', 'Lavender')], cinnamon: ['#b06c54', L('シナモン', 'Cinnamon')], fawn: ['#c8998a', L('フォーン', 'Fawn')],
};

/** 白の入り方。遺伝子型では決まらない個体差で、猫ごとに変わらない */
export type Marking = 'none' | 'socks' | 'mitted' | 'low' | 'patched' | 'van' | 'high';
export const MARKING_NAMES: Record<Marking, string> = {
  none: L('なし', 'None'), socks: L('靴下', 'Socks'), mitted: L('靴下と胸元の白', 'Socks and chest'), low: L('足とお腹が白い', 'White legs and belly'), patched: L('ブチ', 'Patches'), van: L('頭としっぽだけに色', 'Color on head and tail only'), high: L('背中に色が残る', 'Color on the back'),
};
/** 白斑の少なさ・多さごとの柄と、出る割合(おおまかな値) */
const MARKINGS: Record<0 | 1 | 2, [Marking, number][]> = {
  0: [['none', 1]],
  1: [['socks', 0.3], ['mitted', 0.25], ['low', 0.45]],
  2: [['patched', 0.45], ['van', 0.15], ['high', 0.4]],
};
export function markingOf(look: Look, seed: number, wish?: Marking): Marking {
  if (look.dominantWhite) return 'none';
  const list = MARKINGS[look.white];
  if (list.some(([m]) => m === wish)) return wish!;
  let n = new Rng(seed ^ 0x51ab7e).next();
  return list.find(([, p]) => (n -= p) < 0)?.[0] ?? list[list.length - 1][0];
}
/** 確認用に目の色を指定する。odd はオッドアイ */
export type EyeWish = EyeColor | 'auto' | 'odd';
/** ブチの斑点。中心と大きさ */
type Spot = [x: number, y: number, r: number];
/** 縦横の見た目の比。斑点を丸く保つ */
const ASPECT: Record<Layout, number> = { head: 1.25, side: 2.05, curl: 1.6, front: 0.92, belly: 2.05, back: 0.92, nape: 1.25, hood: 1.25 };

/** 1 匹ぶんの毛皮。模様は種から決まるので、いつ描いても同じになる */
export class Skin {
  readonly eyes: [EyeColor, EyeColor];
  readonly tail: string[] = [];
  readonly ears: [string, string];
  /** 耳の内側 */
  readonly inner: [string, string];
  readonly nose: string;
  readonly noseName: string;
  /** 足ごとの肉球の色。大きな肉球 1 つと指 4 つ */
  readonly pads: string[][];
  readonly padName: string;
  /** 目やヒゲを明るい線で描くほど暗いか。左右で色の違う顔もあるので別々に持つ */
  readonly darkEyes: [boolean, boolean];
  readonly darkCheeks: [boolean, boolean];
  readonly darkMuzzle: boolean;
  readonly outline: string;
  /** 模様の範囲の外を塗る色 */
  readonly base: string;
  readonly marking: Marking;
  /** 足先の白い部分が足の長さに占める割合。胴の模様に任せる柄では 0 */
  readonly sock: number;
  private spots: Partial<Record<Layout, Spot[]>> = {};
  /** 縞が出る毛色か */
  readonly striped: boolean;
  private cache = new Map<string, HTMLCanvasElement>();
  private patch: (x: number, y: number) => number;
  private wobble: (x: number, y: number) => number;
  private amount: number;
  private tilt: number;

  constructor(readonly look: Look, readonly seed: number, eye: EyeWish = 'auto', wish?: Marking) {
    this.marking = markingOf(look, seed, wish);
    this.striped = !look.dominantWhite && look.tabby !== 'ticked' && (look.agouti || look.orange !== 'none');
    // 目の色など、ほかの個体差を変えないよう別の乱数を使う
    const m = new Rng(seed ^ 0x2c1b3c6d);
    this.sock = this.marking === 'socks' || this.marking === 'mitted' ? m.range(0.42, 0.62) : this.marking === 'patched' || this.marking === 'van' ? 0.75 : 0;
    if (this.marking === 'patched' || this.marking === 'van') this.spots = scatter(m, this.marking === 'van');
    const r = new Rng(seed ^ 0x9e3779b9);
    this.patch = noise(r.int(1 << 30));
    this.wobble = noise(r.int(1 << 30));
    this.amount = look.dominantWhite ? 2 : [0, r.range(0.14, 0.46), r.range(0.56, 0.95)][look.white];
    this.tilt = r.range(-0.22, 0.22);

    r.next(); r.next(); // 目の色を個体差で決めていた頃の名残。模様を変えないために引く
    this.eyes = eye === 'auto' ? eyesOf(look, seed) : eye === 'odd' ? ['blue', look.point ? 'gold' : IRIS[look.iris]] : [eye, eye];

    const sample = (layout: Layout, x: number, y: number, striped = false) => {
      if (this.white(layout, x, y) > 0.5) return WHITE;
      const orange = this.isOrange(layout, x, y);
      return this.flat(orange, striped);
    };
    this.ears = [sample('head', -0.72, -1.05), sample('head', 0.72, -1.05)];
    const whiteTip = look.white > 0 && r.chance(0.35 + this.amount * 0.4);
    const ringed = look.tabby !== 'ticked';
    for (let i = 0; i < 12; i++) {
      const orange = look.orange === 'full' || (look.orange === 'mosaic' && this.patch(i * 0.42 + 40, 7) > 0.5);
      const stripe = i >= 10 || (ringed && i % 3 === 1);
      this.tail.push(look.dominantWhite || (whiteTip && i > 8) ? WHITE : this.smoky && !orange ? mix(this.flat(false, false), this.undercoat, Math.max(0, 0.6 - i * 0.075)) : this.flat(orange, stripe));
    }
    const dark = (x: number, y: number) => luminance(sample('head', x, y)) < 0.4;
    const muzzle = sample('head', 0, 0.42);
    const mask = look.point && luminance(this.flat(this.isOrange('head', 0, 0), false)) < 0.4;
    this.darkEyes = look.point ? [mask, mask] : [dark(-0.42, 0.05), dark(0.42, 0.05)];
    this.darkCheeks = look.point ? [false, false] : [dark(-0.82, 0.45), dark(0.82, 0.45)];
    this.darkMuzzle = luminance(muzzle) < 0.4;

    // 肌の色。白い毛と茶色の毛の下は色素がなくピンク、黒系の毛の下には毛と同じ色素が出る
    const pink = PINK[look.tone];
    const [bare, bareName] = BARE[look.pigment];
    const pigmented = look.tone === 2 ? mix(bare, '#2e2628', 0.14) : mix(bare, pink, look.tone ? 0.08 : 0.26);
    const plainAt = (x: number, y: number) => this.white('head', x, y) > 0.5 || this.isOrange('head', x, y);
    const ear = (x: number) => (plainAt(x, -1.05) ? mix(pink, '#ffffff', 0.12) : mix(pink, pigmented, 0.4));
    this.inner = [ear(-0.72), ear(0.72)];
    const brick = look.agouti && !look.point; // 縞のある猫の鼻は、れんが色
    [this.nose, this.noseName] = plainAt(0, 0.42) ? [pink, PINK_NAMES[look.tone]]
      : brick ? [mix(pigmented, PINK[2], 0.65), L('れんが色', 'Brick red')] : [pigmented, bareName];
    const p = new Rng(seed ^ 0x7f4a7c15);
    const allPink = look.dominantWhite || look.white > 0 || look.orange === 'full';
    const mottled = !allPink && look.orange === 'mosaic';
    this.pads = [0, 1, 2, 3].map(() => [0, 1, 2, 3, 4].map(() => (allPink || (mottled && p.chance(0.5)) ? pink : pigmented)));
    this.padName = allPink ? PINK_NAMES[look.tone] : mottled ? L(`ピンクと${bareName}のまだら`, `Pink and ${bareName.toLowerCase()} mix`) : bareName;
    const deep = !look.dominantWhite && !look.point && look.orange === 'none' && !look.agouti && look.pigment === 'black';
    this.base = look.dominantWhite || (look.white && this.marking !== 'socks' && this.marking !== 'mitted') ? WHITE : look.point ? POINT_BODY : this.flat(look.orange === 'full', false);
    this.outline = deep ? '#2b2726' : '#62504a';
  }

  private isOrange(layout: Layout, x: number, y: number): boolean {
    return this.look.orange === 'full' || (this.look.orange === 'mosaic' && this.orangeAt(layout, x, y) > 0.5);
  }
  private tones(orange: boolean): Tones {
    const l = this.look;
    if (orange) return l.silver ? (l.dilute ? CAMEO_CREAM : CAMEO) : l.dilute ? CREAM : ORANGE;
    if (l.agouti) return (l.silver ? SILVER : TABBY)[l.pigment];
    const s = SOLID[l.pigment];
    return [s, s, s];
  }
  /** 耳としっぽの色(ポイントでは濃くなる場所) */
  private flat(orange: boolean, stripe: boolean): string {
    const [ground, dark] = this.tones(orange);
    if (this.look.point) return mix(dark, POINT_BODY, stripe ? 0 : this.look.agouti || orange ? 0.25 : 0.08);
    return stripe ? dark : ground;
  }

  /** 三毛は大きなまだら、サビは細かいまだら */
  private orangeAt(layout: Layout, x: number, y: number): number { return smooth(0.48, 0.52, this.patches(layout, x, y)); }
  private patches(layout: Layout, x: number, y: number): number {
    if (layout === 'hood') return lerp(this.patches('nape', x, y), this.patches('back', ...onBack(x, y)), smooth(-0.2, 0.5, y));
    const calico = this.look.white > 0;
    const f = calico ? 1.35 : 2.5;
    const o = layout.length * 9.7;
    let n = this.patch(x * f + o, y * f + o);
    if (!calico) n = n * 0.6 + this.patch(x * 6.5 + o, y * 6.5 + 50) * 0.4;
    // 顔は左右で色が分かれやすくする。後頭部もそれに続く
    if (layout === 'head' || layout === 'nape') n = n * 0.65 + 0.175 + (this.tilt > 0 ? x : -x) * 0.2;
    return n;
  }

  /** 白斑は腹・足先・あごから背中へ広がる */
  private white(layout: Layout, x: number, y: number): number {
    if (this.look.dominantWhite) return 1;
    const a = this.amount;
    if (a === 0) return 0;
    // ブチは、耳のまわりの斑点と背中の斑点のどちらかがあれば色が付く
    if (layout === 'hood') return Math.min(this.spots.head ? this.white('nape', x, y) : 1, this.white('back', ...onBack(x, y)));
    const n = (this.wobble(x * 2.2 + layout.length * 5, y * 2.2) - 0.5) * 0.36;
    if (this.spots.head) {
      let near = 9;
      for (const [sx, sy, r] of this.spots[layout === 'nape' ? 'head' : layout] ?? []) near = Math.min(near, Math.hypot((x - sx) * ASPECT[layout], y - sy) / r);
      return smooth(0.97, 1.03, near + n * 0.9);
    }
    if (this.sock) {
      if (this.marking === 'socks' || layout === 'back' || layout === 'nape') return 0; // 足先は体を描くときに塗る
      // 胸元とあごの白
      const bib = { head: [0, 1, 0.5], side: [0.95, 0.75, 0.75], front: [0, -0.3, 0.42], belly: [0.85, 0, 0.6], curl: [1, 0.8, 0.5] }[layout as 'head'];
      return 1 - smooth(0.96, 1.04, Math.hypot((x - bib[0]) * ASPECT[layout], (y - bib[1]) * (layout === 'front' ? 0.75 : 1)) / bib[2] + n * 0.5);
    }
    let v: number;
    switch (layout) {
      case 'head': {
        const apex = lerp(0.75, -1.35, Math.pow(a, 0.85));
        v = y - apex - Math.abs(x - this.tilt * 0.6) * lerp(1.0, 1.75, a) + n * 0.6;
        break;
      }
      case 'side': v = y - lerp(1.0, -1.05, a) + smooth(0.5, 1, x) * 0.55 + smooth(1.15, 1.5, Math.abs(x)) * smooth(-0.3, 0.3, y) + n; break;
      case 'curl': v = y - lerp(1.05, -0.95, a) + n; break;
      case 'front': v = 0.34 + a * 0.75 - Math.abs(x) * lerp(1.1, 0.55, a) + smooth(0.6, 1, y) * 0.4 + n * 0.6; break;
      case 'back': v = y - lerp(1.2, -0.7, a) + Math.abs(x) * 0.25 + n; break;
      case 'nape': v = y - lerp(1.7, -0.1, a) + n; break;
      default: return 0; // hood は上で決めている
      case 'belly': v = a * 1.3 + 0.25 - Math.min(1, Math.abs(y)) * (y < 0 ? 0.25 : 0.85) + smooth(1.1, 1.7, -y) * 0.9 + n; break;
    }
    return smooth(-0.02, 0.02, v);
  }

  /** 体の模様の (x, y) の場所にある、足の縞の色。縞の出ない毛なら null */
  band(layout: Layout, x: number, y: number): string | null {
    if (!this.striped || this.white(layout, x, y) > 0.5) return null;
    const orange = this.isOrange(layout, x, y);
    if (!orange && !this.look.agouti) return null;
    const dark = this.tones(orange)[1];
    return this.look.point ? mix(POINT_BODY, dark, this.pointAt(layout, x, y)) : dark;
  }

  /** 毛先だけに色が付き、根元の銀色がのぞく毛(スモーク)か */
  private get smoky(): boolean { return this.look.silver && !this.look.agouti && !this.look.point && this.look.orange !== 'full' && !this.look.dominantWhite; }
  private get undercoat(): string { return mix(SOLID[this.look.pigment], '#eef0f1', 0.78); }
  /** 根元の銀色が見える量。胸の飾り毛、ほお、脇腹、お腹に多く、顔・背中・足先は濃いまま残る */
  private smokeAt(layout: Layout, x: number, y: number): number {
    const hair = (this.wobble(x * 11 + 7, y * 2.4) - 0.5) * 0.7; // 毛の流れに沿った、縦のほつれ
    switch (layout) {
      case 'head': return 0.72 * smooth(0.45, 1.1, Math.abs(x) * 0.75 + y * 0.55 + hair);
      case 'front': return 0.92 * (1 - smooth(0.3, 0.95, Math.abs(x) + hair * 0.7)) * smooth(-1.05, -0.6, y) * (1 - smooth(0.3, 0.8, y));
      case 'side': return 0.85 * smooth(-0.35, 0.65, y + hair) * (1 - smooth(0.85, 1.25, y));
      case 'curl': return 0.8 * smooth(-0.3, 0.75, y + hair);
      case 'belly': return 0.92 * (1 - smooth(0.45, 1, Math.hypot(x * 0.8, y) + hair * 0.6));
      case 'back': return 0.75 * smooth(0.35, 0.95, Math.abs(x) + hair) * (1 - smooth(0.75, 1.05, y));
      case 'nape': return 0.6 * smooth(0.4, 1, y + hair);
      case 'hood': return this.smokeAt('back', ...onBack(x, y)) * smooth(-0.2, 0.5, y);
    }
  }

  /** ポイントの濃さ */
  private pointAt(layout: Layout, x: number, y: number): number {
    if (layout === 'head') return Math.max(0.1, 0.95 * (1 - smooth(0.35, 0.95, Math.hypot(x * 1.1, (y - 0.2) * 1.05))));
    // 足先だけが濃くなる
    if (layout === 'side') return Math.max(0.1, 0.95 * Math.max(smooth(0.9, 1.6, y), smooth(1.05, 1.5, Math.abs(x)) * smooth(-0.2, 0.3, y)));
    if (layout === 'front') return Math.max(0.1, 0.9 * smooth(0.5, 0.95, y) * (1 - smooth(0.45, 0.7, Math.abs(x))));
    if (layout === 'belly') return Math.max(0.1, 0.95 * smooth(1.0, 1.7, -y));
    if (layout === 'back') return Math.max(0.1, 0.9 * smooth(0.7, 1.05, y));
    return 0.1;
  }

  /** 用意できていない部位を 1 つ描く。すべて済んでいれば false */
  warm(): boolean {
    const next = (Object.keys(SIZE) as Layout[]).find((l) => !this.cache.has(l));
    if (next) this.texture(next);
    return next !== undefined;
  }
  pending(): boolean { return Object.keys(SIZE).some((l) => !this.cache.has(l)); }

  /** bare は縞を除いた毛皮。体の前に出した足に使う */
  texture(layout: Layout, bare = false): HTMLCanvasElement {
    const key = bare && this.striped ? `${layout} bare` : layout;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const [w, h] = SIZE[layout];
    const [out, ctx] = canvas(w, h);
    const coat = (orange: boolean) => {
      const [c, g] = canvas(w, h);
      this.paint(g, layout, orange, w, h, key !== layout);
      return c;
    };
    if (this.look.dominantWhite) {
      ctx.fillStyle = WHITE;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.drawImage(coat(this.look.orange === 'full'), 0, 0);
      if (this.smoky) {
        const [silver, b] = canvas(w, h);
        b.fillStyle = this.undercoat;
        b.fillRect(0, 0, w, h);
        ctx.drawImage(this.masked(layout, silver, (x, y) => this.smokeAt(layout, x, y)), 0, 0);
      }
      if (this.look.orange === 'mosaic') {
        ctx.drawImage(this.masked(layout, coat(true), (x, y) => this.orangeAt(layout, x, y)), 0, 0);
      }
      if (this.look.point) {
        const [body, b] = canvas(w, h);
        b.fillStyle = POINT_BODY;
        b.fillRect(0, 0, w, h);
        ctx.drawImage(this.masked(layout, body, (x, y) => 1 - this.pointAt(layout, x, y)), 0, 0);
      }
      if (this.look.white) {
        const [body, b] = canvas(w, h);
        b.fillStyle = WHITE;
        b.fillRect(0, 0, w, h);
        ctx.drawImage(this.masked(layout, body, (x, y) => this.white(layout, x, y)), 0, 0);
      }
    }
    if (layout === 'head' || layout === 'nape') this.masked(layout, out, (x, y) => 1 - smooth(1.01, 1.13, Math.hypot(x, y)));
    if (layout === 'hood') this.masked(layout, out, (x, y) => (1 - smooth(1.01, 1.13, Math.hypot(x, y))) * (1 - smooth(0.1, 0.7, y)));
    this.cache.set(key, out);
    return out;
  }

  private masked(layout: Layout, src: HTMLCanvasElement, alpha: (x: number, y: number) => number): HTMLCanvasElement {
    // 毛色の境目は計算が重いので、半分の細かさで求めてなめらかに拡大する
    const [w, h] = [src.width / 2, src.height / 2];
    const [ex, ey] = REACH[layout];
    const [mask, m] = canvas(w, h);
    const img = m.createImageData(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      img.data[(j * w + i) * 4 + 3] = 255 * alpha((((i + 0.5) / w) * 2 - 1) * ex, (((j + 0.5) / h) * 2 - 1) * ey);
    }
    m.putImageData(img, 0, 0);
    const ctx = src.getContext('2d')!;
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0, src.width, src.height);
    ctx.globalCompositeOperation = 'source-over';
    return src;
  }

  private paint(g: Ctx, layout: Layout, orange: boolean, w: number, h: number, bare: boolean): void {
    const [ground, dark, light] = this.tones(orange);
    g.fillStyle = ground;
    g.fillRect(0, 0, w, h);
    g.setTransform(w / 2 / REACH[layout][0], 0, 0, h / 2 / REACH[layout][1], w / 2, h / 2);
    if (light !== ground) this.lighten(g, layout, light);
    if (!bare && (orange || this.look.agouti)) stripes(g, layout, dark, light, this.look.tabby);
    g.resetTransform();
  }
  private lighten(g: Ctx, layout: Layout, light: string): void {
    g.fillStyle = light;
    const oval = (x: number, y: number, rx: number, ry: number) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
    if (layout === 'head') oval(0, 0.68, 0.44, 0.36);
    if (layout === 'side') oval(0.05, 0.9, 0.95, 0.25);
    if (layout === 'front') oval(0, 0.1, 0.42, 0.8);
    if (layout === 'belly') oval(0, 0, 0.85, 0.68);
    if (layout === 'curl') oval(0.1, 1.05, 0.8, 0.3);
  }
}

/** 白地に散らす斑点を決める。頭は耳のまわり、体は背中側に大きなものを置く */
function scatter(r: Rng, headOnly: boolean): Record<Layout, Spot[]> {
  const j = (v: number, d = 0.12) => v + r.range(-d, d);
  const both = headOnly || r.chance(0.65);
  const only = r.chance(0.5) ? 1 : -1;
  const ear = (s: number): Spot => [j(0.68 * s, 0.05), j(-0.75, 0.1), r.range(0.62, headOnly ? 0.75 : 0.95)];
  const head = both ? [ear(-1), ear(1)] : [ear(only)];
  if (headOnly) return { head, side: [], curl: [], front: [], belly: [], back: [], nape: [], hood: [] };
  const big = () => r.range(0.62, 0.9);
  const small = () => r.range(0.24, 0.4);
  return {
    head,
    side: [[j(-0.78), j(-0.45), big()], [j(0.12), j(-0.6), big()], [j(-0.35), j(0.45), small()], [j(0.55), j(0.3), small()]],
    curl: [[j(-0.75), j(-0.25), big()], [j(0), j(-0.8), big()], [j(-0.4), j(0.5), small()]],
    front: [[j(-0.95), j(0.15), r.range(0.5, 0.7)], [j(0.95), j(-0.2), r.range(0.4, 0.6)], [j(0.85), j(0.7), small()]],
    belly: [[j(-0.65), j(0.95), big()], [j(0.35), j(1), big()], [j(-0.1), j(0.1), small()]],
    back: [[j(-0.45), j(-0.35), r.range(0.55, 0.8)], [j(0.6), j(0.3), r.range(0.35, 0.5)]], nape: [], hood: [],
  };
}

/** 先の細いしま模様 */
function stroke(g: Ctx, color: string, width: number, ...p: number[]): void {
  const [x0, y0, cx, cy, x1, y1] = p;
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const [nx, ny] = [(-(y1 - y0) / len) * width, ((x1 - x0) / len) * width];
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x0 - nx / 2, y0 - ny / 2);
  g.quadraticCurveTo(cx - nx, cy - ny, x1, y1);
  g.quadraticCurveTo(cx + nx, cy + ny, x0 + nx / 2, y0 + ny / 2);
  g.fill();
}

function stripes(g: Ctx, layout: Layout, dark: string, light: string, tabby: Tabby): void {
  const ring = (x: number, y: number, rx: number, ry: number, w: number) => {
    g.strokeStyle = dark; g.lineWidth = w; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.stroke();
  };
  if (layout === 'head') {
    // 額の M 字と、目尻から頬への線はどの縞にも出る
    stroke(g, dark, 0.13, 0, -1.05, 0, -0.7, 0, -0.34);
    for (const s of [-1, 1]) {
      stroke(g, dark, 0.13, 0.27 * s, -1.05, 0.27 * s, -0.7, 0.21 * s, -0.4);
      stroke(g, dark, 0.11, 1.02 * s, 0.1, 0.84 * s, 0.1, 0.68 * s, 0.17);
      stroke(g, dark, 0.11, 1.0 * s, 0.42, 0.84 * s, 0.38, 0.66 * s, 0.4);
    }
    return;
  }
  if (layout === 'nape' || layout === 'hood') {
    // 額の縞は、後頭部まで続く
    for (const x of [-0.27, 0, 0.27]) stroke(g, dark, 0.14, x, -1.05, x * 1.1, -0.4, x * 0.9, x ? 0.25 : 0.5);
    return;
  }
  if (tabby === 'ticked') {
    // 毛 1 本ずつの色の帯は、細かな点で表す
    const r = new Rng(layout.length * 77);
    for (let i = 0; i < 130; i++) {
      g.fillStyle = i % 3 ? dark : light;
      g.globalAlpha = 0.45;
      g.beginPath();
      g.ellipse(r.range(-1, 1), r.range(-1, layout === 'belly' ? 1 : 0.55), 0.016, 0.034, 0, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
    return;
  }
  // 足の縞は、足と一緒に動くよう、体を描くときに足の骨組みに沿って描く
  const classic = tabby === 'classic';
  if (layout === 'side') {
    g.fillStyle = dark;
    g.fillRect(-1.2, -2, 2.4, 1.15);
    if (classic) {
      ring(-0.28, -0.12, 0.36, 0.48, 0.13);
      g.beginPath(); g.ellipse(-0.28, -0.12, 0.15, 0.2, 0, 0, 7); g.fill();
      stroke(g, dark, 0.2, 0.32, -1, 0.18, -0.2, 0.4, 0.55);
      stroke(g, dark, 0.2, 0.7, -1, 0.56, -0.2, 0.78, 0.5);
    } else {
      for (let i = 0; i < 6; i++) {
        const x = -0.82 + i * 0.31;
        stroke(g, dark, 0.13, x, -1, x - 0.08, -0.3, x + 0.04, i % 2 ? 0.32 : 0.56);
      }
    }
  } else if (layout === 'curl') {
    if (classic) {
      ring(-0.3, -0.28, 0.34, 0.38, 0.13);
      g.fillStyle = dark; g.beginPath(); g.ellipse(-0.3, -0.28, 0.13, 0.15, 0, 0, 7); g.fill();
    }
    // 丸まった背中に沿って放射状に並べる
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.92 + i * 0.155);
      if (classic && i > 0 && i < 5) continue;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      stroke(g, dark, 0.14, c * 1.2, s * 1.2, c * 0.8 + s * 0.05, s * 0.8 - c * 0.05, c * 0.5, s * 0.5);
    }
  } else if (layout === 'back') {
    stroke(g, dark, 0.24, 0, -1.5, 0.02, -0.3, 0, 0.75);
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
      const y = -0.75 + i * 0.36;
      stroke(g, dark, classic ? 0.18 : 0.12, 1.2 * s, y + 0.16, 0.7 * s, y - 0.02, 0.22 * s, y);
    }
  } else if (layout === 'front') {
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      const y = -0.45 + i * 0.36;
      stroke(g, dark, classic ? 0.17 : 0.11, 1.15 * s, y, 0.75 * s, y + 0.07, 0.44 * s, y + 0.02);
    }
  } else {
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
      const x = -0.75 + i * 0.3;
      stroke(g, dark, classic ? 0.13 : 0.08, x, s, x + 0.02, 0.8 * s, x, 0.6 * s);
    }
  }
}
