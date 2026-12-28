import { floorOf, PER_FLOOR, roomName, themeOf, type Theme } from '../sim/mansion';

type Ctx = CanvasRenderingContext2D;
export interface Size { w: number; h: number; floor: number }
export interface Door { x: number; y: number; w: number; h: number; to: number }
const INK = '#4c4440';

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
  if (f + 1 < floors) doors.push({ x: s.w * 0.1 - 40, y, w: 80, h: h / 2 - 3, to: place - 1 });
  if (f > 0) doors.push({ x: s.w * 0.1 - 40, y: y + h / 2 + 3, w: 80, h: h / 2 - 3, to: place + 1 });
  return doors;
}

class Pen {
  constructor(readonly g: Ctx) {}
  box(color: string, x: number, y: number, w: number, h: number, r = 5, line = true): void {
    const g = this.g;
    g.beginPath(); g.roundRect(x, y, w, h, r);
    g.fillStyle = color; g.fill();
    if (line) { g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); }
  }
  oval(color: string, x: number, y: number, rx: number, ry: number, line = false): void {
    const g = this.g;
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7);
    g.fillStyle = color; g.fill();
    if (line) { g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); }
  }
  path(d: string, color: string | null, width = 2, stroke = INK): void {
    const g = this.g;
    const p = new Path2D(d);
    if (color) { g.fillStyle = color; g.fill(p); }
    if (width) { g.strokeStyle = stroke; g.lineWidth = width; g.lineJoin = g.lineCap = 'round'; g.stroke(p); }
  }
  text(s: string, x: number, y: number, size: number, color = INK): void {
    const g = this.g;
    g.font = `700 ${size}px "Hiragino Maru Gothic ProN", "BIZ UDPGothic", Meiryo, sans-serif`;
    g.textAlign = 'center'; g.fillStyle = color; g.fillText(s, x, y);
  }
}

type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export const seasonOf = (month: number): Season =>
  month >= 3 && month <= 5 ? 'spring' : month >= 6 && month <= 8 ? 'summer' : month >= 9 && month <= 11 ? 'autumn' : 'winter';

function windowPane(p: Pen, x: number, y: number, w: number, h: number, season: Season): void {
  const g = p.g;
  p.box('#fff', x - 6, y - 6, w + 12, h + 12, 6);
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = { spring: '#cfe8f3', summer: '#9fd6f2', autumn: '#d9e4ec', winter: '#c9d5e0' }[season];
  g.fillRect(x, y, w, h);
  p.oval('rgba(255,255,255,.85)', x + w * 0.3, y + h * 0.28, w * 0.16, h * 0.08);
  p.oval('rgba(255,255,255,.85)', x + w * 0.42, y + h * 0.24, w * 0.13, h * 0.09);
  const leaf = { spring: '#f3b9c6', summer: '#5fa865', autumn: '#e08a3c', winter: '#f4f8fa' }[season];
  g.fillStyle = '#8a6a50'; g.fillRect(x + w * 0.74, y + h * 0.55, w * 0.045, h * 0.5);
  p.oval(leaf, x + w * 0.76, y + h * 0.5, w * 0.2, h * 0.24);
  p.oval(leaf, x + w * 0.62, y + h * 0.62, w * 0.13, h * 0.15);
  p.oval(leaf, x + w * 0.92, y + h * 0.64, w * 0.13, h * 0.15);
  if (season !== 'summer') {
    for (let i = 0; i < 9; i++) p.oval(leaf, x + w * ((i * 0.37) % 1), y + h * ((i * 0.61 + 0.1) % 1), 2.6, 2.2);
  }
  g.restore();
  p.path(`M${x + w / 2} ${y}v${h} M${x} ${y + h / 2}h${w}`, null, 4, '#fff');
  p.path(`M${x} ${y}h${w}v${h}h${-w}Z`, null, 2);
}

