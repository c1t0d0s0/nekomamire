import { Rng } from '../rng';
import { monthOf } from '../sim/clock';
import { floorOf, PER_FLOOR, type Mansion } from '../sim/mansion';
import { ageDays, RETIRE_DAYS, type Cat, type World } from '../sim/world';
import { doorsOf, drawPlace, seasonOf, sizeFor, type Size } from './room';
import { AGES, drawCat, JUMP_TIME, Motion, POSES, RUN_SPEED, WALK_SPEED, type AgeClass, type PoseId } from './poses';
import type { Skin } from './skin';
import { skinOfCat } from './skins';

export const ageClass = (days: number): AgeClass => (days < 210 ? 'kitten' : days < RETIRE_DAYS ? 'adult' : 'senior');

/** 画面にいる 1 匹。x, y は床の範囲を 0〜1 で表す */
interface Actor {
  id: number; cat: Cat; skin: Skin; x: number; y: number; left: boolean; pose: PoseId; t: number; until: number;
  goal?: { x: number; y: number; run: boolean }; then?: { pose: PoseId; with: Actor };
  partner?: Actor; hiddenBy?: Actor; leaving: boolean; shown: number; motion: Motion;
  /** 取っておいた絵。ゆっくりした仕草は毎コマ描き直さない */
  still?: { canvas: HTMLCanvasElement; key: string; at: number };
}
const WEIGHTS: Record<AgeClass, [PoseId, number][]> = {
  kitten: [['jump', 3], ['ball', 4], ['wand', 4], ['wrestle', 5], ['sit', 3], ['ammonite', 3], ['hesoten', 2], ['cuddle', 2], ['scratch', 1], ['box', 1], ['gomen', 1]],
  adult: [['sit', 5], ['loaf', 5], ['groom', 4], ['stretch', 2], ['scratch', 3], ['wand', 2], ['ball', 2], ['jump', 2], ['wrestle', 2],
    ['cuddle', 4], ['ammonite', 4], ['gomen', 2], ['hesoten', 3], ['side', 3], ['box', 3]],
  senior: [['sit', 4], ['loaf', 8], ['groom', 3], ['stretch', 1], ['cuddle', 4], ['ammonite', 7], ['gomen', 4], ['hesoten', 2], ['side', 5], ['box', 3]],
};
/** 1 匹(または 1 組)の絵が収まる範囲 */
const REACH_X = 100;
const REACH_UP = 116;
const DOOR = { x: 0.9, y: 0 };

export class Scene {
  place = 0;
  selected = -1;
  size: Size = { w: 900, h: 600, floor: 240 };
  private actors = new Map<number, Actor>();
  private rng = new Rng(Date.now());
  private clock = 0;
  private openedAt = 0;
  private frames = 0;
  private bg?: { canvas: HTMLCanvasElement; key: string };
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(readonly canvas: HTMLCanvasElement, readonly world: World, readonly mansion: Mansion) {}

  show(place: number): void {
    this.place = place;
    this.openedAt = this.clock;
    this.actors.clear();
    if (place >= 0) for (const id of this.mansion.catsIn(place)) this.enter(id, false);
  }

  private enter(id: number, fromDoor: boolean): void {
    const cat = this.world.cats[id];
    const mother = this.actors.get(cat.mother);
    const a: Actor = { id, cat, skin: skinOfCat(cat), x: 0, y: 0, left: this.rng.chance(0.5), pose: 'sit', t: this.rng.range(0, 60), until: 0, leaving: false, shown: 0, motion: new Motion() };
    if (fromDoor && !(mother && ageDays(this.world, cat) < 5)) [a.x, a.y] = [DOOR.x, DOOR.y];
    else if (mother && ageDays(this.world, cat) < 90) {
      a.x = clamp(mother.x + this.rng.range(-0.09, 0.09));
      a.y = clamp(mother.y + this.rng.range(-0.08, 0.12));
    } else [a.x, a.y] = this.spot();
    this.actors.set(id, a);
    if (fromDoor && a.y === DOOR.y) this.wander(a); else this.settle(a);
    a.until = this.clock + this.rng.range(1, 14);
  }

