import type { Look, Pigment, Tabby } from '../genetics/phenotype';
import { Rng } from '../rng';

/** 体の向きごとの模様。胴(または頭)が (-1,-1) から (1,1) に収まる座標で描き、外側は足先まで続ける */
export type Layout = 'head' | 'side' | 'curl' | 'front' | 'belly';
const SIZE: Record<Layout, [number, number]> = {
  head: [200, 160], side: [240, 128], curl: [190, 120], front: [150, 132], belly: [240, 128],
};
/** 模様を描いておく範囲。胴の何倍までか */
export const REACH: Record<Layout, [number, number]> = {
  head: [1.25, 1.25], side: [1.9, 2.1], curl: [1.5, 1.5], front: [1.9, 1.5], belly: [1.9, 2.1],
};

const WHITE = '#fffefb';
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

/** 目の色。'auto' は毛色と個体差から決める */
export const EYES = { gold: '#eab53c', green: '#93b95a', copper: '#cf7f34', hazel: '#b9ad4d', blue: '#66a9d8' } as const;
export type EyeColor = keyof typeof EYES;

/** 1 匹ぶんの毛皮。模様は種から決まるので、いつ描いても同じになる */
export class Skin {
  readonly eyes: [string, string];
  readonly tail: string[] = [];
  readonly ears: [string, string];
  readonly nose: string;
  /** 閉じた目や口を明るい線で描くほど顔が暗いか */
  readonly darkFace: boolean;
  readonly darkMuzzle: boolean;
  readonly outline: string;
  /** 模様の範囲の外を塗る色 */
  readonly base: string;
  private cache = new Map<Layout, HTMLCanvasElement>();
  private patch: (x: number, y: number) => number;
  private wobble: (x: number, y: number) => number;
  private amount: number;
  private tilt: number;