function shelf(p: Pen, x: number, base: number, w: number, h: number, seed: number): void {
  p.box('#b98557', x, base - h, w, h, 4);
  const colors = ['#c8553d', '#2f7f79', '#f4c542', '#6d86b3', '#8a9a5b', '#e7d9c3'];
  const rows = Math.max(2, Math.round(h / 48));
  for (let r = 0; r < rows; r++) {
    const top = base - h + 8 + (r * (h - 10)) / rows;
    const rh = (h - 10) / rows - 8;
    p.box('#8d603a', x + 7, top, w - 14, rh, 2, false);
    for (let bx = x + 10, i = r * 5 + seed; bx < x + w - 20; i++) {
      const bw = 7 + ((i * 7) % 5);
      const bh = rh * (0.62 + ((i * 13) % 7) / 20);
      p.box(colors[i % colors.length], bx, top + rh - bh, bw, bh, 1, false);
      bx += bw + (i % 6 === 5 ? 12 : 1.5);
    }
  }
}
function plant(p: Pen, x: number, base: number, k = 1): void {
  for (const a of [-0.9, -0.45, 0, 0.45, 0.9]) {
    p.g.save(); p.g.translate(x, base - 30 * k); p.g.rotate(a); p.oval('#5b9a63', 0, -26 * k, 8 * k, 27 * k, true); p.g.restore();
  }
  p.path(`M${x - 18 * k} ${base - 32 * k}h${36 * k}l${-5 * k} ${32 * k}h${-26 * k}Z`, '#c8553d');
}
function tower(p: Pen, x: number, base: number, h: number): void {
  p.box('#d9b98c', x - 6, base - h, 13, h, 2);
  p.box('#d9b98c', x + 44, base - h * 0.62, 13, h * 0.62, 2);
  p.box('#7fa9a3', x - 34, base - h - 8, 66, 12, 6);
  p.box('#7fa9a3', x + 18, base - h * 0.62 - 8, 66, 12, 6);
  p.box('#7fa9a3', x - 42, base - h * 0.32, 56, 11, 6);
  p.box('#6c938d', x - 44, base - 9, 136, 11, 4);
}

interface Look { wall: string; stripe: string; floor: string; seam: string }
const LOOKS: Record<Theme, Look> = {
  居間: { wall: '#cfe3df', stripe: '#c3dad5', floor: '#d6ae7e', seam: '#c59a69' },
  和室: { wall: '#e3dcc4', stripe: '#dad2b7', floor: '#c5c98d', seam: '#7d8a52' },
  ひだまり: { wall: '#f6e3a6', stripe: '#f2db94', floor: '#e2bf92', seam: '#d0a977' },
  遊び部屋: { wall: '#bcdcec', stripe: '#afd3e6', floor: '#e3c6a4', seam: '#d2b28d' },
  図書室: { wall: '#c4d0b4', stripe: '#b8c6a7', floor: '#b98a60', seam: '#a5774f' },
  寝室: { wall: '#cfcfe6', stripe: '#c4c4de', floor: '#cdb39c', seam: '#bb9f87' },
};

function base(p: Pen, s: Size, l: Look): void {
  const g = p.g;
  g.fillStyle = l.wall; g.fillRect(0, 0, s.w, s.floor);
  g.fillStyle = l.stripe;
  for (let x = 0; x < s.w; x += 44) g.fillRect(x, 0, 22, s.floor);
  g.fillStyle = l.floor; g.fillRect(0, s.floor, s.w, s.h - s.floor);
}
function planks(p: Pen, s: Size, seam: string): void {
  let y = s.floor;
  for (let i = 0; y < s.h; i++) {
    const h = 26 + i * 7;
    p.path(`M0 ${y + h}h${s.w}`, null, 1.5, seam);
    for (let x = (i % 2) * 110 + 60; x < s.w; x += 220) p.path(`M${x} ${y}v${h}`, null, 1.5, seam);
    y += h;
  }
}

