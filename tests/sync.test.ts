import { beforeEach, expect, test, vi } from 'vitest';
import { CloudError, type Doc, type Remote, type Trouble } from '../src/cloud/remote';
import { BEAT_MS, PULL_MS, sameHistory, Sync, SYNC_KEY, type Choice, type Status } from '../src/cloud/sync';
import { randomGenotype } from '../src/genetics/genotype';
import { Rng } from '../src/rng';
import { Clock } from '../src/sim/clock';
import { advance, createWorld } from '../src/sim/world';
import { pack, unpack, type Session } from '../src/storage/save';

let time = 0; // 本当の時刻
beforeEach(() => { time = 1_800_000_000_000; });

/** ルールと同じ条件で書き込みを受ける、クラウドの代用品 */
class Server {
  doc: Doc | null = null;
  writes = 0;
  remote(d: Device): Remote {
    const check = () => { if (d.trouble) throw new CloudError(d.trouble); };
    return {
      read: async (_, full) => {
        await null; check(); time += 50;
        return { doc: this.doc && { ...this.doc, data: full ? this.doc.data : undefined }, time };
      },
      write: async (_, doc, token) => {
        await null; check(); time += 50;
        if (d.refuse || (this.doc?.token ?? null) !== token || doc.rev !== (this.doc?.rev ?? 0) + 1) throw new CloudError('changed');
        this.doc = { ...doc, token: `t${++this.writes}` };
        await d.beforeReply?.();
        if (d.loseReply) { d.loseReply = false; throw new CloudError('offline'); }
        return { token: this.doc.token, time };
      },
    };
  }
}
class Device {
  store = new Map<string, string>();
  text: string | null = null;
  trouble: Trouble | null = null;
  refuse = false;
  loseReply = false;
  beforeReply?: () => void;
  log: string[] = [];
  answer: Choice | null = 'mine';
  asked: [string | null, string | null, boolean][] = [];
  status?: Status;
  sync!: Sync;
  constructor(readonly server: Server, readonly skew = 0) { this.open(); }
  now = () => time + this.skew;
  open(): void {
    this.use();
    this.sync = new Sync(null, {
      current: () => this.text,
      adopt: (t, lost) => { this.text = t; this.log.push(t === null ? '消えた' : lost ? '負けた' : '替えた'); },
      choose: async (...a) => { this.asked.push(a); return this.answer; },
      discard: async () => true,
      signOut: () => this.log.push('ログアウト'),
      onStatus: (s) => { this.status = s; },
    }, this.now);
  }
  use(): void {
    vi.stubGlobal('localStorage', { getItem: (k: string) => this.store.get(k) ?? null, setItem: (k: string, v: string) => { this.store.set(k, v); }, removeItem: (k: string) => { this.store.delete(k); } });
  }
  async login(uid = 'u'): Promise<void> { this.use(); await this.sync.begin(uid, this.server.remote(this)); }
  async pull(): Promise<void> { this.use(); await this.sync.go({}); }
  get session(): Session { return unpack(this.text!); }
  /** 今の時刻まで進めて、画面の操作と同じ順で保存し、伝える */
  async operate(change: (s: Session) => void = () => {}): Promise<void> {
    this.use();
    const s = this.session;
    advance(s.world, s.clock.take(this.now()));
    change(s);
    this.text = pack(s);
    this.sync.operated();
    await this.sync.go({});
  }
  settle(): Session { const s = this.session; advance(s.world, s.clock.take(this.now())); this.text = pack(s); return s; }
}
function game(seed: number, days = 0, at = time): string {
  const rng = new Rng(seed);
  const world = createWorld(Array.from({ length: 10 }, (_, i) => randomGenotype(i % 2 ? 'XY' : 'XX', rng)), seed);
  advance(world, days);
  return pack({ world, rooms: [], clock: new Clock(2, false, at), finished: false });
}
async function pair(skew = 0): Promise<[Device, Device, Server]> {
  const server = new Server();
  const [a, b] = [new Device(server), new Device(server, skew)];
  a.text = game(1);
  await a.login();
  await b.login();
  return [a, b, server];
}

