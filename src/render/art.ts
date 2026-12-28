import type { Rng } from '../rng';

export type Ctx = CanvasRenderingContext2D;
type Fill = string | CanvasGradient;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** 明るく(k > 0)、または暗く(k < 0)する。影は紫がかった茶、光は生成り色へ寄せて、くすませない */
export function tone(hex: string, k: number): string {
  const to = k > 0 ? [255, 248, 232] : [58, 36, 46];
  return `#${rgb(hex).map((v, i) => Math.round(v + (to[i] - v) * Math.abs(k)).toString(16).padStart(2, '0')).join('')}`;
}
export const fade = (hex: string, a: number): string => `rgba(${rgb(hex).join()},${a})`;
const SHADE = '#4a2f33';

/** 猫が乗れる場所。x, y は足元の中央、w は使える幅の半分 */
export interface Perch {
  x: number; y: number; w: number;
  /** 先に乗る足場の番号 */
  via?: number;
  /** 通るだけの足場 */
  pass?: boolean;
  /** 段差がほとんどなく、歩いて乗れる */
  flat?: boolean;
  /** 重なりの順。床の猫は 0(奥)〜1(手前) */
  depth: number;
}

/** 背景を描く道具。線は素材の色を濃くした細い線にし、面には必ず明暗を付ける */
export class Art {
  /** 1 単位が何画素か。影のぼかしは変形の影響を受けないので、自分で掛ける */
  private readonly px: number;
  readonly perches: Perch[] = [];
  /** 猫が乗れる場所として登録し、番号を返す */
  perch(x: number, y: number, w: number, o: Partial<Perch> = {}): number { return this.perches.push({ x, y, w, depth: -1, ...o }) - 1; }
  constructor(readonly g: Ctx, readonly rng: Rng) { this.px = g.getTransform().a; }

