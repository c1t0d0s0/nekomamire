import { L, many } from '../i18n';
import type { Account } from '../cloud/firebase';
import { config } from '../cloud/config';
import { FavoriteSync } from '../cloud/favorites';
import { Sync, SYNC_KEY, type Choice, type Status } from '../cloud/sync';
import { dateText, speedText } from '../sim/clock';
import { SAVE_KEY, stored, unpack } from '../storage/save';
import { button, h, openDialog } from './dom';
import { download, fileName } from './play';

const TEXT: Record<Status, string> = {
  'signed-out': '', expired: L('ログインが切れています。この端末での保存は続けています。', 'You have been signed out. Your cats are still saved on this device.'),
  checking: L('記録を確かめています', 'Checking your cats'), synced: L('保存済みです。ほかの端末でも続きを見られます。', 'Saved. You can pick up where you left off on your other devices.'),
  offline: L('つながっていません。この端末での保存は続け、つながったら送ります。', "You're offline. Your cats are saved on this device and will sync when you reconnect."),
  denied: L('クラウドに保存できません。この端末での保存は続けています。', "Can't save to the cloud. Your cats are still saved on this device."),
  big: L('猫が増え、クラウドに保存できる大きさを超えました。この端末での保存は続けています。', 'You have more cats than the cloud can store. They are still saved on this device.'),
  newer: L('クラウドの記録を読めません。ページを再読み込みすると直ることがあります。', "Can't read your cloud save. Reloading the page may help."),
};

export interface Cloud {
  /** ログインの状態とボタン。状態が変わると、中身も変わる */
  panel(): Node;
  operated(reset?: boolean): void;
  leave(): void;
  halt(): void;
  shared(): boolean;
  warning(): string;
  /** お気に入りが変わった、または一覧を見る。クラウドと合わせる */
  favorites(): void;
  /** お気に入りについて知らせることがあれば、その文 */
  favoritesNote(): string;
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

