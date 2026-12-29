import { deserialize } from '../storage/codec';
import { SAVE_KEY, shift, unpack } from '../storage/save';
import type { World } from '../sim/world';
import { CloudError, type Doc, type Remote, type Trouble } from './remote';

export const SYNC_KEY = `${SAVE_KEY}-sync`;
/** ほかの端末の操作を確かめる間隔と、時間が進んだだけのときに保存する間隔 */
export const PULL_MS = 30_000;
export const BEAT_MS = 300_000;
/** 1 文書の上限 1MiB から、ほかの項目のぶんを引いた長さ。firestore.rules と合わせる */
export const LIMIT = 1_000_000;

/** この端末の記録が、クラウドのどの時点の続きなのか */
interface Meta {
  uid: string; rev: number; op: string; token: string | null;
  /** まだ送れていない操作の印 */
  next: string | null;
  /** その操作は「最初からやり直す」。記録が見つからないだけのときに、クラウドの猫を消さないために分ける */
  reset: boolean;
  /** つながらない間の操作。ほかの端末の操作とぶつかったら、どちらを残すか尋ねる */
  late: boolean;
  /** 送ってみた操作の印。書き込めたのに返事が届かなかったとき、自分の操作だとわかるようにする */
  sent: string[];
}
export type Status = 'signed-out' | 'expired' | 'checking' | 'synced' | Exclude<Trouble, 'changed'>;
export type Choice = 'mine' | 'theirs';

export interface Hooks {
  /** この端末の最新の記録。なければ null */
  current(): string | null;
  /** 画面と、この端末の記録を差し替える。null なら最初の画面へ。lost は、この端末の操作が取り消されたとき */
  adopt(text: string | null, lost: boolean): void;
  /** どちらを残すか尋ねる。first は初めてのログイン。やめたら null */
  choose(mine: string | null, theirs: string | null, first: boolean): Promise<Choice | null>;
  /** 記録のほかに、送れていないもの(お気に入り)があるか */
  unsent?(): boolean;
  /** 前の利用者の、送れていない操作を捨ててよいか */
  discard(): Promise<boolean>;
  signOut(): void;
  onStatus(s: Status): void;
}

class Stopped extends Error {}

const worldText = (text: string | null): string => (text === null ? '' : JSON.parse(text).world);
const readable = (text: string | null): text is string => { try { return text !== null && Boolean(unpack(text)); } catch { return false; } };

/** 同じ猫たちの、同じ歴史か。日付だけが違うときは true(短いほうの続きが長いほうになる) */
export function sameHistory(a: string, b: string): boolean {
  const [x, y]: World[] = [a, b].map((t) => deserialize(worldText(t)));
  const n = Math.min(x.cats.length, y.cats.length);
  for (let i = 0; i < n; i++) {
    const [c, d] = [x.cats[i], y.cats[i]];
    if (c.genotype !== d.genotype || c.seed !== d.seed || c.birth !== d.birth || c.mother !== d.mother || c.father !== d.father) return false;
  }
  // 片方にしかいない猫は、もう片方の日付よりあとに生まれているはず
  const [rest, day] = x.cats.length > n ? [x, y.day] : [y, x.day];
  return n > 0 && (rest.cats[n]?.birth ?? Infinity) > day;
}

/**
 * ログイン中の記録をクラウドと合わせる。
 *
 * 猫の歴史は記録から決まるので、時間が進んだだけなら端末どうしは食い違わない。
 * 食い違うのは操作したときだけなので、操作ごとに印(op)を付け、印が変わったときだけ記録を取り替える。
 */
export class Sync {
  status: Status;
  private uid: string | null = null;
  private meta: Meta | null = null;
  /** ログインし直すたびに変わる。待っている間に変わったら、その処理は続けない */
  private epoch = 0;
  private want: { open?: boolean; beat?: boolean; leaving?: boolean } | null = null;
  private running: Promise<void> | null = null;
  /** サーバーの時刻 − 端末の時刻 */
  private offset = 0;
  private sentWorld = '';
  private pulledAt = 0;
  private beatAt = 0;

  constructor(private remote: Remote | null, private hooks: Hooks, private now: () => number = Date.now) {
    try { this.meta = JSON.parse(localStorage.getItem(SYNC_KEY) ?? 'null'); } catch { /* 読めなければ、初めてのログインとして扱う */ }
    if (this.meta?.next) this.meta.late = true;
    this.status = this.meta ? 'checking' : 'signed-out';
  }
  get signedIn(): boolean { return this.uid !== null; }
  /** 前にログインしていて、ログアウトしていない */
  get known(): boolean { return this.meta !== null; }
  get pending(): boolean { return Boolean(this.meta?.next); }