  constructor(readonly look: Look, readonly seed: number, eye: EyeColor | 'auto' = 'auto') {
    const r = new Rng(seed ^ 0x9e3779b9);
    this.patch = noise(r.int(1 << 30));
    this.wobble = noise(r.int(1 << 30));
    this.amount = look.dominantWhite ? 2 : [0, r.range(0.14, 0.46), r.range(0.56, 0.95)][look.white];
    this.tilt = r.range(-0.22, 0.22);

    const auto = r.next();
    const odd = r.next();
    const plain = auto < 0.4 ? EYES.gold : auto < 0.65 ? EYES.green : auto < 0.85 ? EYES.copper : EYES.hazel;
    let pair: [string, string] = [plain, plain];
    if (look.point) pair = [EYES.blue, EYES.blue];
    else if (look.dominantWhite && odd < 0.35) pair = [EYES.blue, EYES.blue];
    else if (look.dominantWhite && odd < 0.5) pair = auto < 0.5 ? [EYES.blue, plain] : [plain, EYES.blue];
    this.eyes = eye === 'auto' ? pair : [EYES[eye], EYES[eye]];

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
      this.tail.push(look.dominantWhite || (whiteTip && i > 8) ? WHITE : this.flat(orange, stripe));
    }
    const face = sample('head', 0.3, -0.05);
    const muzzle = sample('head', 0, 0.42);
    this.darkFace = luminance(look.point ? this.flat(this.isOrange('head', 0, 0), false) : face) < 0.4;
    this.darkMuzzle = luminance(muzzle) < 0.4;
    this.nose = luminance(muzzle) > 0.62 || look.orange === 'full' ? '#ea9a94' : this.darkMuzzle ? '#8d7472' : '#b9716a';
    const deep = !look.dominantWhite && !look.point && look.orange === 'none' && !look.agouti && look.pigment === 'black';
    this.base = look.white || look.dominantWhite ? WHITE : look.point ? POINT_BODY : this.flat(look.orange === 'full', false);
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
    return l.silver ? [s, s, mix(s, '#eef0f1', 0.55)] : [s, s, s];
  }
  /** 耳としっぽの色(ポイントでは濃くなる場所) */
  private flat(orange: boolean, stripe: boolean): string {
    const [ground, dark] = this.tones(orange);
    if (this.look.point) return mix(dark, POINT_BODY, stripe ? 0 : this.look.agouti || orange ? 0.25 : 0.08);
    return stripe ? dark : ground;
  }

  /** 三毛は大きなまだら、サビは細かいまだら */
  private orangeAt(layout: Layout, x: number, y: number): number {
    const calico = this.look.white > 0;
    const f = calico ? 1.35 : 2.5;
    const o = layout.length * 9.7;
    let n = this.patch(x * f + o, y * f + o);
    if (!calico) n = n * 0.6 + this.patch(x * 6.5 + o, y * 6.5 + 50) * 0.4;
    // 顔は左右で色が分かれやすくする
    if (layout === 'head') n = n * 0.65 + 0.175 + (this.tilt > 0 ? x : -x) * 0.2;
    return smooth(0.48, 0.52, n);
  }

  /** 白斑は腹・足先・あごから背中へ広がる */
  private white(layout: Layout, x: number, y: number): number {
    if (this.look.dominantWhite) return 1;
    const a = this.amount;
    if (a === 0) return 0;
    const n = (this.wobble(x * 2.2 + layout.length * 5, y * 2.2) - 0.5) * 0.36;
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
      case 'belly': v = a * 1.3 + 0.25 - Math.min(1, Math.abs(y)) * 0.85 + smooth(1.1, 1.7, -y) * 0.9 + n; break;
    }
    return smooth(-0.02, 0.02, v);
  }

  /** ポイントの濃さ */
  private pointAt(layout: Layout, x: number, y: number): number {
    if (layout === 'head') return Math.max(0.1, 0.95 * (1 - smooth(0.35, 0.95, Math.hypot(x * 1.1, (y - 0.2) * 1.05))));
    // 足先だけが濃くなる
    if (layout === 'side') return Math.max(0.1, 0.95 * Math.max(smooth(0.9, 1.6, y), smooth(1.05, 1.5, Math.abs(x)) * smooth(-0.2, 0.3, y)));
    if (layout === 'front') return Math.max(0.1, 0.9 * smooth(0.5, 0.95, y) * (1 - smooth(0.45, 0.7, Math.abs(x))));
    if (layout === 'belly') return Math.max(0.1, 0.95 * smooth(1.0, 1.7, -y));
    return 0.1;
  }

  /** 用意できていない部位を 1 つ描く。すべて済んでいれば false */
  warm(): boolean {
    const next = (Object.keys(SIZE) as Layout[]).find((l) => !this.cache.has(l));
    if (next) this.texture(next);
    return next !== undefined;
  }
  pending(): boolean { return this.cache.size < Object.keys(SIZE).length; }

  texture(layout: Layout): HTMLCanvasElement {
    const hit = this.cache.get(layout);
    if (hit) return hit;
    const [w, h] = SIZE[layout];
    const [out, ctx] = canvas(w, h);
    const coat = (orange: boolean) => {
      const [c, g] = canvas(w, h);
      this.paint(g, layout, orange, w, h);
      return c;
    };
    if (this.look.dominantWhite) {
      ctx.fillStyle = WHITE;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.drawImage(coat(this.look.orange === 'full'), 0, 0);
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
    if (layout === 'head') this.masked(layout, out, (x, y) => 1 - smooth(1.01, 1.13, Math.hypot(x, y)));
    this.cache.set(layout, out);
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

  private paint(g: Ctx, layout: Layout, orange: boolean, w: number, h: number): void {
    const [ground, dark, light] = this.tones(orange);
    g.fillStyle = ground;
    g.fillRect(0, 0, w, h);
    g.setTransform(w / 2 / REACH[layout][0], 0, 0, h / 2 / REACH[layout][1], w / 2, h / 2);
    if (light !== ground) this.lighten(g, layout, light);
    if (orange || this.look.agouti) stripes(g, layout, dark, light, this.look.tabby);
    g.resetTransform();
  }
  private lighten(g: Ctx, layout: Layout, light: string): void {
    g.fillStyle = light;
    const oval = (x: number, y: number, rx: number, ry: number) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
    if (layout === 'head') oval(0, 0.68, 0.44, 0.36);
    if (layout === 'side') oval(0.05, 1.05, 0.95, 0.42);
    if (layout === 'front') oval(0, 0.1, 0.42, 0.8);
    if (layout === 'belly') oval(0, 0, 0.85, 0.68);
    if (layout === 'curl') oval(0.1, 1.05, 0.8, 0.3);
  }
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
  // 足の輪。胴の外にだけ描くので、見えるのは足の上だけ
  g.fillStyle = dark;
  if (layout === 'side') {
    for (const y of [1.1, 1.42]) g.fillRect(-1.3, y, 2.6, 0.15);
    for (const x of [-1.5, 1.24, 1.42]) g.fillRect(x, 0.1, 0.08, 0.9);
  }
  if (layout === 'belly') for (const y of [-1.35, -1.7]) g.fillRect(-1.3, y, 2.6, 0.15);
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
