import { HEAD_H, HEAD_W, silhouette, tailPoint, type Bones } from './bones';
import { EYES, REACH, WHITE, type Skin } from './skin';

export type Ctx = CanvasRenderingContext2D;
const { sin, PI, abs } = Math;
const TAU = PI * 2;
/** 輪郭線の太さ */
const LINE = 2.1;

export type Eyes = 'open' | 'closed' | 'happy' | 'half' | 'wide';
export interface Face { eyes?: Eyes; mouth?: 'w' | 'open' | 'tongue'; look?: [number, number]; down?: boolean; /** 後ろ姿。頭は背中の向こうにある */ behind?: boolean; /** 足裏をこちらへ向けているか */ soles?: boolean }
export type AgeClass = 'kitten' | 'adult' | 'senior';

export function line(g: Ctx, path: Path2D, width: number, color: string): void {
  g.strokeStyle = color; g.lineWidth = width; g.lineJoin = g.lineCap = 'round';
  g.stroke(path);
}

/** 足の輪郭。付け根は開いたままにして、体に溶け込ませる */
function limbPath(l: number[], from = 0): Path2D {
  const [x, y, r, fx, fy, fr] = l;
  const a = Math.atan2(fy - y, fx - x);
  const [nx, ny] = [-sin(a), Math.cos(a)];
  const [sx, sy, sr] = [x + (fx - x) * from, y + (fy - y) * from, r + (fr - r) * from];
  const p = new Path2D();
  p.moveTo(sx + nx * sr, sy + ny * sr);
  p.lineTo(fx + nx * fr, fy + ny * fr);
  p.arc(fx, fy, fr, a + PI / 2, a - PI / 2, true);
  p.lineTo(sx - nx * sr, sy - ny * sr);
  return p;
}

/** 足の縞の、足先からの距離 */
const BANDS = [2.6, 8, 13.4, 18.8];

