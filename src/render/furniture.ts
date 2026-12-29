import { fade, tone, type Art } from './art';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
const WOOD = '#b07c50';
const BRASS = '#d9b160';

// ---- 窓
const SKY: Record<Season, [string, string]> = {
  spring: ['#a9d3ea', '#f3ecee'], summer: ['#6fb9e4', '#d9f0f4'], autumn: ['#9fc4d8', '#f8e6cb'], winter: ['#a8bccd', '#eef2f4'],
};
const HILL: Record<Season, [string, string, string]> = {
  spring: ['#b3d0b4', '#94bf88', '#efb4c4'], summer: ['#8fc3ac', '#6cae72', '#4d9459'],
  autumn: ['#cdb98f', '#d3a35d', '#d9793c'], winter: ['#d5dfe6', '#eef3f5', '#dfe8ec'],
};
function outside(a: Art, x: number, y: number, w: number, h: number, season: Season): void {
  const { rng } = a;
  const [top, low] = SKY[season];
  const [far, near, leaf] = HILL[season];
  a.rect(a.ramp(0, y, 0, y + h, top, low), x, y, w, h);
  for (const [cx, cy, s] of [[0.24, 0.24, 1], [0.72, 0.15, 0.7]]) {
    for (const [dx, dy, r] of [[-15, 3, 8], [-5, -3, 11], [8, -1, 9], [18, 4, 6]]) a.oval('rgba(255,255,255,.82)', x + w * cx + dx * s, y + h * cy + dy * s, r * s * 1.3, r * s * 0.8);
  }
  const hill = (color: string, at: number, bend: number) => a.path(`M${x} ${y + h}V${y + h * at}q${w * 0.28} ${-h * bend} ${w * 0.52} 0t${w * 0.5} ${-h * 0.03}V${y + h}Z`, a.ramp(0, y + h * (at - bend), 0, y + h, tone(color, 0.15), color));
  hill(far, 0.68, 0.16);
  hill(near, 0.83, 0.1);
  const r = Math.min(w * 0.23, h * 0.24);
  const [tx, ty] = [x + w * 0.79, y + h * 0.5];
  const bark = season === 'winter' ? '#84716a' : '#7a5b48';
  a.path(`M${tx - 4} ${y + h}q3 ${-h * 0.25} 0 ${-h * 0.45}h7q-2 ${h * 0.2} 3 ${h * 0.45}Z`, bark);
  if (season === 'winter') {
    const twig = (px: number, py: number, len: number, ang: number, n: number): void => {
      const [qx, qy] = [px + Math.cos(ang) * len, py + Math.sin(ang) * len];
      a.path(`M${px} ${py}L${qx} ${qy}`, null, bark, n * 0.9);
      a.path(`M${px} ${py - n * 0.6}L${qx} ${qy - n * 0.6}`, null, '#fff', n * 0.4);
      if (n > 1) for (const d of [-0.5, 0.45]) twig(qx, qy, len * 0.72, ang + d + rng.range(-0.1, 0.1), n - 1);
    };
    twig(tx, y + h * 0.62, h * 0.17, -1.57, 4);
    a.bush(x + w * 0.2, y + h * 0.86, r * 0.6, '#c9d8dc');
  } else {
    a.bush(tx, ty, r, leaf);
    a.bush(x + w * 0.14, y + h * 0.84, r * 0.55, season === 'spring' ? '#9cc58a' : tone(leaf, -0.05));
  }
  const flakes = { spring: 14, summer: 0, autumn: 9, winter: 30 }[season];
  for (let i = 0; i < flakes; i++) a.oval(season === 'winter' ? 'rgba(255,255,255,.95)' : tone(leaf, 0.15), x + w * rng.next(), y + h * rng.next(), season === 'winter' ? 1.5 : 2.4, 1.5, null, rng.range(0, 3));
}

export interface WindowStyle { season: Season; cols?: number; rows?: number; curtain?: string; arch?: boolean }
export function windowPane(a: Art, x: number, y: number, w: number, h: number, o: WindowStyle): void {
  const { cols = 2, rows = 2, arch } = o;
  const r = arch ? w / 2 : 3;
  const shape = (d: number) => { const p = new Path2D(); p.roundRect(x - d, y - d, w + d * 2, h + d * 2, [r + d, r + d, 2, 2]); return p; };
  a.blur(shape(11), fade('#4a2f33', 0.28), 10);
  a.path(shape(9), a.ramp(0, y, 0, y + h, '#fffaf0', '#ece2d0'), '#b9a88f', 1.2);
  a.clip(shape(0), () => {
    outside(a, x, y, w, h, o.season);
    a.path(`M${x + w * 0.1} ${y + h}L${x + w * 0.5} ${y}h${w * 0.16}L${x + w * 0.26} ${y + h}Z M${x + w * 0.36} ${y + h}L${x + w * 0.76} ${y}h${w * 0.05}L${x + w * 0.41} ${y + h}Z`, 'rgba(255,255,255,.2)');
    a.rect(a.ramp(0, y, 0, y + 12, 'rgba(70,45,60,.3)', 'rgba(70,45,60,0)'), x, y, w, 12);
    a.rect(a.ramp(x, 0, x + 9, 0, 'rgba(70,45,60,.25)', 'rgba(70,45,60,0)'), x, y, 9, h);
    const bar = (bx: number, by: number, bw: number, bh: number) => { a.rect('rgba(70,45,60,.18)', bx + 1.5, by + 1.5, bw, bh); a.rect('#fbf5e9', bx, by, bw, bh); };
    for (let i = 1; i < cols; i++) bar(x + (w * i) / cols - 2, y, 4, h);
    for (let i = 1; i < rows; i++) bar(x, y + (h * i) / rows - 2, w, 4);
  });
  a.path(shape(0), null, '#b9a88f', 1.2);
  a.cast(x - 15, y + h + 8, w + 30, 7, 0.3, 4);
  a.box('#f8f0e0', x - 15, y + h + 6, w + 30, 9, 2);
  if (o.curtain) curtains(a, x, y, w, h, o.curtain);
}
function curtains(a: Art, x: number, y: number, w: number, h: number, color: string): void {
  const cw = Math.min(54, w * 0.27);
  const [top, end, tie] = [y - 19, y + h + 24, y + h * 0.66];
  for (const s of [-1, 1]) {
    const edge = s < 0 ? x - 25 : x + w + 25;
    const at = (d: number) => edge - s * d;
    const d = `M${at(0)} ${top}H${at(cw + 12)}C${at(cw + 10)} ${top + h * 0.4} ${at(cw * 0.8)} ${tie - 14} ${at(cw * 0.42)} ${tie}C${at(cw * 0.6)} ${tie + 14} ${at(cw * 0.72)} ${end - 10} ${at(cw * 0.76)} ${end}H${at(2)}C${at(3)} ${end - 30} ${at(1)} ${tie + 10} ${at(4)} ${tie}C${at(1)} ${tie - 20} ${at(0)} ${top + 30} ${at(0)} ${top}Z`;
    a.blur(d, 'rgba(74,47,51,.3)', 7);
    a.path(d, a.ramp(edge, 0, at(cw + 12), 0, tone(color, -0.08), tone(color, 0.2), color, tone(color, 0.14)), null);
    a.clip(d, () => {
      for (let i = 0; i < 5; i++) {
        const f = (i + 0.6) / 5;
        const fold = `M${at((cw + 12) * f)} ${top}C${at(cw * f)} ${top + h * 0.45} ${at(cw * 0.9 * f)} ${tie - 12} ${at(4 + cw * 0.38 * f)} ${tie}C${at(cw * 0.55 * f)} ${tie + 14} ${at(cw * 0.72 * f)} ${end - 12} ${at(cw * 0.76 * f)} ${end}`;
        a.path(fold, null, fade(tone(color, -0.4), 0.2), 5);
        a.path(fold, null, fade(tone(color, -0.5), 0.3), 1.1);
      }
      a.rect(a.ramp(0, end - 12, 0, end, fade(tone(color, 0.6), 0), fade(tone(color, 0.6), 0.5)), Math.min(edge, at(cw)) - 9, end - 12, cw + 20, 9);
    });
    a.path(d, null, tone(color, -0.38), 1.2);
    const [t0, t1] = [Math.min(at(1), at(cw * 0.46)), Math.abs(cw * 0.46)];
    a.box(BRASS, t0, tie - 4, t1, 7, 3);
  }
  a.cast(x - 34, top - 5, w + 68, 5, 0.3, 4);
  a.wood('#9a6a45', x - 36, top - 6, w + 72, 6, 3, false);
  for (const ex of [x - 38, x + w + 38]) a.ball('#9a6a45', ex, top - 3, 5.5);
}