  async begin(uid: string, remote: Remote): Promise<void> {
    if (this.uid === uid) return;
    const epoch = ++this.epoch;
    this.remote = remote;
    if (this.meta && this.meta.uid !== uid) {
      if ((this.meta.next || this.hooks.unsent?.()) && !(await this.hooks.discard())) { this.hooks.signOut(); return; }
      if (this.epoch !== epoch) return;
      this.hooks.adopt(null, false);
      this.setMeta(null);
    }
    this.uid = uid;
    this.set('checking');
    await this.go({ open: true });
  }
  /** ログインが切れた。この端末の記録は残し、次のログインで続きから合わせる */
  expire(): void {
    this.epoch++;
    this.uid = null;
    this.set(this.meta ? 'expired' : 'signed-out');
  }
  /** Firebase を読み込めなかった */
  unreachable(): void { if (this.meta && !this.uid) this.set('offline'); }
  /** ログアウトする。記録を消すのは呼び出し側 */
  forget(): void { this.setMeta(null); this.expire(); }
  /** ほかのタブに譲る。保存してある状態には触らない */
  halt(): void { this.epoch++; this.uid = null; this.meta = null; }

  /** 利用者が操作し、この端末への保存が済んだあとに呼ぶ */
  operated(reset = false): void {
    if (!this.meta) return;
    this.setMeta({ ...this.meta, next: crypto.randomUUID(), reset, late: this.meta.late || !this.uid });
    this.hooks.onStatus(this.status);
    void this.go({});
  }
  /** 表示している間、数秒ごとに呼ぶ */
  tick(): void {
    const beat = this.now() - this.beatAt >= BEAT_MS;
    if (!beat && this.now() - this.pulledAt < PULL_MS) return;
    // 失敗しても、次の間隔までは送り直さない
    this.pulledAt = this.now();
    if (beat) this.beatAt = this.now();
    void this.go({ beat });
  }
  leave(): void { if (this.meta) void this.go({ leaving: true }); }

  go(o: { open?: boolean; beat?: boolean; leaving?: boolean }): Promise<void> {
    if (!this.uid) return Promise.resolve();
    this.want = { open: this.want?.open || o.open, beat: this.want?.beat || o.beat, leaving: o.leaving };
    return this.running ??= this.loop();
  }
  private async loop(): Promise<void> {
    await null; // running に入ってから始める
    while (this.want && this.uid) {
      const o = this.want;
      this.want = null;
      const epoch = this.epoch;
      try {
        this.set(await this.pass(o));
      } catch (e) {
        if (e instanceof Stopped || epoch !== this.epoch) continue;
        if (!(e instanceof CloudError)) console.error(e);
        if (this.meta?.next && !this.meta.late) this.setMeta({ ...this.meta, late: true });
        this.set(e instanceof CloudError && e.kind !== 'changed' ? e.kind : 'denied');
        this.reopen ||= Boolean(o.open);
      }
    }
    this.running = null;
  }
  /** 開いたときの確認が済んでいない */
  private reopen = false;

  private async pass(o: { open?: boolean; beat?: boolean; leaving?: boolean }): Promise<Status> {
    const uid = this.uid!;
    const open = o.open || this.reopen;
    const due = () => Boolean(this.meta?.next) || (Boolean(o.beat || o.leaving) && this.changed());
    // 続きだとわかっているので、読まずに書いてみる。先を越されていれば読むところからやり直す
    let refused: string | null | undefined;
    if (this.meta && !open && due() && !this.tooBig()) {
      refused = this.meta.token;
      if (await this.push(uid, o.leaving)) return 'synced';
    } else if (o.leaving) return this.status;

    for (let i = 0; i < 6; i++) {
      const doc = await this.read(uid, open || !this.meta);
      if (refused !== undefined && (doc?.token ?? null) === refused) throw new CloudError('denied'); // 先を越されたのではなく、断られている
      await this.settle(uid, doc, open);
      this.reopen = false;
      this.pulledAt = this.now();
      if (!due()) return 'synced';
      if (this.tooBig()) throw new CloudError('big');
      refused = this.meta!.token;
      if (await this.push(uid, false)) return 'synced';
    }
    throw new CloudError('offline'); // ほかの端末と競り合い続けている。次の機会に送る
  }