/** 骨組みに毛皮を着せて描く。between は小物の手前側で、箱から出した前足だけがその上に来る */
export function drawBody(g: Ctx, skin: Skin, b: Bones, face: Face, age: AgeClass, t: number, between?: () => void): void {
  const outline = skin.outline;
  const shape = silhouette(b);
  // 模様は体全体で 1 枚。部位ごとに分けないので、つなぎ目ができない
  const coat = (clip: Path2D, bare = false) => {
    g.save();
    g.clip(clip);
    if (!bare) { g.fillStyle = skin.base; g.fillRect(-150, -150, 300, 160); }
    for (const c of b.coats) {
      const [x, y, rx, ry, rot] = c.frame;
      const [ex, ey] = REACH[c.layout];
      g.save();
      g.globalAlpha *= c.alpha;
      g.translate(x, y); g.rotate(rot); g.scale(Math.sign(rx) || 1, 1);
      g.drawImage(skin.texture(c.layout, bare), -abs(rx) * ex, -ry * ey, abs(rx) * ex * 2, ry * ey * 2);
      g.restore();
    }
    g.restore();
  };
  // 足の縞。足先からの距離で決めるので、足を動かしても縞は足から離れない
  const bands = (l: number[]) => {
    if (!skin.striped) return;
    const [x, y, r, fx, fy, fr] = l;
    const [dx, dy, len] = [fx - x, fy - y, Math.hypot(fx - x, fy - y)];
    const rest = Math.hypot(l[9] - x, l[10] - y);
    if (len < 6 || rest < 9) return; // 体にしまった短い足
    const c = b.coats[b.coats.length - 1].alpha < 0.5 ? b.coats[0] : b.coats[b.coats.length - 1];
    const [cx, cy, rx, ry, rot] = c.frame;
    const [cos, si] = [Math.cos(rot), sin(rot)];
    const reach = l[6] > 0.02 ? l[6] : 0.66;
    for (const d of BANDS) {
      const k = d / rest;
      const show = Math.min(1, (reach * rest - d) / 1.5);
      if (show <= 0 || k < skin.sock) continue;
      const [px, py] = [l[9] + (x - l[9]) * k - cx, l[10] + (y - l[10]) * k - cy];
      const color = skin.band(c.layout, (px * cos + py * si) / rx, (py * cos - px * si) / ry);
      if (!color) continue;
      const [mx, my, w] = [fx - dx * k, fy - dy * k, fr + (r - fr) * k];
      const [ux, uy] = [dx / len, dy / len];
      g.save();
      g.globalAlpha *= show;
      g.strokeStyle = color; g.lineWidth = 2.3; g.lineCap = 'butt';
      g.beginPath();
      g.moveTo(mx - uy * w, my + ux * w);
      g.quadraticCurveTo(mx + ux * 2.2, my + uy * 2.2, mx + uy * w, my - ux * w);
      g.stroke();
      g.restore();
    }
  };
  // 靴下。足の骨組みに沿って塗るので、どの仕草でも足先だけが白い
  const sock = (l: number[]) => {
    if (!skin.sock || Math.hypot(l[3] - l[0], l[4] - l[1]) < 4) return;
    g.fillStyle = WHITE;
    g.fill(limbPath(l, 1 - skin.sock));
  };
  // 肉球。足を上げきるまでは薄く、床に着いた足には描かない
  const soles = (l: number[], i: number) => {
    const up = Math.min(1, (l[1] - l[4] - 3) / 5);
    if (!face.soles || up <= 0) return;
    g.save();
    g.globalAlpha *= up;
    g.translate(l[3], l[4]);
    g.rotate(Math.atan2(l[4] - l[1], l[3] - l[0]) + PI / 2);
    g.scale(l[5] / 5.6, l[5] / 5.6);
    skin.pads[i].forEach((color, k) => {
      g.fillStyle = color;
      g.beginPath();
      if (k === 0) g.ellipse(0, 1.5, 2.5, 1.9, 0, 0, TAU);
      else g.ellipse([-3.1, -1.1, 1.1, 3.1][k - 1], [-1.1, -2.8, -2.8, -1.1][k - 1], 0.95, 1.15, 0, 0, TAU);
      g.fill();
    });
    g.restore();
  };
  const limb = (l: number[]) => {
    if (l[7]) { coat(limbPath(l)); if (skin.striped) coat(limbPath(l, 1 - (l[6] || 0.7)), true); bands(l); sock(l); } // 体の前に出した足だけ、顔や小物の上から塗り直す
    line(g, limbPath(l, 1 - l[6]), LINE, outline);
    if (l[7]) soles(l, b.legs.indexOf(l));
  };

  // 奥の足は胴の後ろに置き、少し暗くして左右を見分けられるようにする
  const legs = [...b.legs].sort((p, q) => q[8] - p[8]); // 遠い足から描く
  for (const l of legs) {
    if (l[8] <= 0.5) continue;
    const p = limbPath(l);
    line(g, p, LINE * 2, outline);
    coat(p);
    bands(l);
    sock(l);
    g.fillStyle = `rgba(60,40,60,${0.2 * Math.min(1, (l[8] - 0.5) / 0.45)})`;
    g.fill(p);
  }
  line(g, shape, LINE * 2, outline);
  coat(shape);
  g.save();
  g.clip(shape);
  for (const l of b.legs) if (!l[7] && l[8] <= 0.5) sock(l);
  g.restore();
  const near = b.tail[9] > 1.5; // 後ろ姿では、しっぽがいちばん手前に来る
  const tail = (over: boolean) => {
    const n = 24;
    const start = over ? 2 : 3;
    const w = b.tail[8];
    const seg = (from: number, to: number) => {
      const p = new Path2D();
      for (let i = from; i < to; i++) p.lineTo(...tailPoint(b.tail, i / n));
      p.lineTo(...tailPoint(b.tail, to / n));
      return p;
    };
    if (over) line(g, seg(start + (near ? 3 : 2), n), w + LINE * 2, outline);
    g.save();
    if (!over) g.clip(shape);
    for (let i = start; i < n; i++) {
      g.globalAlpha = (over ? 1 : b.tail[9] > 0.5 ? 0 : 1) * (near ? 1 : Math.min(1, (i - start + 1) / 4)) * alpha;
      g.strokeStyle = skin.tail[Math.floor((i / n) * 12)];
      g.lineWidth = w + (over ? 0 : 1.5);
      g.lineCap = i === n - 1 ? 'round' : 'butt';
      g.stroke(seg(i, Math.min(n, i + 1.5)));
    }
    g.restore();
  };
  const alpha = g.globalAlpha;
  tail(false);
  for (const l of legs) {
    if (l[7] || l[8] > 0.5) continue;
    // もっと手前の足に隠れるところには、線を引かない
    g.save();
    for (const o of legs) if (!o[7] && o[8] < l[8] - 0.05) {
      const outside = new Path2D();
      outside.rect(-200, -200, 400, 400);
      outside.addPath(limbPath(o));
      g.clip(outside, 'evenodd');
    }
    bands(l);
    if (l[6] > 0.02) limb(l);
    g.restore();
  }
  b.legs.forEach((l, i) => { if (!l[7]) soles(l, i); });
  if (b.tail[9] > 0.5 && !near) tail(true);
  drawHead(g, skin, b, face, age, t, shape);
  if (near) tail(true);
  for (const l of b.legs) if (l[7] === 1) limb(l);
  between?.();
  for (const l of b.legs) if (l[7] === 2) limb(l);
}

