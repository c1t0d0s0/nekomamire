import { Rng } from '../rng';
import { monthOf } from '../sim/clock';
import { floorOf, PER_FLOOR, type Mansion } from '../sim/mansion';
import { ageDays, RETIRE_DAYS, type Cat, type World } from '../sim/world';
import { doorsOf, drawPlace, seasonOf, sizeFor, type Size } from './room';
import type { Perch } from './art';
import { blocker, clearance, heading, nearness, turnBy, type Body, type Bounds } from './steer';
import { AGES, BUMP_TIME, drawCat, JUMP_TIME, LEAP_TIME, leapAt, Motion, POSES, RUN_SPEED, WALK_SPEED, type AgeClass, type PoseId } from './poses';
import type { Skin } from './skin';
import { skinOfCat } from './skins';

export const ageClass = (days: number): AgeClass => (days < 210 ? 'kitten' : days < RETIRE_DAYS ? 'adult' : 'senior');

interface Spot { x: number; y: number; k: number }
/** 画面にいる 1 匹。x, y は床の範囲を 0〜1 で表す */
interface Actor {
  id: number; cat: Cat; skin: Skin; x: number; y: number; left: boolean; pose: PoseId; t: number; until: number;
  goal?: { x: number; y: number; run: boolean }; then?: { pose: PoseId; with: Actor };
  /** 体の向き。0 で真横、正なら手前、負なら奥 */
  yaw: number;
  /** 進んでいる向き(真上から見た角度) */
  dir: number;
  /** 前を見ずに進んでいるか、最後にぶつかった時刻、押し戻される速さ */
  careless?: boolean; bumped: number; knock?: [number, number];
  /** 目的地にいちばん近づいた距離と、その時刻。進めなくなったら諦める */
  best: number; since: number;
  /** ドアの前が混みすぎて出られないときだけ、すり抜ける */
  ghost?: boolean;
  /** 乗っている場所と、これから順に乗る場所 */
  perch?: number; climb?: number[];
  hop?: { from: Spot; to: Spot; onto?: number; t: number };
  /** 飛び降りたあとに向かう先 */
  after?: { x: number; y: number; run: boolean };
  partner?: Actor; hiddenBy?: Actor; leaving: boolean; shown: number; motion: Motion;
  /** 取っておいた絵。ゆっくりした仕草は毎コマ描き直さない */
  still?: { canvas: HTMLCanvasElement; key: string; at: number };
}
/** 家具の上での仕草。横になる仕草は広い場所だけ */
const ON_PERCH: [PoseId, number][] = [['sit', 4], ['loaf', 5], ['ammonite', 5], ['groom', 3]];
const ON_WIDE: [PoseId, number][] = [...ON_PERCH, ['side', 4], ['hesoten', 3]];
/** 奥行き方向の動きを、横の動きの何倍とみなすか。床は斜め上から見ているので縦に縮んでいる */
const DEEP = 1 / 0.6;
/** 猫が床をふさぐ半径。横は画面の幅、奥行きは画面の縦で表す */
const HALF = { long: 33, deep: 12 };
const WEIGHTS: Record<AgeClass, [PoseId, number][]> = {
  kitten: [['jump', 3], ['ball', 4], ['wand', 4], ['wrestle', 5], ['sit', 3], ['ammonite', 3], ['hesoten', 2], ['cuddle', 2], ['scratch', 1], ['box', 1], ['gomen', 1]],
  adult: [['sit', 5], ['loaf', 5], ['groom', 4], ['stretch', 2], ['scratch', 3], ['wand', 2], ['ball', 2], ['jump', 2], ['wrestle', 2],
    ['cuddle', 4], ['ammonite', 4], ['gomen', 2], ['hesoten', 3], ['side', 3], ['box', 3]],
  senior: [['sit', 4], ['loaf', 8], ['groom', 3], ['stretch', 1], ['cuddle', 4], ['ammonite', 7], ['gomen', 4], ['hesoten', 2], ['side', 5], ['box', 3]],
};
/** 1 匹(または 1 組)の絵が収まる範囲 */
const REACH_X = 100;
const REACH_UP = 116;
/** 足元の柔らかい影。1 枚を伸び縮みさせて使い回す */
const shadow = document.createElement('canvas');
shadow.width = shadow.height = 64;
{
  const g = shadow.getContext('2d')!;
  const s = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  s.addColorStop(0, 'rgba(66,38,44,.42)'); s.addColorStop(0.55, 'rgba(66,38,44,.24)'); s.addColorStop(1, 'rgba(66,38,44,0)');
  g.fillStyle = s; g.fillRect(0, 0, 64, 64);
}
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
  private perches: Perch[] = [];
  /** 部屋を開いた直後か。家具の上にも何匹か置いておく */
  private fresh = false;
  private bg?: { canvas: HTMLCanvasElement; key: string };
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(readonly canvas: HTMLCanvasElement, readonly world: World, readonly mansion: Mansion) {}

  show(place: number): void {
    this.place = place;
    this.openedAt = this.clock;
    this.actors.clear();
    this.perches = [];
    this.fresh = true;
    this.bg = undefined;
    if (place >= 0) for (const id of this.mansion.catsIn(place)) this.enter(id, false);
  }

  private enter(id: number, fromDoor: boolean): void {
    const cat = this.world.cats[id];
    const mother = this.actors.get(cat.mother);
    const a: Actor = { id, cat, skin: skinOfCat(cat), x: 0, y: 0, left: this.rng.chance(0.5), yaw: 0, dir: 0, bumped: -99, best: Infinity, since: 0, pose: 'sit', t: this.rng.range(0, 60), until: 0, leaving: false, shown: 0, motion: new Motion() };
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
    if (a.perch === undefined && this.rng.chance(0.4) && this.seek(a)) return;
    const [x, y] = this.spot();
    const age = ageClass(ageDays(this.world, a.cat));
    this.go(a, x, y, this.rng.chance({ kitten: 0.55, adult: 0.25, senior: 0.03 }[age]));
  }
  private go(a: Actor, x: number, y: number, run: boolean): void {
    if (this.still.matches) { a.perch = undefined; a.x = x; a.y = y; this.arrive(a); return; }
    if (a.hop) { a.climb = undefined; a.after = { x, y, run }; return; }
    if (a.perch !== undefined) {
      const p = this.perches[a.perch];
      if (!p.flat) { a.after = { x, y, run }; this.hopDown(a, p); return; }
      a.perch = undefined;
      a.y = Math.max(0, p.depth);
    }
    const { w, deep } = this.plane();
    if (!a.goal) {
      a.dir = Math.atan2((y - a.y) * deep, (x - a.x) * w);
      a.yaw = Math.atan2(Math.sin(a.dir), Math.abs(Math.cos(a.dir)));
      a.left = x < a.x;
    }
    a.goal = { x, y, run };
    a.knock = undefined;
    a.best = Infinity;
    a.since = this.clock;
    // 走っていると前をよく見ていないことがある
    a.careless = !a.leaving && !a.then && this.clock - a.bumped > 10 && this.rng.chance(run ? 0.5 : 0.06);
    a.pose = run ? 'run' : 'walk';
  }
  // ---- ほかの猫をよける。床を真上から見た座標で考える
  private plane(): { w: number; deep: number; bounds: Bounds } {
    const { w, h, floor } = this.size;
    const deep = (h - floor - 26) * DEEP;
    return { w, deep, bounds: { x0: w * 0.04, y0: -1, x1: w * 0.96, y1: deep + 1 } };
  }
  /** 床でふさいでいる範囲。家具の上や、飛び乗る途中なら無い */
  private body(a: Actor, x = a.x, y = a.y): (Body & { of: Actor }) | undefined {
    if (a.hiddenBy || a.ghost || (a.hop && a.hop.onto !== undefined)) return undefined;
    if (a.perch !== undefined && !(this.perches[a.perch].depth > 0)) return undefined;
    const { w, deep } = this.plane();
    const k = (0.8 + y * 0.28) * (ageClass(ageDays(this.world, a.cat)) === 'kitten' ? 0.62 : 1);
    const turn = a.goal ? Math.abs(Math.sin(a.yaw)) : 0; // 奥や手前を向くと、横幅は狭く奥行きは長い
    return { of: a, x: x * w, y: y * deep, rx: (HALF.long * (1 - turn * 0.42) + (a.partner ? 24 : 0)) * k, ry: HALF.deep * (1 + turn * 0.35) * DEEP * k };
  }
  private others(a: Actor): (Body & { of: Actor })[] {
    const mate = a.then?.with;
    return [...this.actors.values()].flatMap((o) => (o === a || o === mate || o.then?.with === a ? [] : this.body(o) ?? []));
  }
  private travel(a: Actor, dt: number): void {
    const goal = a.goal!;
    const { w, deep, bounds } = this.plane();
    const [dx, dy] = [goal.x * w - a.x * w, (goal.y - a.y) * deep];
    const d = Math.hypot(dx, dy);
    const age = ageClass(ageDays(this.world, a.cat));
    const top = (goal.run ? 175 : 50) * (age === 'adult' ? 1 : 0.8);
    if (d <= top * dt) { a.x = goal.x; a.y = goal.y; this.arrive(a); return; }
    if (d < a.best - 4) { a.best = d; a.since = this.clock; }
    if (this.clock - a.since > 3.5) {
      if (a.leaving) a.ghost = true; else { this.giveUp(a); return; }
    }
    const me = this.body(a) ?? { x: a.x * w, y: a.y * deep, rx: 1, ry: 1 };
    const others = a.ghost ? [] : this.others(a);
    const straight = Math.atan2(dy, dx);
    const reach = Math.min(d, a.careless ? 1 : goal.run ? 150 : 95);
    const seen = a.careless ? others.filter((o) => nearness(me, o) < 1) : others;
    const way = heading(me, straight, a.dir, reach, seen, bounds);
    // 目的地に先客がいたら、その手前で止まる
    if (!a.leaving && !a.then && d < 70 && clearance(me, straight, others, bounds) < d - 2) {
      if (!a.climb) { this.arrive(a); return; }
      if (d < 45 && !this.perches[a.climb[0]].flat) { this.arrive(a); return; }
    }
    a.dir += Math.max(-1, Math.min(1, turnBy(a.dir, way.angle))) * Math.min(1, dt * (d < 40 ? 16 : 8));
    const go = top * dt * (a.careless ? 1 : Math.max(0.35, Math.min(1, way.clear / 32)));
    // 向き直る途中でふさがっていたら、選んだ向きへそのまま足を運ぶ
    let hit: (Body & { of: Actor }) | undefined;
    for (const angle of [a.dir, way.angle]) {
      const [x, y] = [me.x + Math.cos(angle) * go, me.y + Math.sin(angle) * go];
      const stop = blocker(me, x, y, others);
      if (stop) { hit ??= stop; continue; }
      if (hit && a.careless) break;
      a.x = Math.max(0.03, Math.min(0.97, x / w));
      a.y = Math.max(0, Math.min(1, y / deep));
      hit = undefined;
      a.t += go / (this.ground(a).k * AGES[age].scale * (goal.run ? RUN_SPEED : WALK_SPEED));
      break;
    }
    if (hit && a.careless) { this.bump(a, hit.of); return; }
    // 体は進む向きへ。真横に近いときだけ左右を決め直し、細かく振り向かないようにする
    const c = Math.cos(a.dir);
    if (Math.abs(c) > 0.3) a.left = c < 0;
    a.yaw += (Math.atan2(Math.sin(a.dir), Math.abs(c)) - a.yaw) * Math.min(1, dt * 7);
  }
  private giveUp(a: Actor): void {
    a.goal = a.then = a.climb = undefined;
    a.pose = 'sit';
    a.t = 0;
    a.until = this.clock + this.rng.range(1.5, 5);
  }
  /** a が o にぶつかる。どちらも驚いて、少し離れる */
  private bump(a: Actor, o: Actor): void {
    const { w, deep } = this.plane();
    const [dx, dy] = [(o.x - a.x) * w, (o.y - a.y) * deep];
    const d = Math.hypot(dx, dy) || 1;
    const startle = (c: Actor, s: number, power: number) => {
      c.goal = c.then = c.climb = undefined;
      c.pose = 'bump';
      c.t = 0;
      c.bumped = this.clock;
      c.until = this.clock + BUMP_TIME;
      if (Math.abs(dx) > 4) c.left = dx * s < 0;
      c.yaw = Math.atan2(dy * s, Math.abs(dx));
      c.knock = [(-dx / d) * s * power, (-dy / d) * s * power];
    };
    startle(a, 1, 95);
    // 2 匹で遊んでいる猫、家具の猫、部屋を出る途中の猫は、そのまま続ける
    if (!o.partner && !o.hiddenBy && !o.hop && !o.leaving && o.perch === undefined) startle(o, -1, 45);
  }
  private recoil(a: Actor, dt: number): void {
    const { w, deep } = this.plane();
    const me = this.body(a);
    if (!a.knock || !me) return;
    const [x, y] = [me.x + a.knock[0] * dt, me.y + a.knock[1] * dt];
    a.knock = [a.knock[0] * Math.exp(-dt * 6), a.knock[1] * Math.exp(-dt * 6)];
    if (blocker(me, x, y, this.others(a))) return;
    a.x = Math.max(0.03, Math.min(0.97, x / w));
    a.y = Math.max(0, Math.min(1, y / deep));
  }

  // ---- 家具の上
  private taken(i: number, me: Actor): boolean {
    for (const o of this.actors.values()) if (o !== me && (o.perch === i || o.hop?.onto === i || o.climb?.at(-1) === i)) return true;
    return false;
  }
  /** 空いていて、その猫が登れる場所 */
  private open(a: Actor): number[] {
    const days = ageDays(this.world, a.cat);
    if (days < 60) return [];
    const top = days >= RETIRE_DAYS ? 72 : 999; // 高齢猫は低いところまで
    return this.perches.flatMap((p, i) => {
      if (p.pass || this.size.floor - p.y > top) return [];
      for (let j: number | undefined = i; j !== undefined; j = this.perches[j].via) if (this.taken(j, a)) return [];
      return [i];
    });
  }
  private seek(a: Actor): boolean {
    const list = this.open(a);
    if (!list.length || a.leaving) return false;
    const i = this.rng.pick(list);
    const path = [i];
    while (this.perches[path[0]].via !== undefined) path.unshift(this.perches[path[0]].via!);
    const p = this.perches[path[0]];
    if (this.still.matches) { this.put(a, i); return true; }
    a.climb = undefined;
    this.go(a, clamp(p.x / this.size.w), Math.max(0, p.depth), false);
    a.climb = path;
    return true;
  }
  /** 乗った状態にする */
  private put(a: Actor, i: number): void {
    a.perch = i;
    a.x = this.perches[i].x / this.size.w;
    a.y = Math.max(0, this.perches[i].depth);
    this.settle(a);
  }
  private hop(a: Actor, to: Spot, onto?: number): void {
    const from = this.spotOf(a);
    a.hop = { from, to, onto, t: 0 };
    a.perch = undefined;
    a.pose = 'leap';
    a.t = 0;
    if (Math.abs(to.x - from.x) > 3) a.left = to.x < from.x;
  }
  private hopDown(a: Actor, p: Perch): void {
    // 下にほかの猫がいないところを選ぶ
    const others = this.others(a);
    let far = -1;
    let to: [number, number] = [a.x, 0];
    for (let i = 0; i < 12; i++) {
      const [x, y] = [clamp(p.x / this.size.w + this.rng.range(-0.05, 0.05) * (1 + i * 0.2)), this.rng.range(0, 0.05 + i * 0.012)];
      const me = this.body({ ...a, perch: undefined, hop: undefined }, x, y)!;
      const room = Math.min(9, ...others.map((o) => nearness(me, o)));
      if (room > far) { far = room; to = [x, y]; }
      if (room > 1.1) break;
    }
    [a.x, a.y] = to;
    this.hop(a, this.ground(a));
  }
  private next(a: Actor): void {
    const i = a.climb!.shift()!;
    const p = this.perches[i];
    if (!a.climb!.length) a.climb = undefined;
    if (!p || this.taken(i, a)) { a.climb = undefined; if (a.perch !== undefined && this.perches[a.perch].pass) this.wander(a); else this.settle(a); return; }
    if (p.flat) this.put(a, i); else this.hop(a, this.perchSpot(p), i);
  }
  private landed(a: Actor): void {
    const { onto } = a.hop!;
    a.hop = undefined;
    const { after } = a;
    a.after = undefined;
    if (onto === undefined) { if (after) this.go(a, after.x, after.y, after.run); else this.settle(a); return; }
    a.perch = onto;
    a.x = this.perches[onto].x / this.size.w;
    a.y = Math.max(0, this.perches[onto].depth);
    if (after) this.go(a, after.x, after.y, after.run);
    else if (a.climb) this.next(a);
    else this.settle(a);
  }
  /** 背景を描き直して、乗れる場所が変わったとき */
  private refit(perches: Perch[]): void {
    const same = perches.length === this.perches.length;
    this.perches = perches;
    if (!same) for (const a of this.actors.values()) {
      if (a.perch === undefined && !a.hop && !a.climb) continue;
      const { after } = a;
      a.perch = a.hop = a.climb = a.after = undefined;
      if (after) this.go(a, after.x, after.y, after.run); else if (!a.goal) this.settle(a);
    }
    if (!this.fresh || this.place < 0) return;
    this.fresh = false;
    for (const a of [...this.actors.values()].sort(() => this.rng.next() - 0.5)) {
      if (a.goal || a.partner || a.hiddenBy) continue;
      const list = this.open(a);
      if (list.length && this.rng.chance(0.45)) { this.put(a, this.rng.pick(list)); a.until = this.clock + this.rng.range(4, 30); }
    }
  }

  private arrive(a: Actor): void {
    a.goal = undefined;
    const plan = a.then;
    a.then = undefined;
    if (a.leaving) { this.actors.delete(a.id); return; }
    if (a.climb) { this.next(a); return; }
    if (plan && this.idle(plan.with)) {
      a.pose = plan.pose; a.t = 0; a.partner = plan.with; plan.with.hiddenBy = a;
      a.x = (a.x + plan.with.x) / 2; a.y = plan.with.y;
      a.until = this.clock + this.rng.range(8, 18);
    } else this.settle(a);
  }
  private idle(o: Actor): boolean { return this.actors.get(o.id) === o && o.perch === undefined && !o.hop && !o.goal && !o.partner && !o.hiddenBy && !o.leaving; }

  private settle(a: Actor): void {
    a.climb = undefined;
    const age = ageClass(ageDays(this.world, a.cat));
    const on = a.perch === undefined ? undefined : this.perches[a.perch];
    const list = on ? (on.w >= 45 ? ON_WIDE : ON_PERCH) : WEIGHTS[age];
    let n = this.rng.next() * list.reduce((s, [, k]) => s + k, 0);
    const pose = list.find(([, k]) => (n -= k) < 0)![0];
    a.pose = pose;
    a.t = 0;
    a.until = this.clock + (pose === 'jump' ? JUMP_TIME * (1 + this.rng.int(3)) : POSES[pose].kind === '寝姿' ? this.rng.range(14, 40) : this.rng.range(5, 13));
    if (on) a.until = this.clock + this.rng.range(10, 30);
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
      } else if (here.has(a.id) && a.leaving) { a.leaving = false; a.ghost = undefined; a.after = undefined; if (!a.hop) { a.goal = undefined; this.settle(a); } }
      if (a.hiddenBy) continue;
      if (a.hop) {
        a.hop.t += dt;
        a.t = Math.min(a.hop.t, LEAP_TIME - 0.001);
        if (a.hop.t >= LEAP_TIME) this.landed(a);
        continue;
      }
      if (a.goal) { this.travel(a, dt); continue; }
      if (a.pose === 'bump') this.recoil(a, dt);
      a.t += this.still.matches ? 0 : dt;
      if (this.clock > a.until) {
        this.release(a);
        if (this.rng.chance(a.perch === undefined ? 0.45 : 0.6)) this.wander(a); else this.settle(a);
      }
    }
  }

  private corridor(dt: number): Actor[] {
    const list: Actor[] = [];
    const f = floorOf(this.place);
    const at = (p: number) => (p >= 0 && floorOf(p) === f ? 0.3 + (p % PER_FLOOR) * 0.19 : 0.1);
    for (const [id, trip] of this.mansion.trips) {
      if (this.mansion.place[id] !== this.place) continue;
      let a = this.actors.get(id);
      if (!a) {
        const cat = this.world.cats[id];
        a = { id, cat, skin: skinOfCat(cat), x: 0, y: 0.12 + ((id * 0.618) % 1) * 0.75, left: false, yaw: 0, dir: 0, bumped: -99, best: Infinity, since: 0, pose: 'walk', t: id, until: 0, leaving: false, shown: 0, motion: new Motion() };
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
    this.yieldWay(list, dt);
    return list;
  }

  /** 廊下では横の進み方が決まっているので、近づく前に奥か手前へずれてすれ違う */
  private yieldWay(list: Actor[], dt: number): void {
    const { deep } = this.plane();
    const push = new Map<Actor, number>();
    list.forEach((a, i) => {
      const lane = 0.12 + ((a.id * 0.618) % 1) * 0.75;
      push.set(a, (push.get(a) ?? 0) + (lane - a.y) * deep * 0.25);
      for (const o of list.slice(i + 1)) {
        const [p, q] = [this.body(a)!, this.body(o)!];
        const near = 1 - Math.abs(p.x - q.x) / ((p.rx + q.rx) * 3);
        const lack = (p.ry + q.ry) * 1.1 - Math.abs(p.y - q.y);
        if (near <= 0 || lack <= 0) continue;
        const side = Math.sign(p.y - q.y) || 1;
        const force = lack * (2 + near * 5) * side;
        push.set(a, push.get(a)! + force);
        push.set(o, (push.get(o) ?? 0) - force);
      }
    });
    for (const [a, v] of push) {
      const speed = Math.max(-70, Math.min(70, v));
      a.y = Math.max(0.04, Math.min(1, a.y + (speed * dt) / deep));
      a.yaw += (Math.atan2(speed, 60) * 0.7 - a.yaw) * Math.min(1, dt * 5);
    }
  }

  private spotOf(a: Actor): Spot {
    if (a.hop) {
      const { from, to, t } = a.hop;
      const u = leapAt(t);
      return { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u, k: from.k + (to.k - from.k) * u };
    }
    return a.perch === undefined ? this.ground(a) : this.perchSpot(this.perches[a.perch]);
  }
  private perchSpot(p: Perch): Spot { return { x: p.x, y: p.y, k: 0.8 + Math.max(0, p.depth) * 0.28 }; }
  /** 重なりの順。飛んでいる間は家具の猫より手前、床の猫より奥 */
  private depth(a: Actor): number { return a.hop ? -0.5 : a.perch === undefined ? a.y : this.perches[a.perch].depth; }
  private ground(a: Actor): Spot {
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
      const perches = drawPlace(bg, s, this.place, this.mansion.rooms, season);
      this.bg = { canvas: b, key };
      this.refit(perches);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.bg.canvas, 0, 0);
    g.scale(pw / s.w, pw / s.w);

    const actors = this.place < 0 ? this.corridor(dt) : [...this.actors.values()].filter((a) => !a.hiddenBy);
    actors.sort((a, b) => this.depth(a) - this.depth(b));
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
      const on = a.perch === undefined ? undefined : this.perches[a.perch];
      const [sx, sy] = [Math.min(on ? on.w / k + 4 : 99, (a.partner ? 78 : 54 - (a.goal ? Math.abs(Math.sin(a.yaw)) * 22 : 0)) * size), 9 * size];
      if (a.hop) g.globalAlpha *= 1 - Math.sin(leapAt(a.hop.t) * Math.PI);
      g.drawImage(shadow, -sx, -sy, sx * 2, sy * 2);
      g.globalAlpha = a.shown;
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
      pose: a.pose, t: a.t, yaw: a.goal || a.pose === 'bump' || this.place < 0 ? a.yaw : 0, age, left: a.left, partner: a.partner?.skin,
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
    const list = [...this.actors.values()].filter((a) => !a.hiddenBy && a.shown > 0).sort((a, b) => this.depth(b) - this.depth(a));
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