test('記録のある端末でログインすると送り、別の端末はそれを受け取る', async () => {
  const [a, b, server] = await pair();
  expect(server.doc?.rev).toBe(1);
  expect([a.status, b.status, a.sync.pending, a.log, b.log]).toEqual(['synced', 'synced', false, [], ['替えた']]);
  expect(sameHistory(a.text!, b.text!)).toBe(true);
});
test('どちらの端末の操作も、もう片方に届き、同じ猫たちが育つ', async () => {
  const [a, b] = await pair();
  time += 400_000;
  await b.operate((s) => { s.clock.speed = 5; });
  await a.pull();
  expect(a.session.clock.speed).toBe(5);
  time += 400_000;
  await a.operate((s) => { s.clock.paused = true; });
  await b.pull();
  time += 400_000;
  const [x, y] = [a.settle(), b.settle()];
  expect(Math.abs(x.world.day - 2800)).toBeLessThanOrEqual(2); // 通信にかかった時間のぶんだけ延びる
  expect(x.world.cats.length).toBeGreaterThan(10);
  expect(y.world).toEqual(x.world);
  expect([a.asked, b.asked]).toEqual([[], []]);
});
test('端末の時計がずれていても、同じ日になる', async () => {
  for (const skew of [-3_600_000, 3_600_000]) {
    const [a, b] = await pair(skew);
    time += 1_000_000;
    expect(Math.abs(b.settle().world.day - a.settle().world.day)).toBeLessThanOrEqual(1);
    await b.operate((s) => { s.clock.speed = 4; });
    await a.pull();
    time += 500_000;
    expect(Math.abs(b.settle().world.day - a.settle().world.day)).toBeLessThanOrEqual(1);
  }
});
test('時間が進んだだけの保存では、ほかの端末の画面を差し替えない', async () => {
  const [a, b, server] = await pair();
  time += BEAT_MS;
  a.settle();
  a.use(); a.sync.tick();
  await a.sync.go({});
  expect(server.doc?.rev).toBe(2);
  await b.pull();
  expect(b.log).toEqual(['替えた']);
  // そのあとの操作は、食い違いにならない
  await b.operate((s) => { s.clock.paused = true; });
  expect([server.doc?.rev, b.log, b.asked]).toEqual([3, ['替えた'], []]);
});
test('止まっている間は送らず、確かめる間隔も守る', async () => {
  const [a, , server] = await pair();
  await a.operate((s) => { s.clock.paused = true; });
  const { rev } = server.doc!;
  const read = vi.spyOn(a.sync, 'go');
  time += 1000; a.sync.tick();
  expect(read).not.toHaveBeenCalled();
  time += PULL_MS; a.sync.tick(); a.sync.tick();
  expect(read).toHaveBeenCalledTimes(1);
  time += BEAT_MS; a.sync.tick();
  await a.sync.go({ leaving: true });
  expect(server.doc!.rev).toBe(rev);
});
test('同時に操作したら先に届いたほうに合わせ、負けたことを知らせる', async () => {
  const [a, b, server] = await pair();
  await a.operate((s) => { s.clock.speed = 5; });
  await b.operate((s) => { s.clock.speed = 1; });
  expect([b.log, b.asked, b.session.clock.speed, b.sync.pending]).toEqual([['替えた', '負けた'], [], 5, false]);
  expect(unpack(server.doc!.data!).clock.speed).toBe(5);
});
test('圏外で操作したら、つながったときに送る', async () => {
  const [a, b] = await pair();
  b.trouble = 'offline';
  await b.operate((s) => { s.clock.speed = 1; });
  expect([b.status, b.sync.pending]).toEqual(['offline', true]);
  b.trouble = null;
  b.open(); // 閉じて開き直しても覚えている
  await b.login();
  expect([b.status, b.sync.pending, b.asked]).toEqual(['synced', false, []]);
  await a.pull();
  expect(a.session.clock.speed).toBe(1);
});
test('圏外の間にほかの端末でも操作されていたら、どちらを残すか尋ねる', async () => {
  for (const answer of ['mine', 'theirs'] as const) {
    const [a, b, server] = await pair();
    b.trouble = 'offline';
    await b.operate((s) => { s.clock.speed = 1; });
    await a.operate((s) => { s.clock.speed = 5; });
    b.trouble = null;
    b.answer = answer;
    await b.pull();
    expect(b.asked.map((x) => x[2])).toEqual([false]);
    const speed = answer === 'mine' ? 1 : 5;
    expect([unpack(server.doc!.data!).clock.speed, b.session.clock.speed, b.sync.pending]).toEqual([speed, speed, false]);
    await a.pull();
    expect(a.session.clock.speed).toBe(speed);
  }
});
test('書き込みの返事だけが届かなくても、自分の操作とぶつからない', async () => {
  const [, b, server] = await pair();
  b.loseReply = true;
  b.use();
  const s = b.session; s.clock.speed = 1; b.text = pack(s);
  b.sync.operated();
  await b.sync.go({});
  s.clock.speed = 3; b.text = pack(s); // 気づかないうちに次の操作をしても同じ
  b.sync.operated();
  await b.sync.go({});
  expect([b.asked, b.sync.pending, unpack(server.doc!.data!).clock.speed]).toEqual([[], false, 3]);
});
test('送っている間に操作しても、最後の操作が残る', async () => {
  const [a, b, server] = await pair();
  b.beforeReply = () => {
    b.beforeReply = undefined;
    const s = b.session; s.clock.paused = true; b.text = pack(s);
    b.sync.operated();
  };
  await b.operate((s) => { s.clock.speed = 1; });
  expect([b.sync.pending, server.doc?.rev]).toEqual([false, 3]);
  await a.pull();
  expect([a.session.clock.speed, a.session.clock.paused]).toEqual([1, true]);
});
test('やり直すと、ほかの端末も最初の画面に戻り、古い記録は復活しない', async () => {
  const [a, b, server] = await pair();
  a.use();
  a.text = null;
  a.sync.operated(true);
  await a.sync.go({});
  expect(server.doc?.data).toBe('');
  time += BEAT_MS;
  b.settle();
  b.use(); b.sync.tick();
  await b.sync.go({});
  expect([b.text, b.log, server.doc?.data]).toEqual([null, ['替えた', '消えた'], '']);
  b.text = game(2);
  b.sync.operated();
  await b.sync.go({});
  await a.pull();
  expect(sameHistory(a.text!, b.text!)).toBe(true);
});
test('この端末の記録が見つからないだけなら、クラウドの猫は消さない', async () => {
  const [a, , server] = await pair();
  a.text = null;
  a.use(); a.sync.operated();
  await a.sync.go({});
  expect(server.doc?.data).not.toBe('');
  a.open();
  await a.login();
  expect(a.text).not.toBeNull();
});
test('初めてのログインで、両方に別の猫たちがいれば尋ねる', async () => {
  for (const answer of ['mine', 'theirs', null] as const) {
    const [a, , server] = await pair();
    const c = new Device(server);
    c.text = game(2);
    c.answer = answer;
    const [mine, theirs] = [c.text, a.text!];
    await c.login();
    expect(c.asked.map((x) => x[2])).toEqual([true]);
    expect(sameHistory(server.doc!.data!, answer === 'mine' ? mine : theirs)).toBe(true);
    expect(sameHistory(c.text!, answer === 'theirs' ? theirs : mine)).toBe(true);
    expect(c.log).toEqual(answer === 'theirs' ? ['替えた'] : answer ? [] : ['ログアウト']);
    expect(c.sync.known).toBe(answer !== null);
  }
});
test('同じ猫たちなら尋ねずに、先まで進んだほうを使う', async () => {
  const [, , server] = await pair();
  const c = new Device(server);
  c.text = game(1, 3000);
  await c.login();
  expect([c.asked, unpack(server.doc!.data!).world.day]).toEqual([[], 3000]);
  const d = new Device(server);
  d.text = game(1, 1000);
  await d.login();
  expect([d.asked, d.session.world.day]).toEqual([[], 3000]);
});
test('断られたとき、大きすぎるとき、読めない形式のときは、書き換えずに知らせる', async () => {
  const [a, b, server] = await pair();
  a.refuse = true;
  await a.operate();
  expect([a.status, a.sync.pending, server.doc?.rev]).toEqual(['denied', true, 1]);

  const s = b.session;
  while (s.world.cats.length < 40_000) s.world.cats.push({ ...s.world.cats[0], id: s.world.cats.length });
  b.text = pack(s);
  b.use(); b.sync.operated();
  await b.sync.go({});
  expect([b.status, b.sync.pending, server.doc?.rev]).toEqual(['big', true, 1]);

  server.doc!.data = server.doc!.data!.replace('"version":1', '"version":9');
  const c = new Device(server);
  c.text = game(3);
  await c.login();
  expect([c.status, c.log, c.asked, server.doc?.rev]).toEqual(['newer', [], [], 1]);
});
test('別の利用者がログインしたら、前の人の記録を混ぜない', async () => {
  const [a] = await pair();
  const other = new Server();
  a.open();
  a.use();
  await a.sync.begin('v', other.remote(a));
  expect([a.log, a.text, other.doc, JSON.parse(a.store.get(SYNC_KEY)!).uid]).toEqual([['消えた'], null, null, 'v']);
});
test('歴史の食い違いを見分ける', () => {
  expect(sameHistory(game(1, 10), game(1, 7000))).toBe(true);
  expect(sameHistory(game(1, 7000), game(1, 7300))).toBe(true);
  expect(sameHistory(game(1), game(2))).toBe(false);
  const s = unpack(game(1, 7000));
  s.world.cats.pop();
  expect(sameHistory(pack(s), game(1, 7000))).toBe(false);
});
