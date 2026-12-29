import { Rng } from '../rng';
import { monthOf } from '../sim/clock';
import { GAP, type Mansion, type Trip } from '../sim/mansion';
import { ageDays, faithful, RETIRE_DAYS, type Cat, type World } from '../sim/world';
import { along, gateTo, PASS_TIME, through, wayOf, type Threshold } from './passage';
import { BOWL_FRONT, TRAY_FRONT } from './furniture';
import { dishesOf, doorsOf, drawPlace, seasonOf, sizeFor, trayOf, type Door, type Size, type Tray } from './room';
import type { Perch } from './art';
import type { Area } from './frame';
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
  /** 出入り口を通っている途中。p は 0 で手前、1 で見えなくなる。wait 秒待ってから通る */
  pass?: { door: Door; p: number; coming: boolean; wait: number };
  /** 廊下での道のり。from から出て points を通り、to へ入る */
  route?: Route;
  /** いまの場所が狭いので、次は必ず移る */
  restless?: boolean;
  /** 進めない間、相手との間隔をどれだけ詰めるか。0〜1 */
  tight?: number;
  /** 子猫が最後に母猫を追いかけた時刻 */
  called?: number;
  visit?: Visit;
  partner?: Actor; hiddenBy?: Actor; leaving: boolean; shown: number; motion: Motion;
  /** 取っておいた絵。ゆっくりした仕草は毎コマ描き直さない */
  still?: { canvas: HTMLCanvasElement; key: string; at: number };
}
type Fixture = 'litter' | 'food' | 'water';
/**
 * 猫トイレや器を使いに行く。go で手前まで歩き、in で近づく(猫トイレは縁をまたぐ)。
 * 猫トイレは掘ってしゃがんで砂をかけ、out で出てくる。器は食べるか飲むかして、口をなめる。
 * p は in と out で進んだ割合(1 で着く)、until は仕草を終える時刻、off は着いた場所と手前の位置のずれ(近づく間に無くす)
 */