  ramp(x0: number, y0: number, x1: number, y1: number, ...colors: (string | [number, string])[]): CanvasGradient {
    const r = this.g.createLinearGradient(x0, y0, x1, y1);
    colors.forEach((c, i) => (typeof c === 'string' ? r.addColorStop(i / (colors.length - 1), c) : r.addColorStop(...c)));
    return r;
  }
  path(d: string | Path2D, fill: Fill | null, edge: string | null = null, width = 1.4): void {
    const { g } = this;
    const p = typeof d === 'string' ? new Path2D(d) : d;
    if (fill) { g.fillStyle = fill; g.fill(p); }
    if (edge) { g.strokeStyle = edge; g.lineWidth = width; g.lineJoin = g.lineCap = 'round'; g.stroke(p); }
  }
  rect(fill: Fill, x: number, y: number, w: number, h: number): void { this.g.fillStyle = fill; this.g.fillRect(x, y, w, h); }
  /** 上が明るく下が暗い、角の丸い箱 */
  box(color: string, x: number, y: number, w: number, h: number, r: number | number[] = 4, depth = 0.12): void {
    const p = new Path2D();
    p.roundRect(x, y, w, h, r);
    this.path(p, this.ramp(0, y, 0, y + h, tone(color, depth), color, tone(color, -depth)), tone(color, -0.42));
  }
  oval(fill: Fill, x: number, y: number, rx: number, ry: number, edge: string | null = null, rot = 0): void {
    const p = new Path2D();
    p.ellipse(x, y, rx, ry, rot, 0, 7);
    this.path(p, fill, edge);
  }
  /** 左上から光の当たった球 */
  ball(color: string, x: number, y: number, r: number): void {
    const s = this.g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    s.addColorStop(0, tone(color, 0.5)); s.addColorStop(0.55, color); s.addColorStop(1, tone(color, -0.25));
    this.oval(s, x, y, r, r, tone(color, -0.42));
  }
  /** 中心から外へ消える楕円。影にも光にも使う */
  soft(x: number, y: number, rx: number, ry: number, a = 0.28, color = SHADE): void {
    const { g } = this;
    g.save();
    g.translate(x, y); g.scale(rx, ry);
    const s = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    s.addColorStop(0, fade(color, a)); s.addColorStop(0.5, fade(color, a * 0.6)); s.addColorStop(1, fade(color, 0));
    g.fillStyle = s; g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
  /** 輪郭をぼかして塗る。画面の外に置いた形の影だけを使う */
  blur(d: string | Path2D, color: string, size: number): void {
    const { g } = this;
    const far = 6000;
    g.save();
    // ずらす量は変形の影響を受けないので、傾けて描いているときはその向きに合わせる
    const m = g.getTransform();
    g.shadowColor = color; g.shadowBlur = size * this.px; g.shadowOffsetX = far * m.a; g.shadowOffsetY = far * m.b;
    g.translate(-far, 0);
    g.fillStyle = '#000';
    g.fill(typeof d === 'string' ? new Path2D(d) : d);
    g.restore();
  }
  /** 壁に掛かった物の影 */
  cast(x: number, y: number, w: number, h: number, a = 0.3, d = 5): void {
    this.blur(`M${x + d * 0.7} ${y + d}h${w}v${h}h${-w}Z`, fade(SHADE, a), d * 2);
  }
  clip(d: string | Path2D, draw: () => void): void {
    this.g.save();
    this.g.clip(typeof d === 'string' ? new Path2D(d) : d);
    draw();
    this.g.restore();
  }
  /** 木の板。upright なら木目が縦 */
  wood(color: string, x: number, y: number, w: number, h: number, r: number | number[] = 2, upright = h > w): void {
    const { g, rng } = this;
    const p = new Path2D();
    p.roundRect(x, y, w, h, r);
    this.path(p, upright ? this.ramp(x, 0, x + w, 0, tone(color, 0.12), color, tone(color, -0.14)) : this.ramp(0, y, 0, y + h, tone(color, 0.14), color, tone(color, -0.12)));
    this.clip(p, () => {
      const [long, wide] = upright ? [h, w] : [w, h];
      const lines = new Path2D();
      for (let v = rng.range(1, 4); v < wide; v += rng.range(2.5, 6)) {
        const [b1, b2] = [rng.range(-2.5, 2.5), rng.range(-2.5, 2.5)];
        const at = (l: number, o: number): [number, number] => (upright ? [x + v + o, y + l] : [x + l, y + v + o]);
        lines.moveTo(...at(0, 0));
        lines.bezierCurveTo(...at(long * 0.33, b1), ...at(long * 0.66, b2), ...at(long, 0));
      }
      g.globalAlpha *= 0.17;
      this.path(lines, null, tone(color, -0.6), 0.8);
    });
    this.path(p, null, tone(color, -0.42), 1.3);
  }
  /** 葉。根元から angle の向きに伸び、葉脈の片側が明るい */
  leaf(x: number, y: number, long: number, wide: number, angle: number, color: string): void {
    const { g } = this;
    g.save();
    g.translate(x, y); g.rotate(angle);
    this.path(`M0 0C${wide} ${-long * 0.25} ${wide * 0.9} ${-long * 0.72} 0 ${-long}C${-wide * 0.9} ${-long * 0.72} ${-wide} ${-long * 0.25} 0 0Z`, color, tone(color, -0.34), 0.9);
    this.path(`M0 0C${wide} ${-long * 0.25} ${wide * 0.9} ${-long * 0.72} 0 ${-long}Z`, fade(tone(color, 0.35), 0.55));
    this.path(`M0 0V${-long * 0.86}`, null, fade(tone(color, 0.6), 0.6), 0.8);
    g.restore();
  }
  /** もこもこした茂み。暗い面から明るい面へ重ねる */
  bush(x: number, y: number, r: number, color: string): void {
    const { rng } = this;
    for (const [k, n, spread, size, dy] of [[-0.24, 9, 0.75, 0.5, 0.14], [0, 9, 0.68, 0.4, 0], [0.24, 7, 0.5, 0.26, -0.24]]) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + rng.next();
        this.oval(tone(color, k + rng.range(-0.05, 0.05)), x + Math.cos(a) * r * spread, y + (Math.sin(a) * spread * 0.8 + dy) * r, r * size, r * size * 0.9);
      }
    }
  }
  text(s: string, x: number, y: number, size: number, color: string): void {
    const { g } = this;
    g.font = `700 ${size}px "Hiragino Maru Gothic ProN", "BIZ UDPGothic", Meiryo, sans-serif`;
    g.textAlign = 'center'; g.fillStyle = color; g.fillText(s, x, y);
  }
  paw(x: number, y: number, r: number, color: string): void {
    this.oval(color, x, y + r * 0.3, r * 0.62, r * 0.48);
    [[-0.78, -0.2], [-0.28, -0.62], [0.28, -0.62], [0.78, -0.2]].forEach(([dx, dy]) => this.oval(color, x + dx * r, y + dy * r, r * 0.23, r * 0.29));
  }
}