const EAR = 'M-11 3 Q-5 -9 4.6 -20.6 Q6.4 -22.4 7.6 -20 Q11.6 -9 7 8 Z';
const INNER = 'M-3.5 -3 Q0 -9 5.2 -15.2 Q8.4 -7 7 1 Z';

function drawHead(g: Ctx, skin: Skin, b: Bones, o: Face, age: AgeClass, t: number, shape: Path2D): void {
  const [x, y, rot, s] = b.head;
  const pose = () => { g.translate(x, y); g.rotate(rot); g.scale(s, s); };
  const [ex, ey] = REACH.head;
  const fur = () => {
    g.drawImage(skin.texture(o.behind ? 'hood' : o.down ? 'nape' : 'head'), -HEAD_W * ex, -HEAD_H * ey, HEAD_W * ex * 2, HEAD_H * ey * 2);
  };
  // 頭の毛色は、首のあたりで体の毛色へ溶けていく
  g.save(); g.clip(shape); pose(); fur(); g.restore();
  g.save();
  pose();
  const twitch = sin(t * 1.3 + skin.seed) > 0.97 ? sin(t * 40) * 0.12 : 0;
  for (const side of [-1, 1]) {
    g.save();
    g.translate(15.5 * side, -14);
    g.scale(side, 1);
    g.rotate(twitch);
    const ear = new Path2D(EAR);
    line(g, ear, (LINE * 2) / s, skin.outline);
    g.fillStyle = skin.ears[side < 0 ? 0 : 1];
    g.fill(ear);
    if (!o.down) { g.fillStyle = skin.inner[side < 0 ? 0 : 1]; g.fill(new Path2D(INNER)); }
    g.restore();
  }
  g.save();
  const skull = new Path2D();
  skull.ellipse(0, 0, HEAD_W - 0.4, HEAD_H, 0, 0, TAU);
  g.clip(skull);
  // 後ろ姿では、首から下を塗り直さず、背中の毛並みへ溶け込ませる
  if (o.behind) { const top = new Path2D(); top.rect(-HEAD_W, -HEAD_H, HEAD_W * 2, HEAD_H * 1.08); g.clip(top); }
  fur();
  g.restore();
  if (!o.down) drawFace(g, skin, o, age, t, b.head);
  g.restore();
}