  /** 読んだ文書と、この端末の記録の関係を決める */
  private async settle(uid: string, doc: Doc | null, open: boolean): Promise<void> {
    const m = this.meta;
    if (!m) { await this.first(uid, doc); return; }
    if (!doc) {
      // 文書ごと消されていた。この端末の記録から作り直す
      this.setMeta({ ...m, rev: 0, op: '', token: null, next: m.next ?? crypto.randomUUID() });
      return;
    }
    const own = doc.op === m.next || m.sent.includes(doc.op);
    if (doc.op === m.op || own) {
      this.setMeta({ ...m, rev: doc.rev, token: doc.token, op: doc.op, ...(doc.op === m.next ? { next: null, late: false, reset: false } : {}) });
      // 版の違うアプリで進めた歴史は食い違うことがあるので、開いたときに一度そろえる
      if (open && !this.meta!.next && !this.agrees(doc)) this.adopt(uid, doc, false);
      return;
    }
    if (doc.data === undefined) {
      const full = await this.read(uid, true);
      if (this.meta) await this.settle(uid, full, open);
      return;
    }
    if (!this.meta!.next) { this.adopt(uid, doc, false); return; }
    if (this.meta!.late) {
      const theirs = this.theirs(doc);
      if (await this.wait(this.hooks.choose(this.hooks.current(), theirs, false)) !== 'theirs') {
        this.setMeta({ ...this.meta!, rev: doc.rev, op: doc.op, token: doc.token });
        return;
      }
      this.adopt(uid, doc, false);
    } else this.adopt(uid, doc, true);
  }
  /** この端末で初めてログインしたとき */
  private async first(uid: string, doc: Doc | null): Promise<void> {
    const text = this.hooks.current();
    const mine = readable(text) ? text : null;
    const keep = () => this.setMeta({
      uid, rev: doc?.rev ?? 0, op: doc?.op ?? '', token: doc?.token ?? null, next: this.hooks.current() === null ? null : crypto.randomUUID(), reset: false, late: false, sent: [],
    });
    const theirs = doc && this.theirs(doc);
    if (!doc || theirs === null) { if (mine || !doc) keep(); else this.adopt(uid, doc, false); return; }
    if (!mine) { this.adopt(uid, doc, false); return; }
    if (sameHistory(mine, theirs)) {
      if (unpack(theirs).world.day >= unpack(mine).world.day) this.adopt(uid, doc, false); else keep();
      return;
    }
    const choice = await this.wait(this.hooks.choose(mine, theirs, true));
    if (choice === 'mine') keep();
    else if (choice === 'theirs') this.adopt(uid, doc, false);
    else { this.forget(); this.hooks.signOut(); throw new Stopped(); }
  }
  /** 文書の記録を、この端末の時刻に直したもの。猫がいなければ null */
  private theirs(doc: Doc): string | null {
    if (!doc.data) return null;
    if (!readable(doc.data)) throw new CloudError('newer');
    return shift(doc.data, -this.offset);
  }
  private agrees(doc: Doc): boolean {
    const [mine, theirs] = [this.hooks.current(), this.theirs(doc)];
    if (mine === null || theirs === null) return mine === theirs;
    return readable(mine) && sameHistory(mine, theirs);
  }
  private adopt(uid: string, doc: Doc, lost: boolean): void {
    const text = this.theirs(doc);
    // 記録を先に差し替える。途中で閉じても、次に開いたときにもう一度そろえられる
    this.hooks.adopt(text, lost);
    this.sentWorld = worldText(text);
    this.beatAt = this.now();
    this.setMeta({ uid, rev: doc.rev, op: doc.op, token: doc.token, next: null, reset: false, late: false, sent: [] });
  }

  private changed(): boolean {
    const text = this.hooks.current();
    return readable(text) && worldText(text) !== this.sentWorld;
  }
  private tooBig(): boolean {
    const text = this.hooks.current() ?? '';
    // 付けた名前の日本語は 1 文字 3 バイトになるので、大きいときはバイト数で数える
    return text.length * 3 > LIMIT - 100 && new TextEncoder().encode(text).length > LIMIT - 100;
  }

  /** 書き込めて、送るものが残っていなければ true。先を越されていたら false */
  private async push(uid: string, leaving = false): Promise<boolean> {
    const m = this.meta!;
    const text = this.hooks.current();
    if (text === null && !m.reset) { this.setMeta({ ...m, next: null }); return true; }
    if (text !== null && !readable(text)) throw new CloudError('newer');
    if (m.next) this.setMeta({ ...m, sent: [...m.sent, m.next].slice(-20) });
    const op = m.next ?? m.op;
    const from = this.now();
    try {
      const r = await this.wait(this.remote!.write(uid, { rev: m.rev + 1, op, data: text === null ? '' : shift(text, this.offset) }, m.token, leaving));
      this.measure(r.time, from);
      const done = this.meta!.next === m.next;
      this.sentWorld = worldText(text);
      this.beatAt = this.now();
      this.setMeta({ ...this.meta!, rev: m.rev + 1, op, token: r.token, ...(done ? { next: null, reset: false, late: false, sent: [] } : {}) });
      if (!done) this.want ??= {}; // 送っている間の新しい操作
      return true;
    } catch (e) {
      if (e instanceof CloudError && e.kind === 'changed') return false;
      throw e;
    }
  }
  private async read(uid: string, full: boolean): Promise<Doc | null> {
    const from = this.now();
    const r = await this.wait(this.remote!.read(uid, full));
    this.measure(r.time, from);
    return r.doc;
  }
  /** サーバーの時刻は、送ってから返るまでの間のどこか。その範囲から外れているときだけ、ずれを直す */
  private measure(time: number, from: number): void {
    this.offset = Math.min(time - from, Math.max(time - this.now(), this.offset));
  }
  private async wait<T>(p: Promise<T>): Promise<T> {
    const epoch = this.epoch;
    try { return await p; } finally { if (epoch !== this.epoch) throw new Stopped(); }
  }
  private setMeta(m: Meta | null): void {
    this.meta = m;
    try { if (m) localStorage.setItem(SYNC_KEY, JSON.stringify(m)); else localStorage.removeItem(SYNC_KEY); } catch { /* 保存できない環境では、開いている間だけ覚える */ }
  }
  private set(s: Status): void {
    this.status = s;
    this.hooks.onStatus(s);
  }
}