function furnish(p: Pen, s: Size, theme: Theme, season: Season, room: number): void {
  const { w, h, floor } = s;
  const depth = h - floor;
  const wh = floor * 0.46;
  const rug = (c1: string, c2: string, y = 0.55, rx = 0.3) => {
    p.oval(c1, w * 0.45, floor + depth * y, w * rx, depth * 0.24, true);
    p.oval(c2, w * 0.45, floor + depth * y, w * rx * 0.8, depth * 0.18);
  };
  switch (theme) {
    case '居間':
      windowPane(p, w * 0.12, floor * 0.16, w * 0.24, wh, season);
      rug('#e9efe9', '#d3e3de');
      p.box('#c8553d', w * 0.42, floor - 82, w * 0.27, 62, 14);
      p.box('#d66a50', w * 0.4, floor - 44, w * 0.31, 48, 12);
      p.box('#f4c542', w * 0.45, floor - 70, 34, 32, 7);
      plant(p, w * 0.06, floor + 6);
      break;
    case '和室': {
      const cols = Math.max(2, Math.round(w / 260));
      p.path(Array.from({ length: cols + 1 }, (_, i) => `M${(w * i) / cols} ${floor}L${w / 2 + ((w * i) / cols - w / 2) * 1.35} ${h}`).join('')
        + `M0 ${floor + depth * 0.4}h${w}`, null, 6, '#7d8a52');
      for (let i = 0; i < 2; i++) { // 障子
        const [x, y, sw, sh] = [w * (0.1 + i * 0.17), floor * 0.14, w * 0.165, floor * 0.86 - 4];
        p.box('#fbf8ee', x, y, sw, sh, 2);
        p.path(`M${x + sw / 3} ${y}v${sh}m${sw / 3} ${-sh}v${sh}M${x} ${y + sh * 0.25}h${sw}m${-sw} ${sh * 0.25}h${sw}m${-sw} ${sh * 0.25}h${sw}`, null, 2.5, '#a87d55');
      }
      p.box('#efe7d2', w * 0.56, floor * 0.12, 44, floor * 0.52, 2); // 掛け軸
      p.path(`M${w * 0.56 + 14} ${floor * 0.42}q8 -26 16 0 M${w * 0.56 + 10} ${floor * 0.46}h24`, null, 4, '#5a5048');
      if (season === 'winter') { // こたつ
        p.path(`M${w * 0.6} ${floor + 16}h150l26 40h-202Z`, '#c8553d'); p.box('#a87d55', w * 0.6 - 8, floor + 4, 166, 14, 4);
      } else { p.box('#a87d55', w * 0.6, floor + 6, 150, 13, 4); p.box('#8d603a', w * 0.6 + 10, floor + 19, 10, 18, 2); p.box('#8d603a', w * 0.6 + 130, floor + 19, 10, 18, 2); }
      break;
    }
    case 'ひだまり':
      windowPane(p, w * 0.08, floor * 0.12, w * 0.3, floor * 0.68, season);
      windowPane(p, w * 0.44, floor * 0.12, w * 0.3, floor * 0.68, season);
      p.path(`M${w * 0.08} ${floor + 8}h${w * 0.3}l${w * 0.09} ${depth * 0.62}h${-w * 0.36}Z M${w * 0.44} ${floor + 8}h${w * 0.3}l${w * 0.11} ${depth * 0.62}h${-w * 0.36}Z`, 'rgba(255,240,170,.55)', 0);
      plant(p, w * 0.41, floor + 8, 1.1);
      plant(p, w * 0.04, floor + 8, 0.9);
      break;
    case '遊び部屋':
      windowPane(p, w * 0.1, floor * 0.16, w * 0.2, wh, season);
      tower(p, w * 0.5, floor + 10, floor * 0.74);
      rug('#f4c542', '#f8d876');
      p.path(`M${w * 0.12} ${floor + 22}v-30h70v30Z`, '#d66a50'); // おもちゃ箱
      p.oval('#2f7f79', w * 0.12 + 20, floor - 10, 11, 11, true);
      p.oval('#fbf8ee', w * 0.12 + 46, floor - 11, 12, 12, true);
      break;
    case '図書室':
      shelf(p, w * 0.06, floor + 2, w * 0.24, floor * 0.84, room);
      shelf(p, w * 0.32, floor + 2, w * 0.16, floor * 0.84, room + 3);
      windowPane(p, w * 0.55, floor * 0.16, w * 0.2, wh, season);
      p.box('#8a9a5b', w * 0.57, floor - 60, 92, 66, 16);
      p.box('#a3b375', w * 0.57 + 8, floor - 24, 76, 32, 9);
      rug('#a5574a', '#b96a5c');
      break;
    case '寝室':
      windowPane(p, w * 0.52, floor * 0.16, w * 0.22, wh, season);
      p.box('#a87d55', w * 0.05, floor - 84, w * 0.4, 88, 12);
      p.box('#fbf8ee', w * 0.07, floor - 44, w * 0.36, 40, 10);
      p.box('#6d86b3', w * 0.17, floor - 48, w * 0.27, 62, 10);
      p.box('#fff', w * 0.08, floor - 62, w * 0.08, 28, 10);
      p.box('#8d603a', w * 0.48, floor - 34, 40, 38, 4);
      p.path(`M${w * 0.48 + 20} ${floor - 34}v-16m-14 0h28l-6 -20h-16Z`, '#f4c542');
      rug('#e4e4f1', '#f0f0f8', 0.6, 0.26);
      break;
  }
}

