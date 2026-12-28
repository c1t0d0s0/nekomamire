import type { Account } from '../cloud/firebase';
import { config } from '../cloud/config';
import { Sync, SYNC_KEY, type Choice, type Status } from '../cloud/sync';
import { dateText, speedText } from '../sim/clock';
import { SAVE_KEY, stored, unpack } from '../storage/save';
import { button, h, openDialog } from './dom';
import { download, fileName } from './play';

const TEXT: Record<Status, string> = {
  'signed-out': '', expired: 'ログインが切れています。この端末での保存は続けています。',
  checking: '記録を確かめています', synced: '保存済みです。ほかの端末でも続きを見られます。',
  offline: 'つながっていません。この端末での保存は続け、つながったら送ります。',
  denied: 'クラウドに保存できません。この端末での保存は続けています。',
  big: '猫が増え、クラウドに保存できる大きさを超えました。この端末での保存は続けています。',
  newer: 'クラウドの記録を読めません。ページを再読み込みすると直ることがあります。',
};

export interface Cloud {
  /** ログインの状態とボタン。状態が変わると、中身も変わる */
  panel(): Node;
  operated(reset?: boolean): void;
  leave(): void;
  halt(): void;
  shared(): boolean;
  warning(): string;
}

/** Firebase の設定がなければ undefined */
export function startCloud(o: {
  adopt(text: string | null, lost: boolean): void;
  /** ログアウトした。この端末の記録を消して、最初の画面へ */
  clear(): void;
  /** 最初の画面にいて、保存してある続きがあれば開く */
  resume(): void;
  /** 別のタブに譲る */
  sleep(): void;
}): Cloud | undefined {
  if (!config) return;
  const views = new Map<HTMLElement, () => void>();
  let halted = false;
  let busy = false;
  let problem = '';
  let account: Account | undefined;
  let loading: Promise<Account> | undefined;
  let waiting: string | null = null;

  const sync = new Sync(null, {
    current: stored, adopt: o.adopt, choose, discard,
    signOut: () => { void account?.signOut(); },
    onStatus: refresh,
  });
  function refresh(): void {
    for (const [e, draw] of views) if (e.isConnected) draw(); else views.delete(e);
  }

  /** SDK は、前にログインしていたときと、ログインのボタンが見えたときだけ読み込む */
  const load = (): Promise<Account> => (loading ??= import('../cloud/firebase').then(({ connect }) => {
    account = connect(config!);
    account.onUser((uid) => {
      waiting = null;
      if (halted) return;
      if (!uid) sync.expire();
      else if (document.hidden) waiting = uid; // 裏のタブは、表に出るまで手を出さない
      else begin(uid);
    });
    return account;
  }).catch((e) => { loading = undefined; throw e; }));
  function begin(uid: string): void {
    if (!sync.signedIn) o.resume();
    void sync.begin(uid, account!.remote);
  }

  async function signIn(): Promise<void> {
    busy = true;
    problem = '';
    refresh();
    try { await (await load()).signIn(); } catch (e) {
      problem = e instanceof TypeError ? 'つながりませんでした。通信を確かめて、もう一度押してください。' : (e as Error).message;
    }
    busy = false;
    refresh();
  }
  async function signOut(): Promise<void> {
    busy = true;
    refresh();
    if (sync.pending) await sync.go({});
    busy = false;
    refresh();
    const leave = () => {
      // クラウドとまだ一度も合わせていなければ、記録はこの端末にしかないので消さない
      const synced = sync.known;
      sync.forget();
      void account?.signOut();
      if (synced) o.clear();
    };
    if (!sync.pending) { leave(); return; }
    openDialog('送れていない変更があります', (close) => [h('p', {}, 'ログアウトすると、この端末の記録は消えます。まだクラウドに送れていない変更は戻せません。'),
      h('div', { className: 'group' }, Object.assign(button('やめる', close), { autofocus: true }), button('書き出す', () => save(stored())), button('ログアウトする', () => { close(); leave(); }, 'danger'))]);
  }
  const save = (text: string | null) => { if (text) download(fileName(), text); };

  function describe(text: string | null): string {
    if (text === null) return '「最初からやり直す」を押したので、猫はいません。';
    const { world, clock } = unpack(text);
    return `${world.cats.length}匹、${dateText(world.day)}目。${clock.paused ? '止まっています' : speedText(clock.speed)}。`;
  }
  /** 答えずに閉じられないダイアログ。戻る操作で閉じられたら、もう一度開く */
  function ask<T>(title: string, body: (done: (v: T) => void) => (Node | string)[]): Promise<T> {
    return new Promise((resolve) => {
      let answered = false;
      const open = () => {
        const d = openDialog(title, (close) => body((v) => { answered = true; close(); resolve(v); }), '', true);
        d.addEventListener('close', () => { if (!answered) open(); });
      };
      open();
    });
  }
  function choose(mine: string | null, theirs: string | null, first: boolean): Promise<Choice | null> {
    const side = (title: string, text: string | null, pick: () => void) => h('section', { className: 'side' }, h('h2', {}, title), h('p', {}, describe(text)),
      h('div', { className: 'group' }, button(`${title}を残す`, pick, 'primary'), ...(text ? [button('書き出す', () => save(text))] : [])));
    return ask<Choice | null>('どちらの猫たちを残しますか?', (done) => [
      h('p', {}, `${first ? 'この端末とクラウドに、別の猫たちの記録があります。' : 'つながっていない間に、ほかの端末でも操作されていました。'}選ばなかったほうは消えるので、残したいときは先に書き出してください。`),
      h('div', { className: 'sides' }, side('この端末', mine, () => done('mine')), side('クラウド', theirs, () => done('theirs'))),
      ...(first ? [button('ログインをやめる', () => done(null), 'quiet')] : []),
    ]);
  }
  function discard(): Promise<boolean> { return ask<boolean>('前のアカウントの変更が残っています', (done) => [
    h('p', {}, 'この端末には、別のアカウントでまだ送れていない変更があります。続けると、この端末の記録は消えます。'),
    h('div', { className: 'group' }, button('ログインをやめる', () => done(false)), button('書き出す', () => save(stored())), button('消して続ける', () => done(true), 'danger')),
  ]); }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden || halted) return;
    if (waiting) { const uid = waiting; waiting = null; begin(uid); } else void sync.go({});
  });
  addEventListener('online', () => { if (!halted) void sync.go({}); });
  setInterval(() => {
    if (document.hidden || halted) return;
    sync.tick();
    if (sync.known && !loading) reconnect();
  }, 5000);
  addEventListener('storage', (e) => {
    if (!halted && (e.key === SYNC_KEY || (e.key === SAVE_KEY && sync.known))) { cloud.halt(); o.sleep(); }
  });
  const reconnect = () => { load().catch(() => sync.unreachable()); };
  if (sync.known) setTimeout(reconnect);

  const cloud: Cloud = {
    panel() {
      const e = h('section', { className: 'account' });
      e.setAttribute('aria-label', 'アカウント');
      const state = h('p', {});
      state.setAttribute('role', 'status');
      const actions = h('div', { className: 'group' });
      let shown = '';
      const draw = () => {
        const sign = sync.signedIn ? 'out' : sync.known && sync.status !== 'expired' ? '' : 'in';
        state.textContent = problem || (sync.signedIn && sync.pending && sync.status === 'synced' ? '送信中です' : TEXT[sync.status])
          || 'ログインすると、ほかの端末でも同じ猫たちを見られます。';
        if (`${sign}${busy}` === shown) return;
        shown = `${sign}${busy}`;
        const b = sign === 'in' ? button('Googleでログイン', () => void signIn()) : sign === 'out' ? button('ログアウト', () => void signOut()) : null;
        if (b) b.disabled = busy;
        actions.replaceChildren(...(b ? [b] : []));
      };
      e.append(state, actions);
      views.set(e, draw);
      draw();
      // 押してから読み込むと、待つ間にログインの窓を止めるブラウザがあるので、先に読んでおく
      if (!sync.known) setTimeout(() => { load().catch(() => {}); }, 300);
      return e;
    },
    operated: (reset) => sync.operated(reset),
    leave: () => sync.leave(),
    halt() { halted = true; sync.halt(); },
    shared: () => sync.known,
    warning: () => (['expired', 'denied', 'big', 'newer'].includes(sync.status) ? TEXT[sync.status] : ''),
  };
  return cloud;
}
