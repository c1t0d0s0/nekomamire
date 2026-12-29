import { L } from './i18n';
import './style.css';
import { sameHistory } from './cloud/sync';
import { h, button, openDialog } from './ui/dom';
import { Clock } from './sim/clock';
import { createWorld } from './sim/world';
import { erase, stored, store, unpack, type Session } from './storage/save';
import { startCloud, type Cloud } from './ui/account';
import { download, fileName, mountPlay, type Play, type PlayOptions } from './ui/play';
import { mountSetup } from './ui/setup';

const app = document.querySelector<HTMLElement>('#app')!;
let cloud: Cloud | undefined;
/** 遊んでいる間だけある。最初の画面では undefined */
let view: Play | undefined;
let viewedAt = 0;

/** 前の記録を見せているダイアログを閉じる */
const closeDialogs = () => { for (const d of document.querySelectorAll('dialog')) d.close(); };

function setup(problem?: Node): void {
  view?.stop();
  closeDialogs();
  view = undefined;
  mountSetup(app, {
    problem, onImport, account: cloud?.panel(), favorites: cloud,
    onStart: (cats, speed) => {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      play({ world: createWorld(cats.map((c) => c.genotype), seed, cats.map((c) => c.seed), cats), rooms: [], clock: new Clock(speed, false, Date.now()), finished: false });
      cloud?.operated();
    },
  });
}
function play(s: Session, more: Partial<PlayOptions> = {}): void {
  view?.stop(); // 今の続きが、新しい記録に上書き保存されないようにする
  store(s);
  viewedAt = performance.now();
  view = mountPlay(app, s, {
    onImport,
    onReset: () => { erase(); setup(); cloud?.operated(true); },
    onOperate: () => cloud?.operated(),
    onLeave: () => cloud?.leave(),
    onSleep: () => cloud?.halt(),
    account: cloud && (() => cloud!.panel()),
    favorites: cloud,
    shared: () => cloud?.shared() ?? false,
    warning: () => cloud?.warning() ?? '',
    ...more,
  });
}
const banner = (...kids: (Node | string)[]) => h('div', { className: 'banner' }, ...kids);
async function onImport(file: File): Promise<void> {
  try {
    const s = unpack(await file.text());
    s.clock.at = Date.now(); // 書き出してから今までの時間は進めない
    play(s);
    cloud?.operated();
  } catch (e) {
    openDialog(L('読み込めませんでした', "Couldn't open the file"), () => [h('p', {}, `${e instanceof SyntaxError ? L('保存データが壊れています', 'The save data is damaged') : (e as Error).message}${L('。今の猫たちはそのままです。', '. Your current cats are unchanged.')}`)]);
  }
}

/** クラウドの記録に差し替える。同じ猫たちなら、見ている部屋や猫はそのままにする */
function adopt(text: string | null, lost: boolean): void {
  const before = view;
  closeDialogs();
  if (text === null) {
    erase();
    if (before) setup(banner(L('ほかの端末で「最初からやり直す」が押されたため、最初の画面に戻りました。', '“Start over” was pressed on another device, so you are back at the start.')));
    return;
  }
  const s = unpack(text);
  const more: Partial<PlayOptions> = {};
  if (before) {
    more.news = lost ? L('ほかの端末で先に操作されたため、そちらに合わせました', 'Another device made a change first, so this one now matches it') : L('ほかの端末の操作に合わせました', 'Updated to match your other device');
    more.quiet = performance.now() - viewedAt > 15_000;
    const mine = stored();
    if (mine && sameHistory(mine, text)) {
      const rooms = before.rooms();
      s.rooms = s.world.cats.map((c) => rooms[c.id] ?? rooms[c.mother] ?? 0);
      Object.assign(more, { place: before.place, selected: before.selected });
    }
  }
  play(s, more);
}

if (new URLSearchParams(location.search).has('debug')) {
  const { mountDebug } = await import('./debug/debug');
  mountDebug(app);
} else {
  cloud = startCloud({
    adopt,
    clear: () => { erase(); setup(); },
    resume: () => { if (!view) try { play(unpack(stored()!)); } catch { /* 続きがない */ } },
    sleep: () => {
      if (view) view.sleep();
      else setup(banner(L('別のタブで続きが開かれています。', 'Your cats are open in another tab.'), button(L('こちらで続ける', 'Continue here'), () => location.reload())));
    },
  });
  const text = stored();
  let session: Session | undefined;
  let problem: Node | undefined;
  if (text) {
    try { session = unpack(text); } catch {
      problem = banner(L('前回の続きを読み込めませんでした。新しくはじめると、前回の記録は上書きされます。', "Couldn't load your last game. Starting a new one will overwrite it."), button(L('前回の記録を書き出す', 'Export the last game'), () => download(fileName(), text)));
    }
  }
  if (session) play(session); else setup(problem);
}