// ---- 照明と小物
export function floorLamp(a: Art, x: number, base: number, h: number): void {
  a.soft(x, base, 26, 6);
  a.oval(tone('#7a5a48', 0.05), x, base - 2, 16, 4, '#4f3830');
  a.path(`M${x} ${base - 3}V${base - h + 30}`, null, '#6b4c3d', 3.5);
  a.path(`M${x - 0.8} ${base - 5}V${base - h + 30}`, null, 'rgba(255,240,210,.35)', 1);
  shade(a, x, base - h + 36, 25, 36);
}
function shade(a: Art, x: number, y: number, r: number, h: number): void {
  a.soft(x, y - h * 0.4, r * 4.2, r * 3.4, 0.5, '#ffe6a6');
  a.path(`M${x - r} ${y}L${x - r * 0.6} ${y - h}H${x + r * 0.6}L${x + r} ${y}Q${x} ${y + 5} ${x - r} ${y}Z`, a.ramp(x - r, 0, x + r, 0, '#efcf8e', '#fff3cf', '#ecc986'), '#b98f55', 1.2);
  a.path(`M${x - r + 1} ${y - 3}Q${x} ${y + 2} ${x + r - 1} ${y - 3}`, null, '#d3a765', 1.6);
}
export function tableLamp(a: Art, x: number, base: number): void {
  a.path(`M${x - 8} ${base}Q${x - 14} ${base - 12} ${x - 3} ${base - 20}h6Q${x + 14} ${base - 12} ${x + 8} ${base}Z`, a.ramp(x - 10, 0, x + 10, 0, '#8fb3ae', '#c3dad3', '#6d9691'), '#4e7470', 1.2);
  shade(a, x, base - 18, 18, 24);
}
export function pendant(a: Art, x: number, y: number): void {
  a.path(`M${x} 0V${y - 22}`, null, '#6b4c3d', 1.8);
  shade(a, x, y, 27, 23);
}
export function picture(a: Art, x: number, y: number, w: number, h: number, kind: number): void {
  a.cast(x, y, w, h, 0.32, 4);
  a.wood(['#a4744c', '#c79a62', '#7d5743'][kind % 3], x, y, w, h, 2, false);
  a.rect('#fdf8ec', x + 5, y + 5, w - 10, h - 10);
  const [ix, iy, iw, ih] = [x + 10, y + 10, w - 20, h - 20];
  const [cx, low] = [ix + iw / 2, iy + ih];
  a.clip(`M${ix} ${iy}h${iw}v${ih}h${-iw}Z`, () => {
    a.rect(a.ramp(0, iy, 0, low, ...([['#f7dcc0', '#f3c3a4'], ['#cfe4e4', '#f4ecd6'], ['#dfe3c6', '#c4cfa4'], ['#e4d8ea', '#f3dfdc']][kind % 4])), ix, iy, iw, ih);
    const s = Math.min(iw, ih) / 34;
    if (kind % 4 === 0) { // 猫の横顔ならぬ、正面の影絵
      a.path(`M${cx - 14 * s} ${low}q-1 ${-14 * s} ${6 * s} ${-17 * s}q${-4 * s} ${-8 * s} ${-1 * s} ${-15 * s}l${5 * s} ${5 * s}h${8 * s}l${5 * s} ${-5 * s}q${3 * s} ${7 * s} ${-1 * s} ${15 * s}q${7 * s} ${3 * s} ${6 * s} ${17 * s}Z`, '#5d4a4c');
    } else if (kind % 4 === 1) {
      a.ball('#f2b45c', cx + iw * 0.18, iy + ih * 0.32, 5 * s);
      a.path(`M${ix} ${low}V${iy + ih * 0.62}q${iw * 0.25} ${-ih * 0.3} ${iw * 0.5} 0t${iw * 0.5} ${-ih * 0.05}V${low}Z`, '#7fa694');
      a.path(`M${ix} ${low}V${iy + ih * 0.8}q${iw * 0.3} ${-ih * 0.14} ${iw} 0V${low}Z`, '#557f74');
    } else if (kind % 4 === 2) {
      a.path(`M${cx} ${low}V${iy + ih * 0.3}`, null, '#5d7a4d', 1.4);
      for (let i = 0; i < 4; i++) for (const d of [-1, 1]) a.leaf(cx, low - ih * (0.12 + i * 0.16), 12 * s, 4 * s, d * 0.95, '#789a5f');
    } else a.path(`M${cx - 13 * s} ${iy + ih / 2}q${10 * s} ${-12 * s} ${20 * s} 0l${7 * s} ${-6 * s}v${12 * s}l${-7 * s} ${-6 * s}q${-10 * s} ${12 * s} ${-20 * s} 0Z`, '#7b95b5', '#54698a', 1);
  });
  a.path(`M${ix} ${iy}h${iw}v${ih}h${-iw}Z`, null, 'rgba(90,60,50,.35)', 0.9);
}
export function vase(a: Art, x: number, base: number, color: string, flower: string, k = 1): void {
  for (const [r, l] of [[-0.45, 30], [-0.1, 38], [0.3, 33], [0.62, 25]]) {
    const [fx, fy] = [x + Math.sin(r) * l * k, base - 18 * k - Math.cos(r) * l * k];
    a.path(`M${x} ${base - 18 * k}Q${x} ${fy + 14 * k} ${fx} ${fy}`, null, '#6b8d5c', 1.5);
    a.leaf(x + Math.sin(r) * l * 0.4 * k, base - 18 * k - l * 0.4 * k, 11 * k, 3.4 * k, r * 2.4, '#7fa46a');
    for (let i = 0; i < 5; i++) a.oval(tone(flower, i % 2 ? 0.2 : 0), fx + Math.cos(i * 1.257) * 3.6 * k, fy + Math.sin(i * 1.257) * 3.6 * k, 3.3 * k, 3.3 * k);
    a.oval('#f6d98a', fx, fy, 2 * k, 2 * k);
  }
  a.path(`M${x - 5 * k} ${base - 22 * k}h${10 * k}q-1 ${6 * k} ${4 * k} ${10 * k}q3 ${8 * k} ${-3 * k} ${12 * k}h${-12 * k}q${-6 * k} ${-4 * k} ${-3 * k} ${-12 * k}q${5 * k} ${-4 * k} ${4 * k} ${-10 * k}Z`, a.ramp(x - 9 * k, 0, x + 9 * k, 0, tone(color, 0.1), tone(color, 0.45), tone(color, -0.2)), tone(color, -0.42), 1.2);
}

