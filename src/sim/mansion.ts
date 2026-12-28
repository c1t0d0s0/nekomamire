import { L } from '../i18n';
import { Rng } from '../rng';
import { ageDays, NONE, type Cat, type World } from './world';

export const PER_ROOM = 20;
export const PER_FLOOR = 4;
/** これを超えた部屋からは、空いている部屋へ移る */
export const CROWDED = 22;
/** この日数(約半年)までの子猫は、母猫のそばで過ごし、部屋を移るときもついて行く */
export const NURSING_DAYS = 182;

export const floorOf = (place: number): number => (place >= 0 ? Math.floor(place / PER_FLOOR) : -place - 1);
export const corridorOf = (floor: number): number => -floor - 1;

/** 一緒に動く家族が、1 匹ずつ間をあけて出入りする秒数 */
export const GAP = 0.4;

/** 廊下を歩いている間の記録。家族は同じ記録を共有する */
export interface Trip { from: number; to: number; start: number; end: number; /** 一緒に出発した数 */ size: number }

/**
 * 猫の居場所。部屋は 0 以上、廊下は -(階 + 1)。
 * 仕草と同じく、時間の速度ではなく実際の秒数で動く。
 */
export class Mansion {
  place: number[] = [];
  trips = new Map<number, Trip>();
  rooms = 1;
  clock = 0;
  private counts: number[] = [];

  constructor(readonly world: World, readonly rng: Rng, saved?: number[]) {
    this.rooms = roomsFor(world.cats.length);
    this.counts = Array(this.rooms).fill(0);
    if (saved?.length === world.cats.length && saved.every((r) => Number.isInteger(r) && r >= 0 && r < this.rooms)) {
      this.place = [...saved];
      // 前に別の部屋へ移っていた子猫も、母猫の部屋に戻す
      for (const c of world.cats) if (this.nursing(c)) this.place[c.id] = this.place[c.mother];
      for (const r of this.place) this.counts[r]++;
    }
    this.sync();
    this.settle();
  }

  get floors(): number { return Math.ceil(this.rooms / PER_FLOOR); }
  count(place: number): number {
    if (place >= 0) return this.counts[place] ?? 0;
    let n = 0;
    for (const id of this.trips.keys()) if (this.place[id] === place) n++;
    return n;
  }
  catsIn(place: number): number[] {
    const list: number[] = [];
    for (let i = 0; i < this.place.length; i++) if (this.place[i] === place) list.push(i);
    return list;
  }
  /** 保存用。廊下の猫は行き先の部屋にいることにする */
  snapshot(): number[] { return this.place.map((p, id) => (p >= 0 ? p : this.trips.get(id)!.to)); }

  /** 生まれた子猫を母猫の部屋に入れ、部屋を増やす */
  sync(): void {
    const { cats } = this.world;
    this.rooms = Math.max(this.rooms, roomsFor(cats.length));
    while (this.counts.length < this.rooms) this.counts.push(0);
    for (let id = this.place.length; id < cats.length; id++) {
      const m = cats[id].mother;
      const trip = m === NONE ? undefined : this.trips.get(m);
      const place = m === NONE ? this.emptiest() : this.place[m];
      this.place.push(place);
      if (trip) this.trips.set(id, trip); // 母猫が廊下にいれば一緒に歩く
      this.counts[trip ? trip.to : place]++;
    }
  }

  private emptiest(): number {
    let best = 0;
    for (let r = 1; r < this.rooms; r++) if (this.counts[r] < this.counts[best]) best = r;
    return best;
  }
  nursing(c: Cat): boolean { return c.mother !== NONE && ageDays(this.world, c) < NURSING_DAYS; }

  /** 混んだ部屋の猫をすぐに空いた部屋へ移す(開いた直後や早送り用) */
  settle(): void {
    const members: number[][] = this.counts.map(() => []);
    this.place.forEach((p, id) => { if (p >= 0) members[p].push(id); });
    for (let r = 0; r < this.rooms; r++) {
      for (const id of members[r]) {
        if (this.counts[r] <= CROWDED) break;
        const group = this.family(id);
        if (!group) continue;
        const to = this.emptiest();
        if (this.counts[to] + group.length > CROWDED) continue;
        for (const g of group) { this.place[g] = to; this.counts[r]--; this.counts[to]++; }
      }
    }
  }