  /** ほかの猫から離れた場所を選ぶ */
  private spot(): [number, number] {
    let best: [number, number] = [0.5, 0.5];
    let far = -1;
    const { w, h, floor } = this.size;
    for (let i = 0; i < 8; i++) {
      const [x, y] = [this.rng.range(0.07, 0.93), this.rng.range(0.06, 1)];
      let d = 9;
      for (const o of this.actors.values()) {
        const [ox, oy] = o.goal ? [o.goal.x, o.goal.y] : [o.x, o.y];
        d = Math.min(d, Math.hypot((x - ox) * w, (y - oy) * (h - floor) * 1.4) / 100);
      }
      if (d > far) { far = d; best = [x, y]; }
    }
    return best;
  }
  private wander(a: Actor): void {
    const [x, y] = this.spot();
    const age = ageClass(ageDays(this.world, a.cat));
    this.go(a, x, y, this.rng.chance({ kitten: 0.55, adult: 0.25, senior: 0.03 }[age]));
  }
  private go(a: Actor, x: number, y: number, run: boolean): void {
    if (this.still.matches) { a.x = x; a.y = y; this.arrive(a); return; }
    a.goal = { x, y, run };
    a.pose = run ? 'run' : 'walk';
    a.left = x < a.x;
  }
  private arrive(a: Actor): void {
    a.goal = undefined;
    const plan = a.then;
    a.then = undefined;
    if (a.leaving) { this.actors.delete(a.id); return; }
    if (plan && this.idle(plan.with)) {
      a.pose = plan.pose; a.t = 0; a.partner = plan.with; plan.with.hiddenBy = a;
      a.x = (a.x + plan.with.x) / 2; a.y = plan.with.y;
      a.until = this.clock + this.rng.range(8, 18);
    } else this.settle(a);
  }
  private idle(o: Actor): boolean { return this.actors.get(o.id) === o && !o.goal && !o.partner && !o.hiddenBy && !o.leaving; }

  private settle(a: Actor): void {
    const age = ageClass(ageDays(this.world, a.cat));
    const list = WEIGHTS[age];
    let n = this.rng.next() * list.reduce((s, [, k]) => s + k, 0);
    const pose = list.find(([, k]) => (n -= k) < 0)![0];
    a.pose = pose;
    a.t = 0;
    a.until = this.clock + (pose === 'jump' ? JUMP_TIME * (1 + this.rng.int(3)) : POSES[pose].kind === '寝姿' ? this.rng.range(14, 40) : this.rng.range(5, 13));
    if (!POSES[pose].duo) return;
    a.pose = 'sit';
    const mates = [...this.actors.values()].filter((o) => o !== a && this.idle(o) && ageClass(ageDays(this.world, o.cat)) === age);
    if (!mates.length) return;
    const mate = (pose === 'cuddle' && mates.find((o) => o.id === a.cat.mate)) || this.rng.pick(mates);
    a.then = { pose, with: mate };
    mate.until = Math.max(mate.until, this.clock + 12);
    this.go(a, clamp(mate.x + (a.x < mate.x ? -0.04 : 0.04)), mate.y, false);
  }
  private release(a: Actor): void {
    const o = a.partner;
    a.partner = undefined;
    if (!o) return;
    o.hiddenBy = undefined;
    const gap = 26 / this.size.w;
    [a.x, o.x] = [clamp(a.x - gap), clamp(a.x + gap)];
    o.y = a.y;
    o.pose = 'sit';
    o.until = this.clock + 2;
  }

  private update(dt: number): void {
    this.clock += dt;
    if (this.place < 0) return;
    const here = new Set(this.mansion.catsIn(this.place));
    for (const id of here) if (!this.actors.has(id)) this.enter(id, true);
    for (const a of [...this.actors.values()]) {
      if (!here.has(a.id) && !a.leaving) {
        if (a.hiddenBy) this.release(a.hiddenBy);
        this.release(a);
        a.leaving = true; a.then = undefined;
        this.go(a, DOOR.x, DOOR.y, true);
      } else if (here.has(a.id) && a.leaving) { a.leaving = false; this.settle(a); }
      if (a.hiddenBy) continue;
      if (a.goal) {
        const { w, h, floor } = this.size;
        const [dx, dy] = [(a.goal.x - a.x) * w, (a.goal.y - a.y) * (h - floor)];
        const d = Math.hypot(dx, dy);
        // 足の運びを進んだ距離に合わせ、床の上を滑らないようにする
        const age = ageClass(ageDays(this.world, a.cat));
        const speed = (a.goal.run ? 175 : 50) * (age === 'kitten' ? 0.8 : age === 'senior' ? 0.8 : 1);
        const go = speed * dt;
        a.t += go / (this.spotOf(a).k * AGES[age].scale * (a.goal.run ? RUN_SPEED : WALK_SPEED));
        if (d <= go) { a.x = a.goal.x; a.y = a.goal.y; this.arrive(a); } else { a.x += ((dx / d) * go) / w; a.y += ((dy / d) * go) / (h - floor); }
        continue;
      }
      a.t += this.still.matches ? 0 : dt;
      if (this.clock > a.until) {
        this.release(a);
        if (this.rng.chance(0.45)) this.wander(a); else this.settle(a);
      }
    }
  }

