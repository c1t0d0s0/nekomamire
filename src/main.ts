import './style.css';
import { h, button, openDialog } from './ui/dom';
import { Clock, speedAt } from './sim/clock';
import { createWorld } from './sim/world';
import { erase, stored, store, unpack, type Session } from './storage/save';
import { download, fileName, mountPlay } from './ui/play';
import { mountSetup } from './ui/setup';

const app = document.querySelector<HTMLElement>('#app')!;

function setup(problem?: Node): void {
  mountSetup(app, {
    problem, onImport,
    onStart: (cats) => {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      // はじめは 1 年 = 10 分ほど。すぐに変化が見え、あとから自由に変えられる
      play({ world: createWorld(cats.map((c) => c.genotype), seed, cats.map((c) => c.seed)), rooms: [], clock: new Clock(speedAt(0.765), false, Date.now()), finished: false });
    },
  });
}
let stop = () => {};
function play(s: Session): void {
  stop = mountPlay(app, s, { onImport, onReset: () => { erase(); setup(); } });
}
async function onImport(file: File): Promise<void> {
  try {
    const s = unpack(await file.text());
    s.clock.at = Date.now(); // 書き出してから今までの時間は進めない
    stop(); // 今の続きが、読み込んだ記録に上書き保存されないようにする
    store(s);
    play(s);
  } catch (e) {
    openDialog('読み込めませんでした', () => [h('p', {}, `${e instanceof SyntaxError ? '保存データが壊れています' : (e as Error).message}。今の猫たちはそのままです。`)]);
  }
}

if (new URLSearchParams(location.search).has('debug')) {
  const { mountDebug } = await import('./debug/debug');
  mountDebug(app);
} else {
  const text = stored();
  let session: Session | undefined;
  let problem: Node | undefined;
  if (text) {
    try { session = unpack(text); } catch {
      problem = h('div', { className: 'banner' }, '前回の続きを読み込めませんでした。新しくはじめると、前回の記録は上書きされます。', button('前回の記録を書き出す', () => download(fileName(), text)));
    }
  }
  if (session) play(session); else setup(problem);
}