  let user: string | null = null;
  const liked = new FavoriteSync();
  const sync = new Sync(null, {
    current: stored, adopt: o.adopt, choose, discard,
    signOut: () => { void account?.signOut(); },
    unsent: () => liked.pending,
    onStatus: () => {
      refresh();
      // どの記録を使うかが決まり、ログインをやめないとわかってから、お気に入りを合わせる
      if (user && account && sync.signedIn && sync.known) void liked.begin(user, account.favorites);
    },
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
      if (!uid) { user = null; liked.stop(); sync.expire(); }
      else if (document.hidden) waiting = uid; // 裏のタブは、表に出るまで手を出さない
      else begin(uid);
    });
    return account;
  }).catch((e) => { loading = undefined; throw e; }));
  function begin(uid: string): void {
    if (!sync.signedIn) o.resume();
    if (user !== uid) liked.stop();
    user = uid;
    void sync.begin(uid, account!.remote);
  }

  async function signIn(): Promise<void> {
    busy = true;
    problem = '';
    refresh();
    try { await (await load()).signIn(); } catch (e) {
      problem = e instanceof TypeError ? L('つながりませんでした。通信を確かめて、もう一度押してください。', "Couldn't connect. Check your connection and try again.") : (e as Error).message;
    }
    busy = false;
    refresh();
  }
  async function signOut(): Promise<void> {
    busy = true;
    refresh();
    await Promise.all([sync.pending && sync.go({}), liked.pending && liked.go()]);
    busy = false;
    refresh();
    const leave = () => {
      // クラウドとまだ一度も合わせていなければ、記録はこの端末にしかないので消さない
      const synced = sync.known;
      user = null;
      liked.forget();
      sync.forget();
      void account?.signOut();
      if (synced) o.clear();
    };
    if (!sync.pending && !liked.pending) { leave(); return; }
    openDialog(L('送れていない変更があります', 'Some changes are not synced yet'), (close) => [h('p', {}, L('ログアウトすると、この端末の記録とお気に入りは消えます。まだクラウドに送れていない変更は戻せません。', "Signing out removes your cats and favorites from this device. Changes that haven't reached the cloud will be lost.")),
      h('div', { className: 'group' }, Object.assign(button(L('やめる', 'Cancel'), close), { autofocus: true }), button(L('書き出す', 'Export'), () => save(stored())), button(L('ログアウトする', 'Sign out'), () => { close(); leave(); }, 'danger'))]);
  }
  const save = (text: string | null) => { if (text) download(fileName(), text); };

  function describe(text: string | null): string {
    if (text === null) return L('「最初からやり直す」を押したので、猫はいません。', 'No cats, because “Start over” was pressed.');
    const { world, clock } = unpack(text);
    const pace = clock.paused ? L('止まっています', 'Paused') : speedText(clock.speed);
    return L(`${world.cats.length}匹、${dateText(world.day)}目。${pace}。`, `${many(world.cats.length, 'cat')}, ${dateText(world.day)} in. ${pace}.`);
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
      h('div', { className: 'group' }, button(L(`${title}を残す`, `Keep ${title.toLowerCase()}`), pick, 'primary'), ...(text ? [button(L('書き出す', 'Export'), () => save(text))] : [])));
    return ask<Choice | null>(L('どちらの猫たちを残しますか?', 'Which cats do you want to keep?'), (done) => [
      h('p', {}, `${first ? L('この端末とクラウドに、別の猫たちの記録があります。', 'This device and the cloud have different cats. ') : L('つながっていない間に、ほかの端末でも操作されていました。', 'Another device made changes while this one was offline. ')}${L('選ばなかったほうは消えるので、残したいときは先に書き出してください。', "The ones you don't choose will be removed, so export them first if you want to keep them.")}`),
      h('div', { className: 'sides' }, side(L('この端末', 'This device'), mine, () => done('mine')), side(L('クラウド', 'Cloud'), theirs, () => done('theirs'))),
      ...(first ? [button(L('ログインをやめる', 'Cancel sign-in'), () => done(null), 'quiet')] : []),
    ]);
  }
  function discard(): Promise<boolean> { return ask<boolean>(L('前のアカウントの変更が残っています', 'Changes from another account remain'), (done) => [
    h('p', {}, L('この端末には、別のアカウントでまだ送れていない変更があります。続けると、この端末の記録とお気に入りは消えます。', "This device has changes from another account that haven't synced. If you continue, the cats and favorites on this device will be removed.")),
    h('div', { className: 'group' }, button(L('ログインをやめる', 'Cancel sign-in'), () => done(false)), button(L('書き出す', 'Export'), () => save(stored())), button(L('消して続ける', 'Remove and continue'), () => done(true), 'danger')),
  ]); }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden || halted) return;
    if (waiting) { const uid = waiting; waiting = null; begin(uid); } else { void sync.go({}); void liked.go(); }
  });
  addEventListener('online', () => { if (!halted) { void sync.go({}); void liked.go(); } });
  setInterval(() => {
    if (document.hidden || halted) return;
    sync.tick();
    liked.tick();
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
      e.setAttribute('aria-label', L('アカウント', 'Account'));
      const state = h('p', {});
      state.setAttribute('role', 'status');
      const actions = h('div', { className: 'group' });
      let shown = '';
      const draw = () => {
        const sign = sync.signedIn ? 'out' : sync.known && sync.status !== 'expired' ? '' : 'in';
        state.textContent = problem || (sync.signedIn && sync.pending && sync.status === 'synced' ? L('送信中です', 'Syncing') : TEXT[sync.status])
          || L('ログインすると、ほかの端末でも同じ猫たちを見られます。', 'Sign in to see the same cats on your other devices.');
        if (`${sign}${busy}` === shown) return;
        shown = `${sign}${busy}`;
        const b = sign === 'in' ? button(L('Googleでログイン', 'Sign in with Google'), () => void signIn()) : sign === 'out' ? button(L('ログアウト', 'Sign out'), () => void signOut()) : null;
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
    halt() { halted = true; liked.stop(); sync.halt(); },
    shared: () => sync.known,
    favorites: () => { if (!halted) void liked.go(); },
    favoritesNote: () => (!liked.trouble ? '' : liked.trouble === 'offline'
      ? L('つながっていません。お気に入りはこの端末に保存し、つながったら送ります。', "You're offline. Your favorites are saved on this device and will sync when you reconnect.")
      : L('お気に入りをクラウドに保存できません。この端末には保存しています。', "Can't save your favorites to the cloud. They are saved on this device.")),
    warning: () => (['expired', 'denied', 'big', 'newer'].includes(sync.status) ? TEXT[sync.status] : ''),
  };
  return cloud;
}