  private corridor(): Actor[] {
    const list: Actor[] = [];
    const f = floorOf(this.place);
    const at = (p: number) => (p >= 0 && floorOf(p) === f ? 0.3 + (p % PER_FLOOR) * 0.19 : 0.1);
    for (const [id, trip] of this.mansion.trips) {
      if (this.mansion.place[id] !== this.place) continue;
      let a = this.actors.get(id);
      if (!a) {
        const cat = this.world.cats[id];
        a = { id, cat, skin: skinOfCat(cat), x: 0, y: 0.12 + ((id * 0.618) % 1) * 0.75, left: false, pose: 'walk', t: id, until: 0, leaving: false, shown: 0, motion: new Motion() };
        this.actors.set(id, a);
      }
      const k = clamp((this.mansion.clock - trip.start) / (trip.end - trip.start), 0, 1);
      const [x0, x1] = [at(trip.from), at(trip.to)];
      const lag = ageDays(this.world, a.cat) < 90 ? (((id * 0.37) % 1) - 0.5) * 0.1 : 0;
      a.x = clamp(x0 + (x1 - x0) * k + lag);
      a.left = x1 < x0;
      const age = ageClass(ageDays(this.world, a.cat));
      a.t = this.still.matches ? 0 : id + ((a.left ? 1 - a.x : a.x) * this.size.w) / (this.spotOf(a).k * AGES[age].scale * WALK_SPEED);
      list.push(a);
    }
    for (const id of this.actors.keys()) if (this.mansion.place[id] !== this.place) this.actors.delete(id);
    return list;
  }

  private spotOf(a: Actor): { x: number; y: number; k: number } {
    const { w, h, floor } = this.size;
    return { x: a.x * w, y: floor + 16 + a.y * (h - floor - 26), k: 0.8 + a.y * 0.28 };
  }

  frame(dt: number): void {
    this.update(dt);
    this.frames++;
    const { canvas, world } = this;
    const [cw, ch] = [canvas.clientWidth, canvas.clientHeight];
    if (!cw || !ch) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const [pw, ph] = [Math.round(cw * dpr), Math.round(ch * dpr)];
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    const s = this.size = sizeFor(cw, ch);
    const g = canvas.getContext('2d')!;
    const season = seasonOf(monthOf(world.day));
    const key = [pw, ph, this.place, this.mansion.rooms, season].join();
    if (this.bg?.key !== key) {
      const b = this.bg?.canvas ?? document.createElement('canvas');
      b.width = pw; b.height = ph;
      const bg = b.getContext('2d')!;
      bg.scale(pw / s.w, pw / s.w);
      drawPlace(bg, s, this.place, this.mansion.rooms, season);
      this.bg = { canvas: b, key };
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.bg.canvas, 0, 0);
    g.scale(pw / s.w, pw / s.w);

    const actors = this.place < 0 ? this.corridor() : [...this.actors.values()].filter((a) => !a.hiddenBy);
    actors.sort((a, b) => a.y - b.y);
    const limit = performance.now() + (this.clock - this.openedAt < 1 ? 40 : 8); // 毛皮は少しずつ用意し、部屋に入った直後だけ急ぐ
    for (const a of actors) {
      const partner = a.partner?.skin;
      while (performance.now() < limit && (a.skin.warm() || partner?.warm()));
      if (a.skin.pending() || partner?.pending()) continue;
      a.shown = Math.min(1, a.shown + dt * 4);
      const { x, y, k } = this.spotOf(a);
      const age = ageClass(ageDays(world, a.cat));
      const size = age === 'kitten' ? 0.62 : 1;
      g.save();
      g.globalAlpha = a.shown;
      g.translate(x, y);
      g.scale(k, k);
      g.fillStyle = 'rgba(40,30,30,.14)';
      g.beginPath(); g.ellipse(0, 0, (a.partner ? 58 : 38) * size, 5 * size, 0, 0, 7); g.fill();
      this.cat(g, a, x, y, k, (pw / s.w) * k, age, dt);
      if (a.id === this.selected || a.partner?.id === this.selected) {
        const dx = a.partner ? (a.id === this.selected ? -26 : 26) * size * (a.left ? -1 : 1) : 0;
        const top = -96 * size - (this.still.matches ? 0 : Math.abs(Math.sin(this.clock * 4)) * 5);
        g.fillStyle = '#c8553d'; g.strokeStyle = '#fff'; g.lineWidth = 2.5;
        const m = new Path2D(`M${dx - 9} ${top - 12}h18l-9 13Z`);
        g.stroke(m); g.fill(m);
      }
      g.restore();
    }
  }