// ---- 植物
function pot(a: Art, x: number, base: number, k: number, color: string): void {
  a.soft(x, base, 30 * k, 7 * k, 0.4);
  a.path(`M${x - 17 * k} ${base - 27 * k}h${34 * k}l${-5 * k} ${27 * k}q${-12 * k} ${3 * k} ${-24 * k} 0Z`, a.ramp(x - 17 * k, 0, x + 17 * k, 0, tone(color, 0.08), tone(color, 0.32), color, tone(color, -0.22)), tone(color, -0.42), 1.3);
  const rim = new Path2D(); rim.roundRect(x - 19.5 * k, base - 33 * k, 39 * k, 8.5 * k, 2.5 * k);
  a.path(rim, a.ramp(x - 19 * k, 0, x + 19 * k, 0, tone(color, 0.12), tone(color, 0.38), tone(color, -0.14)), tone(color, -0.42), 1.3);
}
export function plant(a: Art, x: number, base: number, kind: 'rubber' | 'palm' | 'snake', k = 1, color = '#d08763'): void {
  const y = base - 30 * k;
  const { rng } = a;
  if (kind === 'snake') {
    for (const [r, l] of [[-0.42, 48], [0.4, 52], [-0.2, 66], [0.2, 72], [0, 82]]) a.leaf(x + r * 16 * k, y, l * k, 7 * k, r * 0.8, r ? '#6f9b68' : '#83ac74');
  } else if (kind === 'palm') {
    for (const r of [-1.25, 1.2, -0.85, 0.8, -0.42, 0.4, 0]) {
      const len = (76 - Math.abs(r) * 12) * k;
      const [ex, ey] = [x + Math.sin(r) * len, y - Math.cos(r * 0.8) * len];
      const [qx, qy] = [x + Math.sin(r) * len * 0.35, y - len * 0.85];
      a.path(`M${x} ${y}Q${qx} ${qy} ${ex} ${ey}`, null, '#6b8f58', 1.8);
      for (let i = 3; i <= 11; i++) {
        const t = i / 11;
        const u = 1 - t;
        const [px, py] = [u * u * x + 2 * u * t * qx + t * t * ex, u * u * y + 2 * u * t * qy + t * t * ey];
        const dir = Math.atan2(2 * u * (qx - x) + 2 * t * (ex - qx), -(2 * u * (qy - y) + 2 * t * (ey - qy)));
        for (const s of [-1, 1]) a.leaf(px, py, (25 - i) * k, 2.6 * k, dir + s * 0.95, tone('#74a565', rng.range(-0.12, 0.14)));
      }
    }
  } else {
    a.path(`M${x} ${y}q${-3 * k} ${-34 * k} ${2 * k} ${-72 * k}`, null, '#7d5d44', 3.2 * k);
    for (let i = 0; i < 11; i++) {
      const s = i % 2 ? 1 : -1;
      a.leaf(x, y - (10 + i * 6) * k, (34 - i * 0.9) * k, 11 * k, s * (1.25 - i * 0.075), tone('#5f9565', rng.range(-0.12, 0.12)));
    }
    a.leaf(x + 2 * k, y - 72 * k, 27 * k, 8 * k, 0.1, '#86b577');
  }
  pot(a, x, base, k, color);
}
export function hanging(a: Art, x: number, y: number, k = 1): void {
  a.path(`M${x} 0L${x - 15 * k} ${y}M${x} 0L${x + 15 * k} ${y}`, null, '#a98e70', 1.2);
  for (let i = 0; i < 7; i++) {
    const dx = (i - 3) * 5.4 * k;
    const len = (30 + ((i * 17) % 26)) * k;
    a.path(`M${x + dx} ${y}q${dx * 0.7} ${len * 0.3} ${dx * 0.55} ${len}`, null, '#6f955f', 1.2);
    for (let j = 1; j <= 5; j++) a.leaf(x + dx + dx * 0.6 * (j / 5), y + (len * j) / 5, 11 * k, 4.6 * k, (j % 2 ? 2 : -2) + dx * 0.02, tone('#78a868', ((i + j) % 3) * 0.1 - 0.1));
  }
  a.path(`M${x - 18 * k} ${y - 3 * k}h${36 * k}q${-3 * k} ${20 * k} ${-18 * k} ${20 * k}t${-18 * k} ${-20 * k}Z`, a.ramp(x - 18 * k, 0, x + 18 * k, 0, '#fbf3e2', '#e9dcc4', '#cbb795'), '#a08a68', 1.2);
}

