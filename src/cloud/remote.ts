/**
 * クラウドの保存先(利用者ごとの 1 文書)とのやりとり。遊んでいる記録は saves/{uid}、お気に入りは favorites/{uid}。
 *
 * Firestore の REST API を直接使う。文書の更新時刻を条件にした書き込みで先着順を守れ、
 * 返事に入っているサーバーの時刻で端末の時計のずれを測れて、画面を閉じる間際の送信(keepalive)もできるため。
 */
export interface Doc {
  /** 書き込むたびに 1 増える */
  rev: number;
  /** 最後の操作(開始、速さの変更、停止、やり直しなど)の印。時間が進んだだけの保存では変わらない */
  op: string;
  /** 保存の形式の文字列。やり直して猫がいないときは空。読む範囲を絞ったときは undefined */
  data?: string;
  /** 文書の更新時刻。書き込みの条件に使う */
  token: string;
}
export interface Remote {
  read(uid: string, full: boolean): Promise<{ doc: Doc | null; time: number }>;
  /** token の状態から変わっていないときだけ書き込む。null は、まだ文書がないという条件 */
  write(uid: string, doc: Required<Omit<Doc, 'token'>>, token: string | null, leaving: boolean): Promise<{ token: string; time: number }>;
}
/** changed: ほかの端末が先に書いた(またはルールが拒んだ)  offline: つながらない  denied: 許可されない  big: 大きすぎる  newer: 読めない形式 */
export type Trouble = 'changed' | 'offline' | 'denied' | 'big' | 'newer';
export class CloudError extends Error {
  constructor(readonly kind: Trouble, message: string = kind) { super(message); }
}

/** keepalive で送れるのは 64KB まで */
const KEEPALIVE = 60_000;

export function firestore(collection: 'saves' | 'favorites', projectId: string, origin: string, idToken: (fresh: boolean) => Promise<string>): Remote {
  const root = `projects/${projectId}/databases/(default)/documents`;
  async function call(method: string, body: unknown, leaving = false): Promise<any> {
    const text = JSON.stringify(body);
    for (const fresh of [false, true]) {
      const token = await idToken(fresh);
      let res: Response;
      let reply: any;
      try {
        res = await fetch(`${origin}/v1/${root}:${method}`, {
          method: 'POST', body: text, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          keepalive: leaving && text.length < KEEPALIVE, signal: AbortSignal.timeout(20_000),
        });
        reply = await res.json();
      } catch { throw new CloudError('offline'); }
      if (res.ok) return reply;
      if (res.status === 401 && !fresh) continue;
      const error = (Array.isArray(reply) ? reply[0] : reply)?.error;
      const why = `${res.status} ${error?.status ?? ''}`;
      if (method === 'commit' && ['FAILED_PRECONDITION', 'ABORTED', 'ALREADY_EXISTS', 'NOT_FOUND', 'PERMISSION_DENIED'].includes(error?.status)) throw new CloudError('changed', why);
      throw new CloudError(res.status >= 500 || res.status === 429 ? 'offline' : 'denied', why);
    }
    throw new CloudError('denied', '401');
  }
  const name = (uid: string) => `${root}/${collection}/${uid}`;
  return {
    async read(uid, full) {
      const list = await call('batchGet', { documents: [name(uid)], ...(full ? {} : { mask: { fieldPaths: ['rev', 'op'] } }) });
      const r = list[0];
      const f = r.found?.fields;
      return { time: Date.parse(r.readTime), doc: f ? { rev: Number(f.rev.integerValue), op: f.op.stringValue, data: f.data?.stringValue, token: r.found.updateTime } : null };
    },
    async write(uid, d, token, leaving) {
      const r = await call('commit', { writes: [{
        update: { name: name(uid), fields: { rev: { integerValue: String(d.rev) }, op: { stringValue: d.op }, data: { stringValue: d.data } } },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        currentDocument: token === null ? { exists: false } : { updateTime: token },
      }] }, leaving);
      return { token: r.writeResults[0].updateTime ?? r.commitTime, time: Date.parse(r.commitTime) };
    },
  };
}