  /** 一緒に動く猫。小さい子猫は自分からは動かない */
  private family(id: number): number[] | undefined {
    const c = this.world.cats[id];
    if (this.nursing(c)) return undefined;
    const group = [id];
    // 子猫は生まれた順に並ぶので、新しい方から見れば足りる
    for (let i = this.world.cats.length - 1; i >= 0 && this.nursing(this.world.cats[i]); i--) {
      if (this.world.cats[i].mother === id && this.place[i] === this.place[id]) group.push(i);
    }
    return group;
  }

  /** 実際の秒数 dt だけ進める */
  step(dt: number): void {
    this.clock += dt;
    const next = new Map<Trip, Trip | null>(); // 家族は同じ記録なので、まとめて次へ進める
    for (const [id, t] of this.trips) {
      if (this.clock < t.end) continue;
      const here = floorOf(this.place[id]);
      if (!next.has(t)) {
        const step = Math.sign(floorOf(t.to) - here); // 階段では 1 階ずつ移る
        next.set(t, step ? { from: corridorOf(here), to: t.to, start: this.clock, end: this.clock + this.rng.range(8, 11) + (t.size - 1) * GAP, size: t.size } : null);
      }
      const n = next.get(t);
      if (n) {
        this.place[id] = corridorOf(here + Math.sign(floorOf(t.to) - here));
        this.trips.set(id, n);
      } else {
        this.trips.delete(id);
        this.place[id] = t.to;
      }
    }
    if (this.rooms < 2) return;
    const resident = this.place.length;
    const expected = (resident * dt) / 160; // 1 匹あたり平均 160 秒に 1 回。これより多いと廊下が混みすぎる
    let moves = Math.floor(expected) + (this.rng.chance(expected % 1) ? 1 : 0);
    for (moves = Math.min(moves, 40); moves > 0; moves--) this.leave(this.rng.int(resident), false);
    let excess = 0;
    for (let r = 0; r < this.rooms && excess < 40; r++) if (this.counts[r] > CROWDED) {
      for (const id of this.catsIn(r)) {
        if (this.counts[r] <= CROWDED || excess >= 40) break;
        if (this.leave(id, true)) excess++;
      }
    }
  }

  private leave(id: number, crowded: boolean): boolean {
    const from = this.place[id];
    if (from < 0) return false;
    const group = this.family(id);
    if (!group) return false;
    let to = this.emptiest();
    if (!crowded) {
      const mate = this.world.cats[id].mate;
      const floor = floorOf(from);
      if (mate !== NONE && this.place[mate] >= 0 && this.rng.chance(0.4)) to = this.place[mate];
      else {
        const f = this.rng.chance(0.75) ? floor : floor + this.rng.pick([-1, 1]);
        to = f * PER_FLOOR + this.rng.int(PER_FLOOR);
      }
      if (to < 0 || to >= this.rooms) return false;
    }
    if (to === from || this.counts[to] + group.length > CROWDED) return false;
    const trip: Trip = { from, to, start: this.clock, end: this.clock + this.rng.range(10, 14) + (group.length - 1) * GAP, size: group.length };
    for (const g of group) {
      this.place[g] = corridorOf(floorOf(from));
      this.trips.set(g, trip);
      this.counts[from]--;
      this.counts[to]++; // 行き先に席を取っておく
    }
    return true;
  }
}

export const roomsFor = (cats: number): number => Math.max(1, Math.ceil(cats / PER_ROOM));

const THEMES = ['居間', '和室', 'ひだまり', '遊び部屋', '図書室', '寝室'] as const;
export type Theme = (typeof THEMES)[number];
/** 同じ階に同じ内装が並ばないようにずらす */
export const themeOf = (room: number): Theme => THEMES[(room + Math.floor(room / PER_FLOOR)) % THEMES.length];
export function roomName(place: number): string {
  const floor = floorOf(place) + 1;
  if (place < 0) return L(`${floor}階の廊下`, `Floor ${floor} hallway`);
  const no = `${floor}${String((place % PER_FLOOR) + 1).padStart(2, '0')}`;
  return L(`${no}号室`, `Room ${no}`);
}