// ---- 家具
function cushion(a: Art, x: number, y: number, s: number, color: string, rot: number, paw = false): void {
  const { g } = a;
  g.save();
  g.translate(x, y); g.rotate(rot);
  const d = `M${-s} ${-s * 0.9}Q0 ${-s * 0.72} ${s} ${-s * 0.9}Q${s * 0.82} 0 ${s} ${s * 0.9}Q0 ${s * 0.74} ${-s} ${s * 0.9}Q${-s * 0.82} 0 ${-s} ${-s * 0.9}Z`;
  a.blur(d, 'rgba(74,47,51,.35)', 5);
  a.path(d, a.ramp(-s, -s, s, s, tone(color, 0.25), color, tone(color, -0.15)), tone(color, -0.4), 1.2);
  if (paw) a.paw(0, 0, s * 0.45, tone(color, 0.6));
  else for (let i = -1; i <= 1; i++) a.path(`M${i * s * 0.5} ${-s * 0.76}Q${i * s * 0.44} 0 ${i * s * 0.5} ${s * 0.76}`, null, fade(tone(color, 0.7), 0.7), 1.6);
  g.restore();
}
export function sofa(a: Art, x: number, base: number, w: number, color: string): void {
  a.soft(x + w / 2, base + 1, w * 0.56, 11, 0.45);
  for (const lx of [x + 16, x + w - 22]) a.wood('#8a5f40', lx, base - 10, 7, 11, 1);
  a.box(color, x + 10, base - 82, w - 20, 58, [20, 20, 6, 6]);
  const n = w > 210 ? 3 : 2;
  const cw = (w - 40) / n;
  for (let i = 0; i < n; i++) {
    a.box(tone(color, 0.05), x + 20 + cw * i, base - 77, cw, 48, 11, 0.1);
    a.oval(tone(color, -0.3), x + 20 + cw * (i + 0.5), base - 56, 2, 2);
  }
  for (let i = 0; i < n; i++) a.box(tone(color, 0.1), x + 20 + cw * i, base - 40, cw, 19, 6);
  a.box(color, x + 8, base - 24, w - 16, 16, [3, 3, 7, 7]);
  // 肘掛けにかけた膝掛け
  for (const ax of [x, x + w - 27]) a.box(tone(color, 0.03), ax, base - 58, 27, 50, [13, 13, 6, 6]);
  const d = `M${x + w - 30} ${base - 58}q15 -8 31 0l1 37h-33Z`;
  a.path(d, a.ramp(x + w - 30, 0, x + w, 0, '#fbf2dd', '#e8d8b8'), '#b49c74', 1.1);
  a.clip(d, () => { for (let i = 0; i < 4; i++) a.rect(['#d99a72', '#8fb0a2'][i % 2], x + w - 34, base - 53 + i * 8, 40, 3); });
  for (let i = 0; i < 9; i++) a.path(`M${x + w - 28 + i * 3.7} ${base - 21}v5`, null, '#e3d1ac', 1.3);
  const seat = a.perch(x + w * 0.29, base - 26, 50);
  a.perch(x + w * 0.7, base - 26, 50);
  a.perch(x + w * 0.5, base - 78, 40, { via: seat, depth: -1.2 });
  cushion(a, x + 44, base - 52, 15, '#e9bd62', -0.12, true);
  cushion(a, x + w - 56, base - 52, 14, '#f0e4cc', 0.16);
}
export function armchair(a: Art, x: number, base: number, color: string): void {
  a.soft(x + 44, base + 1, 56, 10, 0.45);
  for (const lx of [x + 11, x + 70]) a.wood('#7d5743', lx, base - 9, 7, 10, 1);
  a.box(color, x + 9, base - 92, 70, 74, [28, 28, 6, 6]);
  for (let r = 0; r < 2; r++) for (let i = 0; i < 3 - (r % 2); i++) a.oval(tone(color, -0.35), x + 28 + i * 16 + r * 8, base - 72 + r * 14, 1.8, 1.8);
  a.box(tone(color, 0.1), x + 17, base - 40, 54, 19, 7);
  a.box(color, x + 9, base - 23, 70, 15, 4);
  for (const ax of [x, x + 67]) a.box(tone(color, 0.04), ax, base - 54, 21, 46, [10, 10, 5, 5]);
  cushion(a, x + 44, base - 52, 13, '#ecd7a6', 0.08, true);
  a.perch(x + 44, base - 27, 30);
}
export function sideTable(a: Art, x: number, base: number, w = 46, h = 42): void {
  a.soft(x + w / 2, base, w * 0.62, 7, 0.35);
  for (const lx of [x + 5, x + w - 9]) a.wood(WOOD, lx, base - h + 4, 4, h - 4, 1);
  a.wood(WOOD, x + 6, base - 14, w - 12, 4, 1);
  a.wood(tone(WOOD, 0.1), x, base - h, w, 6, 2);
}
/** 引き出しのある棚 */
export function cabinet(a: Art, x: number, base: number, w: number, h: number, cols: number, rows: number, color = WOOD): void {
  a.soft(x + w / 2, base, w * 0.57, 9, 0.42);
  for (const lx of [x + 6, x + w - 12]) a.wood(tone(color, -0.2), lx, base - 8, 6, 9, 1);
  a.wood(color, x, base - h, w, h - 7, 3, false);
  const [cw, ch] = [(w - 8) / cols, (h - 17) / rows];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    a.wood(tone(color, 0.1), x + 5.5 + cw * c, base - h + 8 + ch * r, cw - 3, ch - 3, 2, false);
    a.ball(BRASS, x + 4 + cw * (c + 0.5), base - h + 7 + ch * (r + 0.5), 2.4);
  }
  a.wood(tone(color, 0.16), x - 3, base - h - 3, w + 6, 7, 2, false);
}
const BOOKS = ['#b9695a', '#5e8a86', '#dcb264', '#74839f', '#93a06c', '#eadcc0', '#9a7590', '#c98d63'];
export function bookshelf(a: Art, x: number, base: number, w: number, h: number): void {
  const { rng } = a;
  a.soft(x + w / 2, base, w * 0.56, 10, 0.45);
  a.cast(x, base - h, w, h - 6, 0.35, 6);
  a.wood('#93633f', x, base - h, w, h, 3);
  const rows = Math.round(h / 46);
  const rh = (h - 18) / rows;
  for (let r = 0; r < rows; r++) {
    const [top, low] = [base - h + 9 + r * rh, base - h + 9 + r * rh + rh - 6];
    a.rect(a.ramp(0, top, 0, low, '#4f3429', '#74503a'), x + 7, top, w - 14, low - top);
    let bx = x + 10;
    const end = x + w - 10;
    while (bx < end - 12) {
      const kind = rng.next();
      if (kind < 0.09 && end - bx > 34) { // 小物
        if (rng.chance(0.5)) vase(a, bx + 13, low, rng.pick(['#8fb3ae', '#e3c49a']), '#e9a3a0', 0.52);
        else { a.ball(rng.pick(BOOKS), bx + 12, low - 9, 8); a.wood(BRASS, bx + 6, low - 2, 12, 2, 0); }
        bx += 28;
      } else if (kind < 0.16 && end - bx > 40) { // 横に積む
        for (let i = 0, y = low; i < 3; i++) { y -= 6; a.box(rng.pick(BOOKS), bx + rng.range(0, 4), y, 27 - i * 2, 6, 1); }
        bx += 34;
      } else {
        const bw = rng.range(6, 11);
        const bh = (low - top) * rng.range(0.62, 0.92);
        const c = rng.pick(BOOKS);
        a.path(`M${bx} ${low - bh}h${bw}v${bh}h${-bw}Z`, a.ramp(bx, 0, bx + bw, 0, tone(c, -0.12), tone(c, 0.18), tone(c, -0.15)), tone(c, -0.45), 0.8);
        a.path(`M${bx + 1.5} ${low - bh * 0.82}h${bw - 3}m${3 - bw} 3h${bw - 3}M${bx + 1.5} ${low - bh * 0.18}h${bw - 3}`, null, fade(tone(c, 0.65), 0.8), 0.9);
        bx += bw;
      }
    }
    a.rect(a.ramp(0, top, 0, top + 9, 'rgba(40,22,24,.5)', 'rgba(40,22,24,0)'), x + 7, top, w - 14, 9);
    a.wood('#a8744b', x + 4, low, w - 8, 6, 1, false);
  }
  a.wood('#a8744b', x - 4, base - h - 5, w + 8, 9, 2, false);
}
export function ladder(a: Art, x: number, base: number, h: number): void {
  const lean = 20;
  for (let i = 1; i < 7; i++) { const t = i / 7; a.path(`M${x + lean * t} ${base - h * t}h24`, null, '#c1905f', 3.6); }
  for (const dx of [0, 24]) { a.path(`M${x + dx} ${base}l${lean} ${-h}`, null, '#7d5338', 5); a.path(`M${x + dx} ${base}l${lean} ${-h}`, null, '#b98a5b', 3); }
}
export function catTower(a: Art, x: number, base: number, h: number): void {
  const sisal = (px: number, y: number, ph: number) => {
    a.rect(a.ramp(px, 0, px + 13, 0, '#c9a673', '#f0dbb0', '#b28d5c'), px, y, 13, ph);
    let rope = '';
    for (let i = 2; i < ph; i += 3.2) rope += `M${px} ${y + i}l13 -1.6`;
    a.path(rope, null, 'rgba(120,82,46,.42)', 0.9);
    a.path(`M${px} ${y}v${ph}M${px + 13} ${y}v${ph}`, null, '#94703f', 1.1);
  };
  const deck = (px: number, y: number, pw: number, color: string) => { a.blur(`M${px + 4} ${y + 8}h${pw - 8}v9h${8 - pw}Z`, 'rgba(74,47,51,.4)', 7); a.box(color, px, y, pw, 12, 6, 0.2); };
  const [c1, c2] = ['#8fb5ad', '#f1e3c6'];
  a.soft(x + 62, base, 84, 11, 0.45);
  sisal(x + 20, base - h, h - 8);
  sisal(x + 88, base - h * 0.66, h * 0.66 - 8);
  // 丸い入り口の小部屋
  a.box(c2, x + 38, base - 58, 48, 50, 9);
  a.oval(a.ramp(0, base - 50, 0, base - 18, '#4f3a3c', '#7b5d57'), x + 62, base - 32, 15, 16, tone(c2, -0.4));
  deck(x + 32, base - 66, 62, c1);
  deck(x + 60, base - h * 0.66 - 8, 66, c1);
  // 縁の高い寝床
  deck(x - 8, base - h - 6, 72, c1);
  a.box(c2, x - 8, base - h - 17, 72, 17, 8);
  a.path(`M${x + 114} ${base - h * 0.66 + 4}v24`, null, '#a98e70', 1.2);
  a.ball('#e08a6a', x + 114, base - h * 0.66 + 34, 7);
  a.box(c1, x - 2, base - 10, 128, 11, 4, 0.2);
  const low = a.perch(x + 46, base - 62, 28, { pass: true });
  const mid = a.perch(x + 93, base - h * 0.66 - 4, 31, { via: low });
  a.perch(x + 28, base - h - 12, 34, { via: mid, depth: -1.1 });
}
/** 壁の猫用の足場 */
export function wallStep(a: Art, x: number, y: number, w: number, via?: number): number {
  a.cast(x, y, w, 9, 0.35, 5);
  a.path(`M${x + 8} ${y + 8}v12l10 -12Z M${x + w - 8} ${y + 8}v12l-10 -12Z`, '#8a5f40', '#5f3f2d', 1);
  a.wood('#d2a172', x, y, w, 9, 3, false);
  a.box('#f1e3c6', x + 5, y - 4, w - 10, 6, 3);
  return a.perch(x + w / 2, y - 1, w / 2, { via });
}
export function toyBox(a: Art, x: number, base: number): void {
  a.soft(x + 42, base, 52, 9, 0.42);
  a.ball('#7fb0c4', x + 22, base - 46, 12);
  a.ball('#f0c566', x + 45, base - 50, 13);
  a.path(`M${x + 58} ${base - 42}l10 -30`, null, '#8a5f40', 2.4);
  for (const r of [-0.5, 0, 0.5]) a.leaf(x + 68, base - 70, 18, 4, r + 0.3, '#de7f68');
  a.wood('#d2a172', x, base - 43, 84, 43, 4, false);
  for (const d of [14, 28]) a.path(`M${x} ${base - 43 + d}h84`, null, 'rgba(95,60,38,.5)', 1.2);
  a.paw(x + 42, base - 21, 11, '#8a5f40');
}
export function tent(a: Art, x: number, base: number, w: number, h: number): void {
  const m = x + w / 2;
  a.soft(m, base, w * 0.6, 10, 0.42);
  for (const s of [-1, 1]) a.path(`M${m - s * 9} ${base - h - 13}L${m + s * w * 0.47} ${base}`, null, '#a4744c', 4);
  const d = `M${m} ${base - h}L${x + w} ${base}H${x}Z`;
  a.path(d, a.ramp(x, 0, x + w, 0, '#fffaf0', '#f3e7cf', '#dcc9a8'), '#a8916d', 1.3);
  a.clip(d, () => { for (let i = 0; i < 5; i++) for (let j = 0; j < 7; j++) a.path(`M${x + j * 22 + (i % 2) * 11} ${base - 8 - i * 22}l4 -6l4 6Z`, ['#e2a28a', '#8fb5ad', '#e8c06a'][(i + j) % 3]); });
  a.path(`M${m} ${base - h * 0.76}Q${m + w * 0.09} ${base - h * 0.3} ${m + w * 0.23} ${base}H${m - w * 0.23}Q${m - w * 0.09} ${base - h * 0.3} ${m} ${base - h * 0.76}Z`, a.ramp(0, base - h * 0.7, 0, base, '#5b4344', '#90706a'), '#a8916d', 1.2);
  a.oval('#f3d9a0', m, base - 3, w * 0.2, 5, '#c69e5b');
  a.perch(m, base - 1, 28, { flat: true });
}
export function bunting(a: Art, x0: number, x1: number, y: number): void {
  const n = Math.round((x1 - x0) / 27);
  const at = (t: number): [number, number] => [x0 + (x1 - x0) * t, y + Math.sin(t * Math.PI) * 24];
  const c = ['#e39a84', '#f0cd7c', '#8fb9ae', '#8fabca'];
  for (let i = 0; i < n; i++) {
    const [[ax, ay], [bx, by]] = [at((i + 0.1) / n), at((i + 0.9) / n)];
    const d = `M${ax} ${ay}L${bx} ${by}L${(ax + bx) / 2} ${(ay + by) / 2 + 22}Z`;
    a.blur(d, 'rgba(74,47,51,.22)', 4);
    a.path(d, a.ramp(0, ay, 0, ay + 22, tone(c[i % 4], 0.2), c[i % 4]), tone(c[i % 4], -0.3), 1);
  }
  a.path(`M${x0} ${y}${Array.from({ length: 20 }, (_, i) => `L${at((i + 1) / 20).join(' ')}`).join('')}`, null, '#a98e70', 1.6);
}
export function bed(a: Art, x: number, base: number, w: number): void {
  a.soft(x + w / 2, base + 2, w * 0.56, 12, 0.5);
  a.wood('#a4744c', x, base - 104, 17, 106, [9, 9, 2, 2]);
  a.wood('#a4744c', x + w - 14, base - 58, 14, 60, [7, 7, 2, 2]);
  a.wood('#8f6340', x + 12, base - 22, w - 24, 15, 1, false);
  a.box('#fbf6ea', x + 15, base - 46, w - 29, 26, 6);
  a.box('#fffdf6', x + 20, base - 67, 62, 27, 12);
  a.box('#dfe5ee', x + 38, base - 63, 58, 24, 11);
  // ふとん。丸みのある上面と、落ちる裾
  const d = `M${x + 92} ${base - 47}Q${x + 104} ${base - 64} ${x + 128} ${base - 62}Q${x + w * 0.7} ${base - 70} ${x + w - 24} ${base - 60}Q${x + w - 11} ${base - 55} ${x + w - 12} ${base - 38}V${base - 10}q-18 6 -36 0t-36 0t-36 0t-36 0H${x + 96}Q${x + 88} ${base - 28} ${x + 92} ${base - 47}Z`;
  const c = '#8d9fc4';
  a.path(d, a.ramp(0, base - 68, 0, base - 6, tone(c, 0.3), c, tone(c, -0.16)));
  a.clip(d, () => {
    for (let i = 0; i < 18; i++) for (let r = 0; r < 4; r++) {
      const [px, py] = [x + 98 + i * 19 + (r % 2) * 9.5, base - 56 + r * 15];
      a.path(`M${px - 9.5} ${py}l9.5 -7.5l9.5 7.5l-9.5 7.5Z`, null, 'rgba(255,255,255,.28)', 1);
      if ((i + r) % 3 === 0) a.oval('rgba(255,250,235,.75)', px, py, 2, 2);
    }
    a.rect(a.ramp(x + 90, 0, x + 122, 0, 'rgba(255,253,246,1)', 'rgba(247,241,226,1)'), x + 84, base - 70, 34, 70);
    a.path(`M${x + 118} ${base - 70}v70`, null, 'rgba(74,60,90,.35)', 1.4);
  });
  a.path(d, null, tone(c, -0.42), 1.3);
  a.perch(x + 172, base - 45, 50);
  if (w > 300) a.perch(x + 268, base - 45, 45);
}
/** 丸い猫用ベッド */
export function basket(a: Art, x: number, base: number, color: string): void {
  a.soft(x, base, 52, 10, 0.4);
  a.path(`M${x - 42} ${base - 15}q-2 16 14 16h56q16 0 14 -16Z`, a.ramp(0, base - 16, 0, base, tone(color, 0.12), tone(color, -0.16)), tone(color, -0.42), 1.3);
  a.oval(tone(color, 0.18), x, base - 15, 42, 9.5, tone(color, -0.42));
  a.oval('#f6ecd6', x, base - 14, 34, 6.5, tone(color, -0.25));
  a.perch(x, base - 9, 36);
}
export function wardrobe(a: Art, x: number, base: number, w: number, h: number): void {
  a.soft(x + w / 2, base, w * 0.57, 9, 0.42);
  a.cast(x, base - h, w, h - 8, 0.33, 6);
  a.wood('#e8dcc6', x, base - h, w, h - 6, 3);
  for (const s of [0, 1]) {
    const dx = x + 5 + (s * (w - 8)) / 2;
    a.box('#efe5d2', dx, base - h + 8, (w - 12) / 2, h - 23, 2, 0.08);
    a.path(`M${dx + 7} ${base - h + 15}h${(w - 12) / 2 - 14}v${h - 37}h${14 - (w - 12) / 2}Z`, null, '#cdbb9b', 1.6);
    a.ball(BRASS, x + w / 2 + (s ? 6 : -6), base - h * 0.48, 2.8);
  }
  a.wood('#d9c9ab', x - 4, base - h - 5, w + 8, 9, 2, false);
}
export function wicker(a: Art, x: number, base: number): void {
  const c = '#d3a871';
  a.soft(x + 46, base, 56, 10, 0.42);
  a.path(`M${x + 20} ${base - 26}l-6 26M${x + 72} ${base - 26}l6 26`, null, '#94703f', 5);
  const back = `M${x + 8} ${base - 34}Q${x - 2} ${base - 108} ${x + 46} ${base - 110}Q${x + 94} ${base - 108} ${x + 84} ${base - 34}Z`;
  a.path(back, a.ramp(0, base - 110, 0, base - 30, tone(c, 0.18), tone(c, -0.12)), '#94703f', 2.2);
  a.clip(back, () => {
    let net = '';
    for (let i = -10; i < 20; i++) net += `M${x + i * 9} ${base - 112}l60 84M${x + i * 9} ${base - 112}l-60 84`;
    a.path(net, null, 'rgba(115,76,36,.35)', 1.1);
  });
  a.path(back, null, '#b98a52', 4);
  a.box('#f4ead4', x + 14, base - 46, 64, 17, 8);
  a.box(c, x + 4, base - 32, 84, 10, 5, 0.2);
  cushion(a, x + 46, base - 62, 17, '#9dbf9a', 0.05, true);
  a.perch(x + 46, base - 35, 32);
}
/** 花台の上の鉢 */
export function planter(a: Art, x: number, base: number, w: number): void {
  a.soft(x + w / 2, base, w * 0.56, 7, 0.35);
  for (const lx of [x + 6, x + w - 11]) a.wood(WOOD, lx, base - 26, 5, 27, 1);
  a.wood(tone(WOOD, 0.1), x, base - 30, w, 6, 2, false);
  const n = Math.floor(w / 34);
  for (let i = 0; i < n; i++) {
    const px = x + (w * (i + 0.5)) / n;
    if (i % 3 === 1) vase(a, px, base - 30, '#e6d5b4', ['#ec9d9f', '#f4d27a', '#b9a5d6'][i % 3], 0.9); else plant(a, px, base - 30, i % 2 ? 'rubber' : 'snake', 0.46, ['#d08763', '#8fb3ae', '#efe4cd'][i % 3]);
  }
}