type Deed = 'dig' | 'squat' | 'cover' | 'eat' | 'drink' | 'lick';
interface Visit { at: Fixture; step: 'go' | 'in' | 'out' | Deed; p: number; until: number; off?: [number, number] }
/** 使い始める日齢 */
const GROWN_DAYS = 30;
const DEED_TIME: Record<Deed, number> = { dig: 2.5, squat: 2.6, cover: 2.8, eat: 6.6, drink: 5.4, lick: 1.8 };
const FIRST: Record<Fixture, Deed> = { litter: 'dig', food: 'eat', water: 'drink' };
/** 同じ猫が次に使うまでの秒数と、次の猫が使うまでの秒数 */
const PAUSE: Record<Fixture, [number, number, number]> = { litter: [240, 25, 65], food: [150, 18, 45], water: [150, 18, 45] };
/** 器の中央から、頭を下げた成猫の足元まで */
const BITE = 37;
/** leg は、0 で出入り口から離れる、1 で行き先の近くへ、2 で順番待ち、3 で出入り口へ */
interface Route { from: number; to: number; trip: Trip; points: [number, number][]; leg: 0 | 1 | 2 | 3; /** 行き詰まって寄り道している */ aside?: boolean }
/** 家具の上での仕草。横になる仕草は広い場所だけ */
const ON_PERCH: [PoseId, number][] = [['sit', 4], ['loaf', 5], ['ammonite', 5], ['groom', 3]];
const ON_WIDE: [PoseId, number][] = [...ON_PERCH, ['side', 4], ['hesoten', 3]];
/** 奥行き方向の動きを、横の動きの何倍とみなすか。床は斜め上から見ているので縦に縮んでいる */
const DEEP = 1 / 0.6;
/** 猫が床をふさぐ半径。横は画面の幅、奥行きは画面の縦で表す */
const HALF = { long: 46, deep: 34 };
/** 廊下は広く空いているので、見た目も重ならないだけの間をあける */
const WIDE = { long: 50, deep: 36 };
const PACE = 100;
/** 仕草ごとの絵の広がり。左端、右端、高さ(成猫、右向き、足元の中央が原点)。ひげやしっぽの先は少し除く */
const EXTENT: Partial<Record<PoseId, [number, number, number]>> = {
  sit: [-42, 28, 78], loaf: [-55, 42, 62], groom: [-42, 28, 76], stretch: [-50, 58, 70], scratch: [-53, 47, 84], wand: [-42, 55, 90], ball: [-53, 72, 66],
  wrestle: [-88, 98, 76], cuddle: [-66, 66, 80], ammonite: [-36, 45, 56], gomen: [-57, 53, 55], hesoten: [-62, 58, 52], side: [-60, 54, 60], box: [-44, 44, 76],
};
const STANDING: [number, number, number] = [-48, 48, 72];
/** 画面の上で絵が占める範囲。左、上、右、下 */
type Rect = [number, number, number, number];
/** 重なっている割合。小さいほうの面積に対する比 */
const overlap = (a: Rect, b: Rect): number => {
  const [w, h] = [Math.min(a[2], b[2]) - Math.max(a[0], b[0]), Math.min(a[3], b[3]) - Math.max(a[1], b[1])];
  return w > 0 && h > 0 ? (w * h) / Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1])) : 0;
};
/** これより重ならなければ、よいことにする(耳やしっぽが触れる程度) */
const TOUCH = 0.08;
const WEIGHTS: Record<AgeClass, [PoseId, number][]> = {
  kitten: [['jump', 3], ['ball', 4], ['wand', 4], ['wrestle', 5], ['sit', 3], ['ammonite', 3], ['hesoten', 2], ['cuddle', 2], ['scratch', 1], ['box', 1], ['gomen', 1]],
  adult: [['sit', 5], ['loaf', 5], ['groom', 4], ['stretch', 2], ['scratch', 3], ['wand', 2], ['ball', 2], ['jump', 2], ['wrestle', 2],
    ['cuddle', 4], ['ammonite', 4], ['gomen', 2], ['hesoten', 3], ['side', 3], ['box', 3]],
  senior: [['sit', 4], ['loaf', 8], ['groom', 3], ['stretch', 1], ['cuddle', 4], ['ammonite', 7], ['gomen', 4], ['hesoten', 2], ['side', 5], ['box', 3]],
};
/** 子猫が母猫からこれより離れたら、そばへ戻る。床の上の距離 */
const APART = 170;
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
  /** ドアの開き具合。0 で閉まっている */
  private open = new Map<number, number>();
  private bg?: { canvas: HTMLCanvasElement; key: string };
  /** 次に猫トイレや器へ行ってよい時刻と、それぞれの猫が最後に使った時刻 */
  private vacant: Record<Fixture, number> = { litter: 0, food: 0, water: 0 };
  private used: Record<Fixture, Map<number, number>> = { litter: new Map(), food: new Map(), water: new Map() };
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(readonly canvas: HTMLCanvasElement, readonly world: World, readonly mansion: Mansion) {}

  show(place: number): void {
    // 廊下で見ていた猫がちょうど部屋に着いたなら、ドアから入ってくるところを見せる
    const coming = new Set(this.place < 0 ? this.actors.keys() : []);
    this.place = place;
    const { clientWidth: cw, clientHeight: ch } = this.canvas;
    if (cw && ch) this.size = sizeFor(cw, ch); // 並べる前に、いまの画面の広さに合わせる
    this.open.clear();
    this.openedAt = this.clock;
    this.actors.clear();
    this.perches = [];
    this.fresh = true;
    for (const at of ['litter', 'food', 'water'] as const) {
      this.vacant[at] = this.clock + this.rng.range(4, 25);
      this.used[at].clear();
    }
    this.bg = undefined;
    if (place >= 0) for (const id of this.mansion.catsIn(place)) this.enter(id, coming.has(id));
  }

  private enter(id: number, fromDoor: boolean): void {
    const cat = this.world.cats[id];
    const mother = this.actors.get(cat.mother);
    const a: Actor = { id, cat, skin: skinOfCat(cat), x: 0, y: 0, left: this.rng.chance(0.5), yaw: 0, dir: 0, bumped: -99, best: Infinity, since: 0, pose: 'sit', t: this.rng.range(0, 60), until: 0, leaving: false, shown: 0, motion: new Motion() };
    const door = fromDoor && !(mother && ageDays(this.world, cat) < 5) ? doorsOf(this.place, this.mansion.rooms, this.size)[0] : undefined;
    if (door) {
      [a.x, a.y] = [DOOR.x, DOOR.y];
      const ahead = [...this.actors.values()].filter((o) => o.pass?.coming).length;
      if (!this.still.matches) a.pass = { door, p: 1, coming: true, wait: 0.35 + ahead * GAP };
    }
    else if (mother && this.mansion.nursing(cat)) {
      [a.x, a.y] = this.spot(a, [mother.x, mother.y]);
    } else [a.x, a.y] = this.spot(a);
    this.actors.set(id, a);
    if (a.pass) { a.pose = 'walk'; return; }
    if (door) this.wander(a); else this.settle(a);
    a.until = this.clock + this.rng.range(1, 14);
  }

  /** 絵が占める範囲。歩いている猫は、行き先に座るものとして見る */
  private rect(a: Actor, pose: PoseId = a.pose, spot?: Spot): Rect {
    const at = spot ?? (a.goal ? this.ground({ ...a, x: a.goal.x, y: a.goal.y }) : a.hop ? a.hop.to : this.spotOf(a));
    const [x0, x1, top] = (a.goal && !spot ? undefined : EXTENT[pose]) ?? STANDING;
    const k = at.k * AGES[ageClass(ageDays(this.world, a.cat))].scale;
    return [at.x + (a.left ? -x1 : x0) * k, at.y - top * k, at.x + (a.left ? -x0 : x1) * k, at.y];
  }
  /** その場所でその仕草をすると、ほかの猫とどれだけ重なるか */
  private crowding(a: Actor, pose: PoseId, spot?: Spot, except?: Actor): number {
    const me = this.rect(a, pose, spot);
    if (!a.visit && this.reserved(me)) return 1; // 猫トイレと器のまわりは空けておく
    let worst = 0;
    for (const o of this.actors.values()) {
      if (o === a || o === except || o.hiddenBy || o.leaving || o.then?.with === a) continue;
      worst = Math.max(worst, overlap(me, this.rect(o)));
      // 部屋に並べるときは、歩き出そうとしている猫の、いまの場所も避ける
      if (this.fresh && o.goal) worst = Math.max(worst, overlap(me, this.rect(o, 'walk', this.ground(o))));
    }
    return worst;
  }
  /** ほかの猫と重ならない場所を選ぶ。near があればそのそばから探す */
  private spot(a: Actor, near?: [number, number]): [number, number] {
    let best: [number, number] = [0.5, 0.5];
    let low = Infinity;
    const { w, deep } = this.plane();
    for (let i = 0; i < 60 && low > 0; i++) {
      const [x, y] = near
        ? [clamp(near[0] + (this.rng.range(-1, 1) * (50 + i * 5)) / w), clamp(near[1] + (this.rng.range(-1, 1) * (50 + i * 6)) / deep, 0, 1)]
        : [this.rng.range(0.07, 0.93), this.rng.range(0.06, 1)];
      const v = this.crowding(a, 'walk', this.ground({ ...a, x, y }));
      if (v < low) { low = v; best = [x, y]; }
    }
    return best;
  }
  /** 同じ部屋にいる母猫。大きくなった猫や、母猫が部屋を出るところなら無い */
  private motherOf(a: Actor): Actor | undefined {
    if (a.leaving || !this.mansion.nursing(a.cat)) return undefined;
    const m = this.actors.get(a.cat.mother);
    return m && !m.leaving ? m : undefined;
  }
  /** これからいる場所。歩いている猫は行き先、飛び降りる猫はそのあとの行き先で見る */
  private headed(a: Actor): { x: number; y: number } { return a.after ?? a.goal ?? a; }
  /** 母猫からの、床の上の距離 */
  private apart(a: Actor, m: Actor): number {
    const { w, deep } = this.plane();
    const [p, q] = [this.headed(a), this.headed(m)];
    return Math.hypot((p.x - q.x) * w, (p.y - q.y) * deep);
  }
  // ---- 猫トイレと器
  /** 絵が rect を占める猫の足元が、猫トイレや器、それを使う猫の立つ場所にかかるか、手前に来て器を隠すか */
  private reserved(rect: Rect): boolean {
    const [x0, , x1, y] = rect;
    const d = dishesOf(this.place, this.size);
    if (d && overlap(rect, [d.x - 44 * d.k, d.y - 9 * d.k, d.x + 44 * d.k, d.y + 9 * d.k]) > 0.25) return true;
    const foot = (y - this.size.floor - 16) * DEEP;
    const k = Math.min(1.1, (x1 - x0) / 96);
    return this.fixtures(true).some((b) => nearness({ x: (x0 + x1) / 2, y: foot, rx: (x1 - x0) / 2, ry: HALF.deep * DEEP * k * 0.8 }, b) < 1);
  }
  /** 床でふさいでいる範囲。around なら、猫トイレの出入り口と、器の両側で猫が立つ場所も含める */
  private fixtures(around = false): Body[] {
    const [tray, dish] = [trayOf(this.place, this.size), dishesOf(this.place, this.size)];
    if (!tray || !dish) return [];
    const { deep } = this.plane();
    const list: Body[] = [
      { x: tray.x, y: tray.row * deep - 2 * DEEP * tray.k, rx: 63 * tray.k, ry: 17 * DEEP * tray.k },
      { x: dish.x, y: dish.row * deep + 2 * DEEP * dish.k, rx: 44 * dish.k, ry: 14 * DEEP * dish.k },
    ];
    if (around) list.push(this.exit(tray), ...[-1, 1].map((s) => ({ x: dish.x + s * 70 * dish.k, y: dish.row * deep, rx: 44 * dish.k, ry: 14 * DEEP * dish.k })));
    return list;
  }
  private exit(tray: Tray): Body { return { x: tray.door, y: tray.row * this.plane().deep, rx: 40 * tray.k, ry: 14 * DEEP * tray.k }; }
  /** 使っているか、向かっている猫 */
  private visitor(at: Fixture): Actor | undefined { return [...this.actors.values()].find((a) => a.visit?.at === at); }
  private using(a: Actor): boolean { return a.visit !== undefined && a.visit.step !== 'go'; }
  private inside(a: Actor): boolean { return a.visit?.at === 'litter' && this.using(a); }
  /** 使う猫の通り道。手前の横位置 from から、使う位置 to まで。left は使うときの向き */
  private lane(a: Actor, at: Fixture): { from: number; to: number; row: number; k: number; left: boolean } {
    if (at === 'litter') { const t = trayOf(this.place, this.size)!; return { from: t.door, to: t.x + 4 * t.k, row: t.row, k: t.k, left: true }; }
    const d = dishesOf(this.place, this.size)!;
    const side = at === 'food' ? -1 : 1;
    return { from: d.x + side * 99 * d.k, to: d.x + side * (d.gap + BITE * AGES[ageClass(ageDays(this.world, a.cat))].scale) * d.k, row: d.row, k: d.k, left: side > 0 };
  }
  /** 空いていて、しばらく使っていなければ、使いに行く */
  private use(a: Actor, at: Fixture): boolean {
    if (this.place < 0 || a.leaving || a.hop || this.clock < this.vacant[at] || ageDays(this.world, a.cat) < GROWN_DAYS) return false;
    if (this.clock - (this.used[at].get(a.id) ?? -999) < PAUSE[at][0] || this.visitor(at)) return false;
    this.vacant[at] = this.clock + 6; // たどり着けなかったときは、少し間をおく
    const lane = this.lane(a, at);
    if (this.still.matches) {
      const pose = at === 'litter' ? 'squat' : FIRST[at];
      a.visit = { at, step: pose, p: 1, until: this.clock + 6 };
      a.perch = undefined;
      a.pose = pose; a.t = 0; a.left = lane.left;
      this.stand(a);
      return true;
    }
    this.go(a, lane.from / this.size.w, lane.row, false);
    a.visit = { at, step: 'go', p: 0, until: 0 };
    a.careless = false;
    return true;
  }
  /** 進んだ割合に合わせて立たせる */
  private stand(a: Actor): void {
    const { p, off = [0, 0], step, at } = a.visit!;
    const { from, to, row } = this.lane(a, at);
    const rest = step === 'in' ? Math.max(0, 1 - p * 2) : 0; // 半分まで進む間に、列へそろえる
    a.x = (from + (to - from) * p) / this.size.w + off[0] * rest;
    a.y = row + off[1] * rest;
  }
  private useFixture(a: Actor, dt: number): void {
    const v = a.visit!;
    const begin = (step: Deed) => { Object.assign(v, { step, p: 1, until: this.clock + DEED_TIME[step] * this.rng.range(0.85, 1.2) }); a.pose = step; a.t = 0; };
    if (v.step === 'in' || v.step === 'out') {
      const { from, to, k } = this.lane(a, v.at);
      const age = AGES[ageClass(ageDays(this.world, a.cat))].scale;
      const go = 62 * (age < 0.9 ? 0.8 : 1) * dt;
      v.p = Math.min(1, v.p + ((v.step === 'in' ? 1 : -1) * go) / Math.abs(to - from));
      a.t += go / (k * age * WALK_SPEED);
      if (v.p >= 1) begin(FIRST[v.at]);
      if (v.p > 0) { this.stand(a); return; }
      v.p = 0;
      this.stand(a);
      this.finish(a);
      return;
    }
    this.stand(a); // 画面の大きさが変わっても、同じ場所にいる
    a.t += this.still.matches ? 0 : dt;
    if (this.clock < v.until) return;
    if (this.still.matches || v.step === 'lick') this.finish(a);
    else if (v.step === 'dig') begin('squat');
    else if (v.step === 'squat') begin('cover');
    else if (v.at !== 'litter') begin('lick');
    else {
      // 出口に猫がいたら、少し待つ
      const door = this.exit(trayOf(this.place, this.size)!);
      const me = { ...door, rx: door.rx * 0.8 };
      if (this.clock < v.until + 5 && this.others(a).some((o) => o.of && nearness(me, o) < 1)) return;
      v.step = 'out';
      a.pose = 'walk'; a.left = false; a.yaw = 0; a.dir = 0; a.t = 0;
    }
  }
  private finish(a: Actor): void {
    const { at } = a.visit!;
    a.visit = undefined;
    this.used[at].set(a.id, this.clock);
    // 猫が少ない部屋では、使う回数も少なくする
    this.vacant[at] = this.clock + this.rng.range(PAUSE[at][1], PAUSE[at][2]) * Math.max(1, 12 / this.actors.size);
    this.wander(a);
  }

  private wander(a: Actor): void {
    if (this.use(a, 'litter')) return;
    for (const at of this.rng.chance(0.5) ? ['food', 'water'] as const : ['water', 'food'] as const) if (this.use(a, at)) return;
    const m = this.motherOf(a);
    // 子猫が家具に乗るのは、母猫も乗っているときだけ
    if (a.perch === undefined && (!m || m.perch !== undefined) && this.rng.chance(0.4) && this.seek(a, m)) return;
    const near = m && this.headed(m);
    const [x, y] = this.spot(a, near && [near.x, near.y]);
    const age = ageClass(ageDays(this.world, a.cat));
    this.go(a, x, y, this.rng.chance({ kitten: 0.55, adult: 0.25, senior: 0.03 }[age]));
  }
  private go(a: Actor, x: number, y: number, run: boolean): void {
    a.visit = undefined;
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
    // 廊下では、出入り口を通っている間もその前をふさいでおく
    if (a.pass && !(a.route && a.pass.wait < 1 && (a.pass.coming || a.pass.p < 0.7))) return undefined;
    if (a.hiddenBy || a.ghost || (a.hop && a.hop.onto !== undefined)) return undefined;
    if (a.perch !== undefined && !(this.perches[a.perch].depth > 0)) return undefined;
    const { w, deep } = this.plane();
    const k = (0.8 + y * 0.28) * (ageClass(ageDays(this.world, a.cat)) === 'kitten' ? 0.62 : 1);
    const { long, deep: thick } = this.place < 0 ? WIDE : HALF;
    const still = this.place >= 0 && !a.goal && !a.pass && EXTENT[a.pose];
    if (still) {
      const z = (0.8 + y * 0.28) * AGES[ageClass(ageDays(this.world, a.cat))].scale;
      return { of: a, x: x * w + ((still[0] + still[1]) / 2) * (a.left ? -z : z), y: y * deep, rx: ((still[1] - still[0]) / 2) * z, ry: thick * DEEP * z };
    }
    const turn = a.goal || a.pass ? Math.abs(Math.sin(a.yaw)) : 0; // 奥や手前を向くと、横幅は狭く奥行きは長い
    return { of: a, x: x * w, y: y * deep, rx: long * (1 - turn * 0.42) * k, ry: thick * (1 + turn * 0.1) * DEEP * k };
  }
  /** of のないものは、猫トイレと器 */
  private others(a: Actor): (Body & { of?: Actor })[] {
    const mate = a.then?.with;
    const cats = [...this.actors.values()].flatMap((o) => (o === a || o === mate || o.then?.with === a ? [] : this.body(o) ?? []));
    const user = this.visitor('litter');
    const list: (Body & { of?: Actor })[] = [...cats, ...this.fixtures()];
    if (user && user !== a && this.inside(user)) list.push(this.exit(trayOf(this.place, this.size)!)); // 使っている間は、出口も空けておく
    return list;
  }
  private travel(a: Actor, dt: number): void {
    const goal = a.goal!;
    const { w, deep, bounds } = this.plane();
    const [dx, dy] = [goal.x * w - a.x * w, (goal.y - a.y) * deep];
    const d = Math.hypot(dx, dy);
    const age = ageClass(ageDays(this.world, a.cat));
    const top = (a.route ? PACE : goal.run ? 175 : 50) * (age === 'adult' ? 1 : 0.8);
    if (d <= top * dt) { a.x = goal.x; a.y = goal.y; this.arrive(a); return; }
    if (d < a.best - 4) { a.best = d; a.since = this.clock; }
    // 混んでいて進めないときは、少しずつ間隔を詰めて通る。進めるようになったら元に戻す
    a.tight = clamp((a.tight ?? 0) + (this.clock - a.since > 0.7 ? dt : -dt * 0.5), 0, 1);
    if (a.route && this.clock - a.since > 3) { this.sidestep(a); return; }
    // 部屋を出る猫が進めないときは、ふさいでいる猫が場所をゆずる
    if (a.leaving && this.clock - a.since > 0.8) this.makeWay(a, Math.atan2(dy, dx));
    if (this.clock - a.since > (a.leaving ? 9 : 3.5)) {
      if (a.leaving) a.ghost = true; else { this.giveUp(a); return; }
    }
    const me = this.body(a) ?? { x: a.x * w, y: a.y * deep, rx: 1, ry: 1 };
    const others = a.ghost ? [] : this.others(a);
    const thin = a.careless ? 0.3 : 1 - a.tight * (a.route || a.leaving ? 0.65 : 0.5); // よそ見をしている猫は、体が触れるまで止まらない
    me.rx *= thin; me.ry *= thin;
    const straight = Math.atan2(dy, dx);
    const reach = Math.min(d, a.careless ? 1 : goal.run ? 150 : 95);
    const seen = a.careless ? others.filter((o) => nearness(me, o) < 1) : others;
    const way = heading(me, straight, a.dir, reach, seen, bounds);
    // 目的地に先客がいたら、その手前で止まる
    if (!a.leaving && !a.route && !a.then && d < 70 && clearance(me, straight, others, bounds) < d - 2) {
      if (!a.climb) { this.arrive(a); return; }
      if (d < 45 && !this.perches[a.climb[0]].flat) { this.arrive(a); return; }
    }
    a.dir += Math.max(-1, Math.min(1, turnBy(a.dir, way.angle))) * Math.min(1, dt * (d < 40 ? 16 : 8));
    const go = top * dt * (a.careless ? 1 : Math.max(0.35, Math.min(1, way.clear / 32)));
    // 向き直る途中でふさがっていたら、選んだ向きへそのまま足を運ぶ
    let hit: (Body & { of?: Actor }) | undefined;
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
    if (hit && a.careless) { if (hit.of) this.bump(a, hit.of); else a.careless = false; return; }
    // 体は進む向きへ。真横に近いときだけ左右を決め直し、細かく振り向かないようにする
    const c = Math.cos(a.dir);
    if (Math.abs(c) > 0.3) a.left = c < 0;
    a.yaw += (Math.atan2(Math.sin(a.dir), Math.abs(c)) - a.yaw) * Math.min(1, dt * 7);
  }
  private makeWay(a: Actor, angle: number): void {
    const { w, deep } = this.plane();
    let best: Actor | undefined;
    let low = 1.9;
    for (const o of this.others(a)) {
      if (!o.of || this.using(o.of) || o.of.goal || o.of.pass || o.of.hop || o.of.leaving || o.of.pose === 'bump') continue;
      const me = this.body(a) ?? { x: a.x * w, y: a.y * deep, rx: 1, ry: 1 };
      // 後ろにいる猫は関係ない
      if (Math.abs(turnBy(angle, Math.atan2(o.y - me.y, o.x - me.x))) > 1.7) continue;
      const n = nearness(me, o);
      if (n < low) { low = n; best = o.of; }
    }
    if (!best) return;
    this.release(best);
    this.wander(best);
  }
  private giveUp(a: Actor): void {
    a.goal = a.then = a.climb = a.visit = undefined;
    a.pose = 'sit';
    a.t = 0;
    // 重なったまま座りこまず、すぐ別の場所へ向かう
    a.restless = this.crowding(a, 'sit') > TOUCH;
    a.until = this.clock + (a.restless ? this.rng.range(0.2, 0.8) : this.rng.range(1.5, 5));
  }
  /** a が o にぶつかる。どちらも驚いて、少し離れる */
  private bump(a: Actor, o: Actor): void {
    const { w, deep } = this.plane();
    const [dx, dy] = [(o.x - a.x) * w, (o.y - a.y) * deep];
    const d = Math.hypot(dx, dy) || 1;
    const startle = (c: Actor, s: number, power: number) => {
      c.goal = c.then = c.climb = c.visit = undefined;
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
    if (!this.using(o) && !o.partner && !o.hiddenBy && !o.hop && !o.leaving && o.perch === undefined) startle(o, -1, 45);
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
  private reachable(a: Actor): number[] {
    const days = ageDays(this.world, a.cat);
    if (days < 60) return [];
    const top = days >= RETIRE_DAYS ? 72 : 999; // 高齢猫は低いところまで
    return this.perches.flatMap((p, i) => {
      if (p.pass || this.size.floor - p.y > top) return [];
      if (this.crowding(a, 'ammonite', this.perchSpot(p)) > TOUCH) return []; // すぐ前や隣に猫がいる
      for (let j: number | undefined = i; j !== undefined; j = this.perches[j].via) if (this.taken(j, a)) return [];
      return [i];
    });
  }
  private seek(a: Actor, near?: Actor): boolean {
    const list = this.reachable(a).filter((i) => !near || Math.abs(this.perches[i].x - near.x * this.size.w) < APART);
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
    [a.x, a.y] = this.spot({ ...a, perch: undefined, hop: undefined, goal: undefined }, [p.x / this.size.w, 0.05]);
    a.y = Math.min(a.y, 0.16);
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
    const { after, visit } = a;
    a.after = undefined;
    if (onto === undefined) { if (after) { this.go(a, after.x, after.y, after.run); a.visit = visit; } else this.settle(a); return; }
    a.perch = onto;
    a.x = this.perches[onto].x / this.size.w;
    a.y = Math.max(0, this.perches[onto].depth);
    if (after) { this.go(a, after.x, after.y, after.run); a.visit = visit; }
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
    // 子猫のそばにいる母猫と、その子猫は床に残す
    const family = new Set([...this.actors.values()].flatMap((a) => { const m = this.motherOf(a); return m ? [a, m] : []; }));
    for (const a of [...this.actors.values()].sort(() => this.rng.next() - 0.5)) {
      if (family.has(a) || a.goal || a.partner || a.hiddenBy) continue;
      const list = this.reachable(a);
      if (list.length && this.rng.chance(0.45)) { this.put(a, this.rng.pick(list)); a.until = this.clock + this.rng.range(4, 30); }
    }
  }

  private arrive(a: Actor): void {
    if (a.route) { this.reached(a); return; }
    a.goal = undefined;
    const plan = a.then;
    a.then = undefined;
    if (a.leaving) {
      const door = doorsOf(this.place, this.mansion.rooms, this.size)[0];
      if (!door || this.still.matches) { this.actors.delete(a.id); return; }
      a.pass = { door, p: 0, coming: false, wait: 0 };
      a.pose = 'walk';
      return;
    }
    if (a.visit) {
      const lane = this.lane(a, a.visit.at);
      if (Math.abs(a.x * this.size.w - lane.from) > 14 || Math.abs(a.y - lane.row) > 0.06) { this.settle(a); return; } // 混んでいて手前で止まった
      Object.assign(a.visit, { step: 'in', p: 0, off: [a.x - lane.from / this.size.w, a.y - lane.row] });
      a.pose = 'walk'; a.left = lane.left; a.yaw = 0;
      return;
    }
    if (a.climb) { this.next(a); return; }
    if (plan && this.idle(plan.with) && (plan.pose !== 'cuddle' || faithful(a.cat, plan.with.cat)) && this.crowding(a, plan.pose, this.ground({ ...a, x: (a.x + plan.with.x) / 2, y: plan.with.y }), plan.with) <= TOUCH) {
      a.pose = plan.pose; a.t = 0; a.partner = plan.with; plan.with.hiddenBy = a;
      a.x = (a.x + plan.with.x) / 2; a.y = plan.with.y;
      a.until = this.clock + this.rng.range(8, 18);
    } else this.settle(a);
  }
  /** 出入り口を通る。通り終えたら部屋を歩き出すか、いなくなる */
  private walkThrough(a: Actor, dt: number): void {
    const { pass } = a;
    if (!pass) return;
    a.yaw += ((pass.coming ? Math.PI / 2 : -Math.PI / 2) - a.yaw) * (pass.coming ? 1 : Math.min(1, dt * 9));
    if ((pass.wait -= dt) > 0) return;
    a.t += dt * 0.9;
    pass.p += ((pass.coming ? -1 : 1) * dt) / PASS_TIME;
    if (pass.p > 0 && pass.p < 1) return;
    a.pass = undefined;
    if (!pass.coming) { this.actors.delete(a.id); return; }
    // 手前を向いたまま歩き出し、行き先へ少しずつ向き直る
    a.dir = Math.PI / 2;
    a.goal = { x: a.x, y: a.y, run: false };
    this.wander(a);
  }
  private idle(o: Actor): boolean { return !o.pass && !o.visit && this.actors.get(o.id) === o && o.perch === undefined && !o.hop && !o.goal && !o.partner && !o.hiddenBy && !o.leaving; }

  private settle(a: Actor): void {
    a.climb = a.visit = undefined;
    const age = ageClass(ageDays(this.world, a.cat));
    const on = a.perch === undefined ? undefined : this.perches[a.perch];
    // その場でしても、ほかの猫と重ならない仕草だけから選ぶ
    const all = on ? (on.w >= 45 ? ON_WIDE : ON_PERCH) : WEIGHTS[age];
    const list = all.filter(([p]) => POSES[p].duo || this.crowding(a, p) <= TOUCH);
    if (!list.some(([p]) => !POSES[p].duo)) { // どれも重なるなら、少しして別の場所へ移る
      a.pose = 'sit';
      a.t = 0;
      a.until = this.clock + this.rng.range(0.3, 1.2);
      a.restless = true;
      return;
    }
    let n = this.rng.next() * list.reduce((s, [, k]) => s + k, 0);
    const pose = list.find(([, k]) => (n -= k) < 0)![0];
    a.pose = pose;
    a.t = 0;
    a.until = this.clock + (pose === 'jump' ? JUMP_TIME * (1 + this.rng.int(3)) : POSES[pose].kind === '寝姿' ? this.rng.range(14, 40) : this.rng.range(5, 13));
    if (on) a.until = this.clock + this.rng.range(10, 30);
    if (!POSES[pose].duo) return;
    const mother = this.motherOf(a);
    const single = list.filter(([p]) => !POSES[p].duo);
    a.pose = (single.find(([p]) => p === 'sit') ?? this.rng.pick(single))[0];
    const mates = [...this.actors.values()].filter((o) => o !== a && this.idle(o) && (pose !== 'cuddle' || faithful(a.cat, o.cat)) && (!mother || this.apart(o, mother) < APART) && ageClass(ageDays(this.world, o.cat)) === age && this.crowding(a, pose, this.ground(o), o) <= TOUCH);
    if (!mates.length) return;
    const mate = this.rng.pick(mates);
    a.then = { pose, with: mate };
    mate.until = Math.max(mate.until, this.clock + 12);
    this.go(a, clamp(mate.x + ((a.x < mate.x ? -62 : 62) * this.ground(mate).k * AGES[age].scale) / this.size.w), mate.y, false);
  }
  private release(a: Actor): void {
    const o = a.partner;
    a.partner = undefined;
    if (!o) return;
    o.hiddenBy = undefined;
    const gap = (40 * this.ground(a).k * AGES[ageClass(ageDays(this.world, a.cat))].scale) / this.size.w; // 並んで座れるだけ離れる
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
      if (a.pass) { this.walkThrough(a, dt); continue; }
      // 部屋を移ることになったら、猫トイレは終えてから、餌や水は途中でやめて出る
      if (this.inside(a) || (this.using(a) && here.has(a.id))) { this.useFixture(a, dt); continue; }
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
      // 見落としがあっても、重なったまま居続けないようにする
      if (!a.restless && a.pose !== 'bump' && Math.floor(this.clock + a.id * 0.37) !== Math.floor(this.clock - dt + a.id * 0.37) && this.crowding(a, a.pose) > TOUCH * 2) {
        a.restless = true;
        a.until = Math.min(a.until, this.clock + this.rng.range(0.2, 1.5));
      }
      // 母猫が離れていったら、子猫は 1 匹ずつ少し遅れて追いかける
      const mother = a.pose === 'bump' ? undefined : this.motherOf(a);
      if (mother && this.clock - (a.called ?? -99) > 5 && this.apart(a, mother) > APART * 1.3 && this.rng.chance(dt * 1.2)) {
        a.called = this.clock;
        this.release(a);
        this.wander(a);
        continue;
      }
      if (a.restless && this.clock > a.until && this.crowding(a, a.pose) <= TOUCH) { a.restless = false; a.until += this.rng.range(3, 9); } // 相手が先に移った
      if (this.clock > a.until) {
        this.release(a);
        const move = a.restless || this.rng.chance(a.perch === undefined ? 0.34 : 0.6);
        a.restless = false;
        if (move) this.wander(a); else this.settle(a);
      }
    }
  }

  // ---- 廊下
  private corridor(dt: number): void {
    const doors = doorsOf(this.place, this.mansion.rooms, this.size);
    for (const [id, trip] of this.mansion.trips) {
      if (this.mansion.place[id] === this.place && !this.actors.has(id)) this.depart(id, trip, doors);
    }
    this.fresh = false;
    for (const a of [...this.actors.values()]) this.stroll(a, dt, doors);
  }
  /** 廊下に加わる。開いた直後だけは途中から、あとは必ず出入り口から */
  private depart(id: number, trip: Trip, doors: Door[]): void {
    const [from, to] = [gateTo(doors, this.place, trip.from), gateTo(doors, this.place, trip.to)];
    if (!from || !to) return;
    const cat = this.world.cats[id];
    const { w, deep } = this.plane();
    const [x0, x1] = [from, to].map((d) => (d.x + d.w / 2) / w);
    // 右へ行く猫は手前、左へ行く猫は奥を歩くので、正面からぶつかりにくい。家族は近くを歩く
    const lead = trip.start * 7.31 % 1;
    const [near, far] = [115 / deep, Math.min(0.97, 500 / deep)];
    const y = near + (far - near) * ((x1 > x0 ? 0.5 : 0) + 0.5 * ((lead + (id * 0.618 % 1) * 0.35) % 1));
    const dx = x1 - x0;
    const bulge = Math.abs(dx) < 0.16 ? 0.14 : 0; // 隣り合う階段の間でも、廊下をひとまわりする
    const points: [number, number][] = [[clamp(x0 + dx * 0.22 + bulge), y], [clamp(x1 + (bulge ? bulge / 2 : (-Math.sign(dx) * 88) / w)), near + (y - near) * 0.2]];
    const a: Actor = { id, cat, skin: skinOfCat(cat), x: x0, y: 0, left: x1 < x0, yaw: Math.PI / 2, dir: Math.PI / 2, bumped: -99, best: Infinity, since: 0, pose: 'walk', t: id, until: 0, leaving: false, shown: 0, motion: new Motion(),
      route: { from: from.to, to: to.to, trip, points, leg: 0 } };
    const mother = this.actors.get(cat.mother);
    const born = !this.fresh && mother?.route?.trip === trip && ageDays(this.world, cat) < 5;
    const u = (this.mansion.clock - trip.start) / (trip.end - trip.start);
    if (born && !mother.pass) { a.route!.leg = mother.route!.leg > 1 ? 1 : mother.route!.leg; this.placeNear(a, mother.x, mother.y); }
    else if (this.fresh && u > 0.12) {
      const at = along([[x0, 0], ...points], Math.min(1, u / 0.85));
      a.route!.leg = at.leg > 0 ? 1 : 0;
      this.placeNear(a, at.x, at.y);
    } else a.pass = { door: from, p: 1, coming: true, wait: Infinity };
    this.actors.set(id, a);
    if (!a.pass) this.aim(a, points[a.route!.leg]);
  }
  /** (x, y) のそばで、ほかの猫と重ならない場所に置く */
  private placeNear(a: Actor, x: number, y: number): void {
    const { w, deep } = this.plane();
    const others = this.others(a);
    const low = 90 / deep; // 出入り口の前はあけておく
    let far = -1;
    for (let i = 0; i < 40 && far < 1.1; i++) {
      const [px, py] = [clamp(x + (this.rng.range(-14, 14) * i) / w), clamp(y + (this.rng.range(-14, 14) * i) / deep, low, 1)];
      const me = this.body({ ...a, pass: undefined, goal: undefined }, px, py)!;
      const room = Math.min(9, ...others.map((o) => nearness(me, o)));
      if (room > far) { far = room; a.x = px; a.y = py; }
    }
  }
  private aim(a: Actor, [x, y]: [number, number]): void {
    a.goal = { x, y, run: false };
    a.pose = 'walk';
    a.best = Infinity;
    a.since = this.clock;
  }
  /** 出入り口の前は、出る猫と入る猫が同時には使わない */
  private gateBusy(gate: number, me: Actor, entering: boolean): boolean {
    for (const o of this.actors.values()) {
      const { route: r, pass } = o;
      if (o === me || !r) continue;
      if (entering && r.from === gate && ((pass?.coming && pass.wait < 1) || (!pass && r.leg === 0 && o.y * this.plane().deep < 100))) return true;
      // 待っている猫がいれば、出るほうが譲る。入るほうは続けて通れる
      if (!entering && r.to === gate && (r.leg === 2 || (r.leg === 3 && (pass ? pass.p < 0.7 : !r.aside)))) return true;
    }
    return false;
  }
  private stroll(a: Actor, dt: number, doors: Door[]): void {
    const r = a.route!;
    const { w, deep } = this.plane();
    const [from, to] = [r.from, r.to].map((n) => doors.find((d) => d.to === n));
    if (!from || !to) { this.actors.delete(a.id); return; }
    if (a.pass) {
      const { pass } = a;
      pass.door = pass.coming ? from : to;
      a.x = (pass.door.x + pass.door.w / 2) / w;
      a.y = 0;
      a.tight = 0;
      a.yaw += ((pass.coming ? Math.PI / 2 : -Math.PI / 2) - a.yaw) * (pass.coming ? 1 : Math.min(1, dt * 9));
      if (pass.wait === Infinity) {
        // 出られないうちに行き先へ着く時刻を過ぎたら、見えないまま移ったことにする
        if (this.mansion.trips.get(a.id) !== r.trip) { this.actors.delete(a.id); return; }
        if (this.gateBusy(r.from, a, false)) return;
        const front = this.body({ ...a, pass: { ...pass, wait: 0 } })!;
        if (this.others(a).some((o) => nearness(front, o) < 1.05)) return;
        pass.wait = 0.3;
      }
      if ((pass.wait -= dt) > 0) return;
      if (!this.still.matches) a.t += dt * 0.9;
      pass.p += ((pass.coming ? -1 : 1) * dt) / PASS_TIME;
      if (pass.p > 0 && pass.p < 1) return;
      a.pass = undefined;
      if (!pass.coming) { this.actors.delete(a.id); return; }
      a.dir = Math.PI / 2;
      this.aim(a, r.points[0]);
      return;
    }
    const front: [number, number] = [(to.x + to.w / 2) / w, 0];
    if (r.leg === 1 || r.leg === 2) {
      // 行き先の近くまで来たら、空いていれば入り、ふさがっていれば待つ
      const close = r.leg === 2 || Math.hypot((a.x - front[0]) * w, (a.y - front[1]) * deep) < 210;
      if (close && !this.gateBusy(r.to, a, true)) { r.leg = 3; r.aside = false; this.aim(a, front); }
      else if (r.leg === 2) {
        a.t += this.still.matches ? 0 : dt;
        return;
      }
    }
    if (r.leg < 2 && a.goal && Math.hypot((a.x - a.goal.x) * w, (a.y - a.goal.y) * deep) < 32) { this.reached(a); return; }
    const t = a.t;
    this.travel(a, dt);
    if (this.still.matches) a.t = t;
  }
  private reached(a: Actor): void {
    const r = a.route!;
    if (r.aside) { r.aside = false; this.aim(a, r.leg === 3 ? this.frontOf(r.to) : r.points[r.leg]); return; }
    if (r.leg === 0) { r.leg = 1; this.aim(a, r.points[1]); return; }
    a.goal = undefined;
    if (r.leg === 1) { r.leg = 2; a.pose = 'sit'; a.t = 0; return; }
    a.pass = { door: doorsOf(this.place, this.mansion.rooms, this.size).find((d) => d.to === r.to)!, p: 0, coming: false, wait: 0 };
  }
  private frontOf(gate: number): [number, number] {
    const d = doorsOf(this.place, this.mansion.rooms, this.size).find((o) => o.to === gate)!;
    return [(d.x + d.w / 2) / this.size.w, 0];
  }
  /** 進めなくなったら、近くの空いているほうへいったんよける */
  private sidestep(a: Actor): void {
    const r = a.route!;
    const { w, deep, bounds } = this.plane();
    const me = this.body(a)!;
    const others = this.others(a);
    let best: [number, number] = [a.x, a.y];
    let far = -1;
    for (let i = 0; i < 10; i++) {
      const angle = this.rng.range(-Math.PI, Math.PI);
      const go = Math.min(80, clearance(me, angle, others, bounds));
      if (go > far) { far = go; best = [clamp(a.x + (Math.cos(angle) * go) / w), clamp(a.y + (Math.sin(angle) * go) / deep, r.leg === 3 ? 0 : 75 / deep, 1)]; }
    }
    r.aside = !r.aside;
    this.aim(a, r.aside ? best : r.leg === 3 ? this.frontOf(r.to) : r.points[r.leg]);
  }

  private threshold(a: Actor): Threshold | undefined { return a.pass && through(wayOf(this.place, a.pass.door), a.pass.door, this.size, a.pass.p); }
  private spotOf(a: Actor): Spot {
    const at = this.threshold(a);
    if (at) return at;
    if (a.hop) {
      const { from, to, t } = a.hop;
      const u = leapAt(t);
      return { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u, k: from.k + (to.k - from.k) * u };
    }
    if (this.inside(a)) { // 縁をまたぐ間は少し浮き、中では砂に足先が埋まる
      const [at, { p }] = [this.ground(a), a.visit!];
      return { ...at, y: at.y - (Math.sin(p * Math.PI) * 11 - 4 * p) * at.k };
    }
    return a.perch === undefined ? this.ground(a) : this.perchSpot(this.perches[a.perch]);
  }
  private perchSpot(p: Perch): Spot { return { x: p.x, y: p.y, k: 0.8 + Math.max(0, p.depth) * 0.28 }; }
  /** 重なりの順。飛んでいる間は家具の猫より手前、床の猫より奥 */
  private depth(a: Actor): number { return a.pass ? -0.4 - a.pass.p * 0.1 : a.hop ? -0.5 : a.perch === undefined ? a.y : this.perches[a.perch].depth; }
  private ground(a: Actor): Spot {
    const { w, h, floor } = this.size;
    return { x: a.x * w, y: floor + 16 + a.y * (h - floor - 26), k: 0.8 + a.y * 0.28 };
  }

  /** 猫が通るときだけドアを開ける */
  private swing(actors: Actor[], dt: number): void {
    const { w } = this.size;
    for (const d of doorsOf(this.place, this.mansion.rooms, this.size)) {
      if (wayOf(this.place, d) !== 'door') continue;
      const mid = d.x + d.w / 2;
      const busy = actors.some((a) => (a.pass ? a.pass.door.to === d.to : a.route ? a.route.leg === 3 && a.route.to === d.to : a.leaving && Math.hypot(a.x * w - mid, a.y * 200) < 110));
      const was = this.open.get(d.to) ?? 0;
      const k = this.still.matches ? +busy : clamp(was + (busy ? dt * 4 : -dt * 2.5), 0, 1);
      this.open.set(d.to, k);
    }
  }
  /** 開いているドア。背景に描いてあるドアを蝶番の側へ縮め、奥を見せる。bg は (left, top) から u 倍で描いた背景 */
  private paintDoors(g: CanvasRenderingContext2D, bg: HTMLCanvasElement, u: number, left = 0, top = 0): void {
    for (const d of doorsOf(this.place, this.mansion.rooms, this.size)) {
      const k = this.open.get(d.to);
      if (!k) continue;
      const leaf = d.w * (1 - 0.82 * k * k * (3 - 2 * k));
      const inside = g.createLinearGradient(0, d.y, 0, d.y + d.h);
      inside.addColorStop(0, '#5b4344'); inside.addColorStop(0.75, '#8a6a58'); inside.addColorStop(1, '#b08a68');
      g.fillStyle = inside;
      g.fillRect(d.x, d.y, d.w, d.h);
      g.drawImage(bg, (d.x - left) * u, (d.y - top) * u, d.w * u, d.h * u, d.x, d.y, leaf, d.h);
      g.fillStyle = `rgba(50,30,34,${0.28 * k})`;
      g.fillRect(d.x, d.y, leaf, d.h);
      g.fillStyle = '#e8dcc6';
      g.fillRect(d.x + leaf, d.y, 3 * k, d.h);
    }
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

    if (this.place < 0) this.corridor(dt);
    const actors = this.seen();
    this.swing(actors, dt);
    this.paintDoors(g, this.bg.canvas, pw / s.w);
    const limit = performance.now() + (this.clock - this.openedAt < 1 ? 40 : 8); // 毛皮は少しずつ用意し、部屋に入った直後だけ急ぐ
    for (const a of actors) {
      const partner = a.partner?.skin;
      while (performance.now() < limit && (a.skin.warm() || partner?.warm()));
      if (a.skin.pending() || partner?.pending()) continue;
      a.shown = Math.min(1, a.shown + dt * 4);
      this.paintCat(g, a, pw / s.w, dt);
      this.paintRim(g, a, this.bg.canvas, pw / s.w);
    }
  }
  /** 猫トイレの中や器の前にいる猫の手前に、背景から正面の縁を写す */
  private paintRim(g: CanvasRenderingContext2D, a: Actor, bg: HTMLCanvasElement, u: number, left = 0, top = 0): void {
    if (!this.using(a)) return;
    const [tray, dish] = [trayOf(this.place, this.size)!, dishesOf(this.place, this.size)!];
    const { x, y, k, rim } = this.inside(a) ? { ...tray, rim: TRAY_FRONT } : { ...dish, x: dish.x + (a.visit!.at === 'food' ? -1 : 1) * dish.gap * dish.k, rim: BOWL_FRONT };
    g.save();
    g.translate(x, y); g.scale(k, k);
    g.clip(new Path2D(rim));
    g.scale(1 / k, 1 / k); g.translate(-x, -y);
    g.drawImage(bg, left, top, bg.width / u, bg.height / u);
    g.restore();
  }
  /** 絵に出る猫を、奥から順に */
  private seen(): Actor[] {
    return [...this.actors.values()].filter((a) => (this.place < 0 ? !a.pass || a.pass.wait < 1 : !a.hiddenBy)).sort((a, b) => this.depth(a) - this.depth(b));
  }
  /** u は部屋の座標 1 あたりの画素数。photo なら、時間を進めず、選んだ印も描かない */
  private paintCat(g: CanvasRenderingContext2D, a: Actor, u: number, dt: number, photo = false): void {
    const { x, y, k } = this.spotOf(a);
    const at = this.threshold(a);
    const alpha = a.pass ? at!.alpha : photo ? 1 : a.shown;
    if (!alpha || (a.pass && a.pass.p >= 1)) return;
    const age = ageClass(ageDays(this.world, a.cat));
    const size = age === 'kitten' ? 0.62 : 1;
    g.save();
    if (at?.below !== undefined) { g.beginPath(); g.rect(0, 0, this.size.w, at.below); g.clip(); } // 階段を降りると、床の下へ隠れていく
    g.globalAlpha = alpha;
    g.translate(x, y);
    g.scale(k, k);
    const on = a.perch === undefined ? undefined : this.perches[a.perch];
    const [sx, sy] = [Math.min(on ? on.w / k + 4 : 99, (a.partner ? 78 : 54 - (a.goal ? Math.abs(Math.sin(a.yaw)) * 22 : 0)) * size), 9 * size];
    if (a.hop) g.globalAlpha *= 1 - Math.sin(leapAt(a.hop.t) * Math.PI);
    g.drawImage(shadow, -sx, -sy, sx * 2, sy * 2);
    g.globalAlpha = alpha;
    this.cat(g, a, x, y, k, u * k, age, dt, photo);
    if (!photo && (a.id === this.selected || a.partner?.id === this.selected)) {
      const dx = a.partner ? (a.id === this.selected ? -26 : 26) * size * (a.left ? -1 : 1) : 0;
      const top = -96 * size - (this.still.matches ? 0 : Math.abs(Math.sin(this.clock * 4)) * 5);
      g.fillStyle = '#c8553d'; g.strokeStyle = '#fff'; g.lineWidth = 2.5;
      const m = new Path2D(`M${dx - 9} ${top - 12}h18l-9 13Z`);
      g.stroke(m); g.fill(m);
    }
    g.restore();
  }

  private cat(g: CanvasRenderingContext2D, a: Actor, x: number, y: number, k: number, scale: number, age: AgeClass, dt: number, photo = false): void {
    const draw = (to: CanvasRenderingContext2D) => drawCat(to, a.skin, {
      pose: a.pose, t: a.t, yaw: a.goal || a.pose === 'bump' || a.pass || this.place < 0 ? a.yaw : 0, age, left: a.left, partner: a.partner?.skin,
      moving: { motion: a.motion, partner: a.partner?.motion, x: x / k, dt: photo ? 0 : this.still.matches ? 1 : dt },
    });
    if (photo) { draw(g); return; }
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

  /** いま見えているとおりに、area の範囲を w×h の絵に描き直す。猫の動きは進めない */
  photo(area: Area, w: number, h: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (!g) throw new Error('canvas');
    const u = w / area.w;
    g.setTransform(u, 0, 0, u, -area.x * u, -area.y * u);
    drawPlace(g, this.size, this.place, this.mansion.rooms, seasonOf(monthOf(this.world.day)));
    // 開いたドアと、猫トイレや器の縁は、背景から写す
    const bg = document.createElement('canvas');
    if ([...this.actors.values()].some((a) => this.using(a)) || [...this.open.values()].some(Boolean)) {
      bg.width = w; bg.height = h;
      bg.getContext('2d')!.drawImage(c, 0, 0);
      this.paintDoors(g, bg, u, area.x, area.y);
    }
    for (const a of this.seen()) {
      while (a.skin.warm() || a.partner?.skin.warm());
      this.paintCat(g, a, u, 0, true);
      this.paintRim(g, a, bg, u, area.x, area.y);
    }
    bg.width = bg.height = 0;
    return c;
  }
  /** 猫の体の中心。ここにいなければ undefined */
  whereIs(id: number): { x: number; y: number } | undefined {
    const own = this.actors.get(id);
    const a = own?.hiddenBy ?? own;
    if (!a) return;
    const { x, y, k } = this.spotOf(a);
    return { x, y: y - 42 * k * AGES[ageClass(ageDays(this.world, a.cat))].scale };
  }

  /** 画面上の位置にあるものを返す */
  hit(px: number, py: number): { cat: number } | { place: number } | undefined {
    const u = this.size.w / this.canvas.clientWidth;
    const [x, y] = [px * u, py * u];
    const list = [...this.actors.values()].filter((a) => !a.hiddenBy && a.shown > 0 && !(a.pass && a.pass.p > 0.8)).sort((a, b) => this.depth(b) - this.depth(a));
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