function drawFace(g: Ctx, skin: Skin, o: Face, age: AgeClass, t: number, head: number[]): void {
  const inkOf = (dark: boolean) => (dark ? '#f3e6d6' : '#4a3a36');
  const mouthInk = inkOf(skin.darkMuzzle);
  const [lx, ly] = o.look ?? [0, 0];
  let eyes: Eyes = o.eyes ?? 'open';
  if (sin(t * 0.9 + skin.seed) > 0.985 && eyes !== 'happy') eyes = 'closed';
  if (age === 'senior' && eyes === 'open') eyes = 'half';
  for (const side of [-1, 1]) {
    const [cx, cy] = [12.5 * side + lx, 2 + ly];
    const dark = skin.darkEyes[side < 0 ? 0 : 1];
    const ink = inkOf(dark);
    if (eyes === 'closed' || eyes === 'happy') {
      const d = eyes === 'happy' ? -4 : 4;
      line(g, new Path2D(`M${cx - 4.6} ${cy + (d < 0 ? 2 : 0)} q4.6 ${d * 1.4} 9.2 0`), 1.9, ink);
      continue;
    }
    // 目は目の色の点。明るい毛の上では濃く、暗い毛の上では明るくする。
    // 片側だけ暗い顔でも、左右で違う色に見えないよう明るさをそろえる
    const vivid = skin.darkEyes[0] || skin.darkEyes[1];
    g.fillStyle = EYES[skin.eyes[side < 0 ? 0 : 1]][vivid ? 0 : 1];
    const [rx, ry] = eyes === 'wide' ? [3.3, 4] : eyes === 'half' ? [2.9, 1.9] : [2.9, 3.5];
    g.beginPath();
    g.ellipse(cx, cy + (eyes === 'half' ? 0.8 : 0), rx, ry, 0, 0, TAU);
    g.fill();
    if (!dark) { g.strokeStyle = ink; g.lineWidth = 1.2; g.stroke(); }
    if (eyes === 'half') line(g, new Path2D(`M${cx - 3.9} ${cy - 1.2} h7.8`), 1.7, ink);
  }
  g.fillStyle = 'rgba(240,120,110,.24)';
  for (const side of [-1, 1]) { g.beginPath(); g.ellipse(20 * side + lx, 10.5 + ly, 4.2, 2.6, 0, 0, TAU); g.fill(); }

  // ヒゲ。左右に 3 本ずつ、頬から顔の外まで伸ばす
  const sway = sin(t * 1.7 + skin.seed) * 0.5;
  for (const side of [-1, 1]) {
    const whiskers = new Path2D();
    for (const [y, tip] of [[7.5, 3.5], [10.8, 10.8], [14, 18]]) {
      const [x0, y0, x1, y1] = [20.5 * side + lx * 0.6, y + ly * 0.6, 39.5 * side, tip + sway];
      // 頭を横にして寝ているときは、床(y = 0)に当たるところで止める
      const height = (px: number, py: number) => head[1] + (px * sin(head[2]) + py * Math.cos(head[2])) * head[3];
      const [from, to] = [height(x0, y0), height(x1, y1)];
      const k = to > 0 ? Math.max(0, from / (from - to)) : 1;
      const at = (a: number, b: number) => a + (b - a) * k;
      whiskers.moveTo(x0, y0);
      whiskers.quadraticCurveTo(at(x0, 30 * side), at(y0, (y + tip) / 2 - 1.4), at(x0, x1), at(y0, y1));
    }
    line(g, whiskers, 1.1, skin.outline);
    if (skin.darkCheeks[side < 0 ? 0 : 1]) {
      // 暗い顔の上では明るい線にする
      const skull = new Path2D();
      skull.ellipse(0, 0, HEAD_W, HEAD_H, 0, 0, TAU);
      g.save(); g.clip(skull); line(g, whiskers, 1.1, inkOf(true)); g.restore();
    }
  }

  const [mx, my] = [lx * 1.25, 8 + ly * 1.2];
  if (o.mouth === 'open' || o.mouth === 'tongue') {
    g.fillStyle = o.mouth === 'open' ? '#c9605c' : '#ee8d8b';
    g.beginPath(); g.ellipse(mx, my + 5.2, o.mouth === 'open' ? 3.4 : 2.6, 3.6, 0, 0, TAU); g.fill();
  }
  line(g, new Path2D(`M${mx - 4.6} ${my + 2.4} q2.3 3.2 4.6 0 q2.3 3.2 4.6 0`), 1.5, mouthInk);
  g.fillStyle = skin.nose;
  g.fill(new Path2D(`M${mx - 2.4} ${my - 1} q2.4 -1.5 4.8 0 q-.7 2.6 -2.4 2.8 q-1.7 -.2 -2.4 -2.8Z`));
}