// ---- 和室
export function shoji(a: Art, x: number, y: number, w: number, h: number, n: number, season: Season): void {
  a.cast(x - 8, y - 8, w + 16, h + 6, 0.25, 5);
  a.wood('#7c5538', x - 9, y - 10, w + 18, 11, 1, false);
  const pw = w / n;
  for (let i = 0; i < n; i++) {
    const px = x + pw * i;
    a.rect(a.ramp(0, y, 0, y + h, '#fffbee', '#fdf0cf', '#f3e4c2'), px, y, pw, h);
  }
  // 庭木の影が障子に映る
  a.clip(`M${x} ${y}h${w}v${h * 0.76}h${-w}Z`, () => {
    const c = { spring: '#cf9c9c', summer: '#8ea57c', autumn: '#c99263', winter: '#a89c94' }[season];
    const [sx, sy] = [x + w * 0.96, y + h * 0.62];
    a.blur(`M${sx} ${sy}Q${x + w * 0.76} ${y + h * 0.34} ${x + w * 0.44} ${y + h * 0.22}l1 2Q${x + w * 0.75} ${y + h * 0.38} ${sx} ${sy + 6}Z`, fade('#7c6654', 0.36), 4);
    for (let i = 0; i < (season === 'winter' ? 5 : 24); i++) {
      const t = i / 20;
      const p = new Path2D();
      p.ellipse(x + w * (0.95 - t * 0.52) + a.rng.range(-14, 14), y + h * (0.55 - t * 0.33) + a.rng.range(-17, 15), a.rng.range(5, 11), a.rng.range(4, 7), a.rng.range(0, 3), 0, 7);
      a.blur(p, fade(c, 0.75), 4);
    }
  });
  for (let i = 0; i < n; i++) {
    const px = x + pw * i;
    const [ix, iw] = [px + 6, pw - 12];
    let bars = '';
    for (let c = 1; c < 3; c++) bars += `M${ix + (iw * c) / 3} ${y + 7}V${y + h * 0.76}`;
    for (let r = 1; r < 5; r++) bars += `M${ix} ${y + 7 + ((h * 0.76 - 7) * r) / 5}h${iw}`;
    a.path(bars, null, '#b08a62', 2);
    a.wood('#c39a6c', ix, y + h * 0.76, iw, h * 0.24 - 5, 1, false);
    for (const [bx, by, bw, bh] of [[px, y, 6.5, h], [px + pw - 6.5, y, 6.5, h], [px, y, pw, 7], [px, y + h * 0.745, pw, 5], [px, y + h - 6, pw, 6]]) a.wood('#9a6d47', bx, by, bw, bh, 0);
    a.oval('#c9a878', px + (i % 2 ? 3.2 : pw - 3.2), y + h * 0.56, 1.9, 6, '#6e4a33');
  }
}
/** 床の間 */
export function alcove(a: Art, x: number, floor: number, w: number, season: Season): void {
  const top = 20;
  a.rect(a.ramp(0, top, 0, floor, '#a9a17e', '#c9c09c'), x, top, w, floor - top);
  a.rect(a.ramp(x, 0, x + 34, 0, 'rgba(60,40,40,.42)', 'rgba(60,40,40,0)'), x, top, 34, floor - top);
  a.rect(a.ramp(0, top, 0, top + 34, 'rgba(60,40,40,.42)', 'rgba(60,40,40,0)'), x, top, w, 34);
  const [sx, sw, sh] = [x + w * 0.5 - 27, 54, (floor - top) * 0.62];
  a.cast(sx, top + 12, sw, sh, 0.35, 4);
  a.rect(a.ramp(sx, 0, sx + sw, 0, '#8c9b83', '#a3b098', '#8c9b83'), sx, top + 12, sw, sh);
  a.rect('#fbf5e4', sx + 7, top + 28, sw - 14, sh - 34);
  const [mx, my] = [sx + sw / 2, top + 28 + (sh - 34) / 2];
  a.path(`M${mx - 13} ${my + 14}q-3 -14 5 -17q-3 -8 0 -13l5 4h6l5 -4q3 6 0 13q8 3 5 17q-13 4 -26 0Z`, '#4a4142'); // 墨絵の猫
  a.path(`M${mx + 12} ${my + 12}q9 -3 5 -13`, null, '#4a4142', 2.6);
  a.rect('#c0564a', mx + 9, my + (sh - 34) / 2 - 11, 5, 6);
  a.wood('#5f4030', sx - 5, top + 8, sw + 10, 5, 2, false);
  a.wood('#5f4030', sx - 5, top + 11 + sh, sw + 10, 5, 2, false);
  // 花
  const [vx, vy] = [x + w * 0.83, floor - 15];
  a.soft(vx, vy, 20, 5, 0.4);
  a.path(`M${vx} ${vy - 18}q-3 -26 -15 -44M${vx} ${vy - 18}q4 -28 13 -34`, null, '#6b5140', 2);
  const petal = { spring: '#f0b4c0', summer: '#8b9fd2', autumn: '#dc8449', winter: '#d0594f' }[season];
  for (const [dx, dy] of [[-15, -62], [-10, -48], [-5, -36], [13, -52], [7, -40]]) for (let i = 0; i < 5; i++) a.oval(tone(petal, i % 2 ? 0.2 : 0), vx + dx + Math.cos(i * 1.257) * 3, vy + dy + Math.sin(i * 1.257) * 3, 2.9, 2.9);
  a.path(`M${vx - 5} ${vy - 20}h10q0 6 5 10t-3 10h-14q-8 -5 -3 -10t5 -10Z`, a.ramp(vx - 9, 0, vx + 9, 0, '#7f938f', '#b9cbc4', '#5e736f'), '#465854', 1.2);
  a.wood('#6e4a33', x, floor - 15, w, 17, 1, false);
  a.perch(x + w * 0.24, floor - 11, 30);
  a.wood('#8a6142', x - 6, 0, 11, floor + 2, 1);
  a.wood('#8a6142', x + w - 5, 0, 11, floor + 2, 1);
  a.wood('#8a6142', x - 6, top - 7, w + 12, 11, 1, false);
}
export function zabuton(a: Art, x: number, y: number, r: number, color: string): void {
  a.soft(x, y + 3, r * 1.25, r * 0.55, 0.32);
  const d = `M${x - r} ${y}q${r * 0.12} ${-r * 0.36} ${r * 0.3} ${-r * 0.36}h${r * 1.4}q${r * 0.18} 0 ${r * 0.3} ${r * 0.36}q0 ${r * 0.3} ${-r * 0.2} ${r * 0.3}h${-r * 1.6}q${-r * 0.2} 0 ${-r * 0.2} ${-r * 0.3}Z`;
  a.path(d, a.ramp(0, y - r * 0.36, 0, y + r * 0.3, tone(color, 0.2), color, tone(color, -0.2)), tone(color, -0.4), 1.2);
  a.path(`M${x - r * 0.72} ${y - r * 0.24}Q${x} ${y - r * 0.1} ${x + r * 0.72} ${y - r * 0.24}`, null, fade(tone(color, 0.6), 0.45), 1.2);
  a.path(`M${x - 4} ${y - 5}l8 6m0 -6l-8 6`, null, '#f7e7bd', 1.6);
}
export function lowTable(a: Art, x: number, base: number, w: number, winter: boolean): void {
  a.soft(x + w / 2, base + 2, w * 0.68, 13, 0.42);
  if (winter) { // こたつ
    const c = '#c4685a';
    const d = `M${x + 6} ${base - 30}H${x + w - 6}Q${x + w + 8} ${base - 12} ${x + w + 24} ${base + 2}q-${(w + 48) / 8} 6 -${(w + 48) / 4} 0t-${(w + 48) / 4} 0t-${(w + 48) / 4} 0t-${(w + 48) / 4} 0Q${x - 8} ${base - 12} ${x + 6} ${base - 30}Z`;
    a.path(d, a.ramp(0, base - 30, 0, base + 5, tone(c, 0.12), tone(c, -0.16)), tone(c, -0.42), 1.3);
    a.clip(d, () => { for (let i = 0; i < 12; i++) for (let r = 0; r < 2; r++) a.oval('rgba(250,232,196,.8)', x - 14 + i * (w / 9) + r * 8, base - 18 + r * 12, 3, 2.2); });
  } else for (const lx of [x + 8, x + w - 16]) a.wood('#7c5538', lx, base - 27, 8, 29, 1);
  a.wood('#a8744b', x - 3, base - 37, w + 6, 10, 4, false);
  const bx = x + w * 0.42;
  a.path(`M${bx - 16} ${base - 44}h32q-3 9 -16 9t-16 -9Z`, a.ramp(bx - 16, 0, bx + 16, 0, '#d9e2dd', '#9fb7b1'), '#60807b', 1.2);
  for (const [dx, dy] of [[-8, -47], [1, -48], [9, -47], [-3, -54], [5, -54]]) a.ball('#ee9d46', bx + dx, base + dy, 5.4);
  a.box('#ede2cc', x + w * 0.74, base - 46, 11, 10, [2, 2, 4, 4]);
}

