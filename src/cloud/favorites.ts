import { changed, clear, everything, FAVORITES_KEY, format, merge, parse, replace } from '../storage/favorites';
import { CloudError, type Remote, type Trouble } from './remote';

export const FAVORITES_SYNC_KEY = `${FAVORITES_KEY}-sync`;
/** 開いたとき、画面に戻ったとき、変えたとき、一覧を見るときのほかに、確かめる間隔 */
export const CHECK_MS = 300_000;

/** だれのお気に入りか。clean は、最後にクラウドと合わせたときの中身 */
interface Meta { uid: string; clean: string }

/**
 * お気に入りを favorites/{uid} の 1 文書と合わせる。
 * どちらかを選ぶのではなく、いつも両方を 1 匹ずつ合わせるので、尋ねることはない。
 */
export class FavoriteSync {
  trouble: Trouble | null = null;
  private uid: string | null = null;
  private remote: Remote | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private checkedAt = 0;
  private get meta(): Meta | null { try { return JSON.parse(localStorage.getItem(FAVORITES_SYNC_KEY) ?? 'null'); } catch { return null; } }

  constructor(private now: () => number = Date.now) {}
  /** クラウドと合わせたことがあり、まだ送れていない変更がある */
  get pending(): boolean { const m = this.meta; return m !== null && m.clean !== format(everything()); }

  begin(uid: string, remote: Remote): Promise<void> {
    if (this.uid === uid) return Promise.resolve();
    const m = this.meta;
    if (m && m.uid !== uid) this.wipe(); // 前の利用者のものを混ぜない
    this.uid = uid;
    this.remote = remote;
    return this.go();
  }
  stop(): void { this.uid = null; this.trouble = null; }
  /** ログアウトする。一度もクラウドと合わせていなければ、この端末にしかないので消さない */
  forget(): void { this.stop(); if (this.meta) this.wipe(); }
  private wipe(): void {
    try { localStorage.removeItem(FAVORITES_SYNC_KEY); } catch { /* 保存していない */ }
    clear();
  }
  tick(): void { if (this.now() - this.checkedAt >= CHECK_MS) void this.go(); }

  go(): Promise<void> {
    if (!this.uid) return Promise.resolve();
    this.again = true;
    return this.running ??= this.loop();
  }
  private async loop(): Promise<void> {
    await null; // running に入ってから始める
    while (this.again && this.uid) {
      this.again = false;
      this.checkedAt = this.now();
      const uid = this.uid;
      const before = this.trouble;
      try { await this.pass(uid); if (this.uid === uid) this.trouble = null; } catch (e) {
        if (!(e instanceof CloudError)) console.error(e);
        if (this.uid === uid) this.trouble = e instanceof CloudError ? e.kind : 'denied';
      }
      if (this.trouble !== before) changed(); // 開いている一覧の知らせも書き直す
    }
    this.running = null;
  }
  private async pass(uid: string): Promise<void> {
    let refused: string | null | undefined;
    for (let i = 0; i < 6; i++) {
      const { doc } = await this.remote!.read(uid, true);
      if (this.uid !== uid) return;
      const token = doc?.token ?? null;
      if (token === refused) throw new CloudError('denied'); // 先を越されたのではなく、断られている
      const theirs = doc?.data ? parse(doc.data) : [];
      if (!theirs) throw new CloudError('newer');
      const mine = everything();
      const both = merge(mine, theirs);
      const text = format(both);
      if (text !== format(mine)) replace(both);
      if (text !== format(theirs)) {
        try { await this.remote!.write(uid, { rev: (doc?.rev ?? 0) + 1, op: crypto.randomUUID(), data: text }, token, false); } catch (e) {
          if (!(e instanceof CloudError) || e.kind !== 'changed') throw e;
          refused = token;
          continue;
        }
        if (this.uid !== uid) return;
      }
      try { localStorage.setItem(FAVORITES_SYNC_KEY, JSON.stringify({ uid, clean: text })); } catch { /* 保存できない環境では、開くたびに合わせる */ }
      return;
    }
    throw new CloudError('offline'); // ほかの端末と競り合い続けている。次の機会に送る
  }
}