function door(p: Pen, d: Door, label: string): void {
  p.box('#efe9dc', d.x - 7, d.y - 7, d.w + 14, d.h + 7, 4);
  p.box('#2f7f79', d.x, d.y, d.w, d.h, 3);
  p.box('#cfe3df', d.x + d.w / 2 - 14, d.y + 16, 28, 24, 3);
  p.oval('#f4c542', d.x + d.w - 12, d.y + d.h * 0.52, 4, 4, true);
  p.box('#21585a', d.x + d.w / 2 - 15, d.y + d.h - 30, 30, 30, 12); // 猫用の出入り口
  p.box('#fff', d.x + d.w / 2 - 38, d.y - 32, 76, 20, 4);
  p.text(label, d.x + d.w / 2, d.y - 17, 13);
}

/** 動かない背景を描く。大きさか季節が変わるまで使い回せる */
export function drawPlace(g: Ctx, s: Size, place: number, rooms: number, season: Season): void {
  const p = new Pen(g);
  const doors = doorsOf(place, rooms, s);
  if (place >= 0) {
    const theme = themeOf(place);
    base(p, s, LOOKS[theme]);
    if (theme !== '和室') planks(p, s, LOOKS[theme].seam);
    p.box('#fff', -4, s.floor - 10, s.w + 8, 11, 0);
    furnish(p, s, theme, season, place);
    for (const d of doors) door(p, d, '廊下へ');
    return;
  }
  base(p, s, { wall: '#dfe6df', stripe: '#dfe6df', floor: '#b9c4bd', seam: '' });
  p.box('#2f6f73', -4, s.floor * 0.72, s.w + 8, s.floor * 0.28, 0);
  p.box('#fff', -4, s.floor - 9, s.w + 8, 10, 0);
  for (let i = 0; i < 12; i++) p.path(`M${(s.w * i) / 11} ${s.floor}L${s.w / 2 + ((s.w * i) / 11 - s.w / 2) * 1.5} ${s.h}`, null, 1.5, '#a5b2aa');
  const f = floorOf(place);
  p.box('#c8553d', -4, s.floor + (s.h - s.floor) * 0.34, s.w + 8, (s.h - s.floor) * 0.34, 0);
  p.box('#d8705a', -4, s.floor + (s.h - s.floor) * 0.38, s.w + 8, (s.h - s.floor) * 0.26, 0, false);
  for (const d of doors) {
    if (d.to >= 0) { door(p, d, roomName(d.to)); continue; }
    const up = floorOf(d.to) > f;
    p.box('#8b968f', d.x, d.y, d.w, d.h, 3);
    const n = 5;
    for (let i = 0; i < n; i++) {
      const k = up ? i : n - 1 - i;
      p.box('#eef1ec', d.x + (d.w * i) / n, d.y + d.h - (d.h * (k + 1)) / (n + 1), d.w / n, (d.h * (k + 1)) / (n + 1), 0);
    }
    p.box('#f4c542', d.x + 8, d.y + 6, d.w - 16, 20, 4);
    p.text(`${floorOf(d.to) + 1}階へ${up ? '▲' : '▼'}`, d.x + d.w / 2, d.y + 21, 12);
  }
}