  private cat(g: CanvasRenderingContext2D, a: Actor, x: number, y: number, k: number, scale: number, age: AgeClass, dt: number): void {
    const draw = (to: CanvasRenderingContext2D) => drawCat(to, a.skin, {
      pose: a.pose, t: a.t, age, left: a.left, partner: a.partner?.skin,
      moving: { motion: a.motion, partner: a.partner?.motion, x: x / k, dt: this.still.matches ? 1 : dt },
    });
    const { kind } = POSES[a.pose];
    const key = [a.pose, a.left, a.partner?.id, age, x, y, scale].join();
    if (a.goal || (kind !== '寝姿' && kind !== 'くつろぎ') || a.motion.settled < 1 || (a.still && a.still.key !== key)) {
      a.still = undefined;
      draw(g);
      return;
    }
    // 画面の画素にぴったり重なる位置で描いておき、そのまま写す
    const m = g.getTransform();
    const [ox, oy] = [Math.floor(m.e - REACH_X * scale), Math.floor(m.f - REACH_UP * scale)];
    if (!a.still || this.frames - a.still.at >= 3) {
      const canvas = a.still?.canvas ?? document.createElement('canvas');
      if (!a.still) { canvas.width = Math.ceil(REACH_X * 2 * scale) + 2; canvas.height = Math.ceil((REACH_UP + 14) * scale) + 2; }
      const to = canvas.getContext('2d')!;
      to.setTransform(1, 0, 0, 1, 0, 0);
      to.clearRect(0, 0, canvas.width, canvas.height);
      to.setTransform(scale, 0, 0, scale, m.e - ox, m.f - oy);
      draw(to);
      // 部屋じゅうの猫が同じコマに重ならないよう、最初だけずらす
      a.still = { canvas, key, at: this.frames - (a.still ? 0 : a.id % 3) };
    }
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(a.still.canvas, ox, oy);
    g.restore();
  }

  /** 画面上の位置にあるものを返す */
  hit(px: number, py: number): { cat: number } | { place: number } | undefined {
    const u = this.size.w / this.canvas.clientWidth;
    const [x, y] = [px * u, py * u];
    const list = [...this.actors.values()].filter((a) => !a.hiddenBy && a.shown > 0).sort((a, b) => b.y - a.y);
    for (const a of list) {
      const p = this.spotOf(a);
      const small = ageClass(ageDays(this.world, a.cat)) === 'kitten' ? 0.72 : 1;
      const k = p.k * small;
      const half = (a.partner ? 58 : 40) * k;
      if (Math.abs(x - p.x) > half || y > p.y + 8 || y < p.y - 86 * k) continue;
      return { cat: a.partner && (x > p.x) !== a.left ? a.partner.id : a.id };
    }
    const d = doorsOf(this.place, this.mansion.rooms, this.size).find((r) => x > r.x - 8 && x < r.x + r.w + 8 && y > r.y - 34 && y < r.y + r.h + 4);
    return d && { place: d.to };
  }
}
const clamp = (v: number, a = 0.05, b = 0.95): number => Math.max(a, Math.min(b, v));