/** 猫トイレの正面の縁。中にいる猫の手前に重ねる。猫が立つ列が y = 0 */
export const TRAY_FRONT = 'M-63 -4Q-52 -4 -47 1H47Q52 -4 63 -4L59 13Q58 16 54 16H-54Q-58 16 -59 13Z';
/** 屋根のない猫トイレ。出入り口は右で、砂取りマットを敷く。(x, y) は中に立つ猫の足元、k は奥行きに合わせた大きさ */
export function litterTray(a: Art, x: number, y: number, k: number, color: string, wooden = false): void {
  const { g, rng } = a;
  g.save();
  g.translate(x, y); g.scale(k, k);
  // 砂取りマット
  const mat = 'M56 -13H116Q120 -13 121 -9L125 10Q126 14 121 14H58Z';
  a.blur(mat, 'rgba(74,47,51,.35)', 4);
  a.path(mat, a.ramp(0, -13, 0, 14, '#a9a39a', '#bfb9ae'), '#7d766d', 1.2);
  let ribs = '';
  for (let i = 1; i < 6; i++) ribs += `M60 ${-13 + i * 4.5}H${117 + i}`;
  a.path(ribs, null, 'rgba(255,250,238,.45)', 1);
  a.soft(0, 13, 78, 13, 0.46);
  // 奥と左右の縁
  a.path('M-63 -4L-56 -31Q-55 -35 -50 -35H50Q55 -35 56 -31L63 -4L59 13H-59Z', a.ramp(0, -35, 0, 0, tone(color, 0.2), color), tone(color, -0.42));
  a.path('M-56 1L-51 -27Q-50 -30 -47 -30H47Q50 -30 51 -27L56 1Z', a.ramp(0, -30, 0, -14, tone(color, -0.34), tone(color, -0.18)), fade(tone(color, -0.5), 0.6), 1);
  const sand = 'M-56 3L-52.5 -18Q-26 -22 0 -19Q28 -16 52.5 -19L56 3Z';
  a.path(sand, a.ramp(0, -20, 0, 3, '#e3d6ba', '#f3ead6'), '#c3b18d', 1);
  a.clip(sand, () => {
    for (let i = 0; i < 130; i++) a.oval(fade(i % 3 ? '#b7a47f' : '#fffaf0', 0.6), rng.range(-55, 55), rng.range(-19, 3), rng.range(0.6, 1.3), 0.7);
    // 掘った跡
    a.oval('rgba(150,128,90,.32)', -20, -9, 13, 4.2); a.oval('#f5ecd8', -5, -8, 10, 4.4, 'rgba(180,160,120,.6)');
    a.oval('rgba(150,128,90,.24)', 29, -12, 8, 2.6);
  });
  // スコップは奥の縁に掛けておく
  a.path('M-41 -29L-46 -47', null, '#6f8fa0', 4);
  a.path('M-46 -47L-48 -53', null, '#4f6d7c', 5);
  a.path('M-46 -30L-36 -33L-33 -21Q-38 -17 -43 -19Z', '#86a7b7', '#4f6d7c', 1.2);
  a.path('M-41 -28l2.5 7M-38 -29l2.5 7', null, '#4f6d7c', 1);
  a.path(TRAY_FRONT, a.ramp(0, -4, 0, 16, tone(color, 0.3), color, tone(color, -0.12)), tone(color, -0.42));
  if (wooden) a.clip(TRAY_FRONT, () => a.path('M-63 4Q-20 2 10 5T63 4M-62 10Q-30 12 0 9T62 11', null, fade(tone(color, -0.6), 0.3), 1));
  a.paw(0, 8.5, 5.2, fade(tone(color, -0.5), 0.75));
  g.restore();
}

/** 器の正面。食べている猫の口元に重ねる。器の中央が x = 0 */
export const BOWL_FRONT = 'M-15.6 -4A15.6 5 0 0 0 15.6 -4L11.5 6Q11 8 8 8H-8Q-11 8 -11.5 6Z';
/** 敷物に並べた、餌(左)と水(右)の器。(x, y) は敷物の中央で、猫が立つ列。gap は中央から器まで */
export function dishes(a: Art, x: number, y: number, k: number, gap: number, color: string, cloth: string): void {
  const { g, rng } = a;
  g.save();
  g.translate(x, y); g.scale(k, k);
  const mat = 'M-39 -12H39Q43 -12 44 -9L48 11Q49 15 44 15H-44Q-49 15 -48 11L-44 -9Q-43 -12 -39 -12Z';
  a.blur(mat, 'rgba(74,47,51,.35)', 4);
  a.path(mat, a.ramp(0, -12, 0, 15, tone(cloth, -0.06), tone(cloth, 0.14)), tone(cloth, -0.4), 1.2);
  a.path('M-38 -9H38L43 11.5H-43Z', null, fade('#fffaf0', 0.6), 1.2);
  for (const side of [-1, 1]) {
    g.save();
    g.translate(side * gap, 0);
    a.soft(0, 7, 17, 4, 0.45);
    a.oval(tone(color, 0.3), 0, -4, 15.6, 5, tone(color, -0.42));
    if (side < 0) {
      a.oval('#7d5535', 0, -3.8, 13, 3.8);
      for (let i = 0; i < 34; i++) {
        const [u, v] = [rng.range(-1, 1), rng.range(0, 1)];
        a.oval(['#a8713f', '#bd8650', '#93602f'][i % 3], u * 11.5, -3 - v * 4.2 * (1 - u * u), 1.9, 1.4, 'rgba(84,52,28,.55)');
      }
    } else {
      a.oval(a.ramp(0, -8, 0, 0, '#8fc6dc', '#c9e8f0'), 0, -3.8, 13, 3.8);
      a.path('M-8 -4.6Q-4 -6.4 1 -6M4 -2.4Q7 -2.6 9 -3.6', null, 'rgba(255,255,255,.85)', 1.1);
    }
    a.path(BOWL_FRONT, a.ramp(0, -4, 0, 8, tone(color, 0.22), tone(color, -0.1)), tone(color, -0.42), 1.3);
    if (side < 0) a.paw(0, 4, 2.9, fade('#fffaf0', 0.95));
    else a.path('M0 0.2C0.6 1.8 2.6 3 2.6 4.6A2.6 2.4 0 0 1 -2.6 4.6C-2.6 3 -0.6 1.8 0 0.2Z', fade('#fffaf0', 0.95));
    g.restore();
  }
  g.restore();
}
