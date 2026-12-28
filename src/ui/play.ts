import { categoryOf, phenotype } from '../genetics/phenotype';
import { Scene } from '../render/scene';
import { Rng } from '../rng';
import { dateText, positionOf, remainingText, speedAt, speedText } from '../sim/clock';
import { corridorOf, floorOf, Mansion, PER_FLOOR, roomName, themeOf } from '../sim/mansion';
import { advance, END_DAY, type Cat, type Listener } from '../sim/world';
import { pack, SAVE_KEY, store, type Session } from '../storage/save';
import { catButton, catDetails, catName } from './cats';
import { button, h, openDialog } from './dom';
import { openGuide } from './guide';
import { openStats } from './stats';
import { openTree } from './tree';

export function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const fileName = (): string => `nekomamire-${new Date().toLocaleDateString('sv-SE')}.json`;

export interface PlayOptions {
  onReset(): void;
  onImport(file: File): void;
  /** 利用者が速さや停止を変え、保存が済んだ */
  onOperate(): void;
  /** 画面が隠れ、保存が済んだ */
  onLeave(): void;
  /** 別のタブに譲って止まった */
  onSleep(): void;
  /** ログインの状態とボタン */
  account?(): Node;
  /** すべての端末で記録を共有しているか */
  shared(): boolean;
  /** 保存について知らせることがあれば、その文 */
  warning(): string;
  news?: string;
  place?: number;
  selected?: number;
  /** 遊んでいる途中で記録を差し替えたとき、留守の間のできごとを知らせない */
  quiet?: boolean;
}
export interface Play { stop(): void; sleep(): void; rooms(): number[]; readonly place: number; readonly selected: number }

export function mountPlay(app: HTMLElement, s: Session, o: PlayOptions): Play {
  const { world: w, clock } = s;
  const abort = new AbortController();
  const { signal } = abort;
  const mansion = new Mansion(w, new Rng(Date.now()), s.rooms);

  // ---- 画面の部品
  const canvas = h('canvas', { className: 'room', tabIndex: 0 });
  const scene = new Scene(canvas, w, mansion);
  const date = h('strong');
  const total = h('span');
  const news = h('button', { type: 'button', className: 'news' });
  const banner = h('div', { className: 'banner', hidden: true });
  banner.setAttribute('role', 'alert');
  const place = h('h1');
  const crowd = h('span');
  const [prev, next] = [button('◀', () => go(-1)), button('▶', () => go(1))];
  const panel = h('aside', { hidden: true });
  panel.setAttribute('aria-label', '選んだ猫');
  const busy = h('div', { className: 'busy', hidden: true }, h('p', {}, '留守の間のできごとを計算しています'), h('progress', { max: 1, value: 0 }));

  const play = button('', () => { settleClock(); clock.paused = !clock.paused; controls(); operate(); }, 'primary');
  const range = h('input', { type: 'range', min: '0', max: '1', step: 'any', id: 'speed' });
  const speedLabel = h('output');
  const left = h('small');
  range.oninput = () => {
    // 精算で日付が進むと、つまみは今の速度の位置に戻るので、先に読む
    const p = Number(range.value);
    settleClock();
    // 両端のすぐ近くでは、端の速度にそろえる
    clock.speed = speedAt(p < 0.01 ? 0 : p > 0.99 ? 1 : p);
    controls();
  };
  range.onchange = () => operate();
  let operated = false;
  function operate(): void {
    // 留守の分を計算している間は保存できないので、終わってから伝える
    if (running) { operated = true; return; }
    save();
    o.onOperate();
  }
  function controls(): void {
    const over = w.day >= END_DAY;
    play.textContent = over ? '20年たちました' : clock.paused ? '時間を進める' : '一時停止';
    play.disabled = range.disabled = over;
    range.value = String(positionOf(clock.speed));
    const text = speedText(clock.speed);
    range.setAttribute('aria-valuetext', text);
    speedLabel.textContent = text;
    left.textContent = clock.paused && !over ? '止まっています' : remainingText(w.day, clock.speed);
  }

  // ---- 部屋の移動
  let following = false;
  function visit(p: number): void {
    scene.show(p);
    hud();
  }
  function go(step: number): void {
    following = false;
    const p = scene.place;
    if (p >= 0) { if (p + step >= 0 && p + step < mansion.rooms) visit(p + step); } else {
      const f = floorOf(p) + step;
      if (f >= 0 && f < mansion.floors) visit(corridorOf(f));
    }
    if (scene.selected >= 0) select(scene.selected);
  }
  function select(id: number, jump = false): void {
    if (id !== scene.selected) following = false;
    scene.selected = id;
    if (jump && mansion.place[id] !== scene.place) visit(mansion.place[id]);
    panel.hidden = id < 0;
    if (id < 0) { hud(); return; }
    const c = w.cats[id];
    const follow = button('追いかける', () => {
      following = !following;
      follow.setAttribute('aria-pressed', String(following));
      if (following && mansion.place[id] !== scene.place) visit(mansion.place[id]);
    });
    follow.setAttribute('aria-pressed', String(following));
    panel.replaceChildren(h('div', { className: 'group' }, follow, button('家系図', () => openTree(w, id, (x) => select(x, true))), button('閉じる', () => select(-1), 'quiet')),
      catDetails(w, c, (x) => select(x, true)));
    panel.scrollTo(0, 0);
    hud();
  }

  function openMap(): void {
    openDialog('館内図', (close) => {
      const cell = (p: number, text: string, note: string) => {
        const b = h('button', { type: 'button', onclick: () => { close(); following = false; visit(p); } }, h('b', {}, text), h('small', {}, note));
        if (p === scene.place) b.setAttribute('aria-current', 'location');
        return b;
      };
      const floors = Array.from({ length: mansion.floors }, (_, i) => mansion.floors - 1 - i).map((f) => h('div', { className: 'floor' },
        cell(corridorOf(f), `${f + 1}階`, '廊下'),
        ...Array.from({ length: PER_FLOOR }, (_, i) => f * PER_FLOOR + i).filter((r) => r < mansion.rooms).map((r) => cell(r, roomName(r).replace('室', ''), `${themeOf(r)} ${mansion.count(r)}匹`))));
      return [h('p', { className: 'note' }, `${mansion.floors}階建て、${mansion.rooms}部屋に${w.cats.length}匹が暮らしています。`), h('div', { className: 'building' }, ...floors)];
    }, 'wide');
  }

  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => { if (file.files?.[0]) o.onImport(file.files[0]); file.value = ''; } });
  const exportFile = () => { settleClock(); s.rooms = mansion.snapshot(); download(fileName(), pack(s)); };
  function openMenu(): void {
    openDialog('メニュー', (close) => [h('div', { className: 'menu' },
      button('毛色図鑑', () => { close(); openGuide(); }),
      button('ファイルに書き出す', () => { exportFile(); close(); }),
      button('ファイルから読み込む', () => { close(); file.click(); }),
      button('最初からやり直す', () => {
        close();
        openDialog('最初からやり直しますか?', (shut) => [h('p', {}, `${o.shared() ? 'ログイン中のすべての端末で、' : ''}${w.cats.length}匹の記録が消えます。残したいときは、先にファイルへ書き出してください。`),
          h('div', { className: 'group' }, Object.assign(button('やめる', shut), { autofocus: true }), button('書き出す', exportFile), button('消してやり直す', () => { shut(); stop(); o.onReset(); }, 'danger'))]);
      })), ...(o.account ? [o.account()] : []), h('p', { className: 'note' }, '続きはこのブラウザに自動で保存されます。閉じている間も、選んだ速さで時間が進みます。')]);
  }

  app.replaceChildren(h('main', { className: 'play' },
    h('header', {}, h('div', { className: 'when' }, date, total), news, h('div', { className: 'group' }, button('統計', () => openStats(w, (id) => select(id, true))), button('メニュー', openMenu))),
    banner,
    h('nav', {}, prev, h('div', { className: 'plate' }, place, crowd), next, button('館内図', openMap)),
    h('div', { className: 'view' }, canvas, panel, busy),
    h('footer', {}, play, h('label', { htmlFor: 'speed' }, '時間の速さ'), range, h('div', { className: 'speed' }, speedLabel, left), file)));

  function hud(): void {
    const p = scene.place;
    const corridor = p < 0;
    date.textContent = `${dateText(w.day)}目`;
    total.textContent = `${w.cats.length}匹 / ${mansion.rooms}部屋`;
    place.textContent = corridor ? roomName(p) : `${roomName(p)} ${themeOf(p)}`;
    crowd.textContent = `${mansion.count(p)}匹`;
    prev.setAttribute('aria-label', corridor ? '下の階へ' : '前の部屋へ');
    next.setAttribute('aria-label', corridor ? '上の階へ' : '次の部屋へ');
    prev.disabled = corridor ? floorOf(p) === 0 : p === 0;
    next.disabled = corridor ? floorOf(p) + 1 >= mansion.floors : p + 1 >= mansion.rooms;
    canvas.setAttribute('aria-label', `${roomName(p)}。猫が${mansion.count(p)}匹います`);
  }

  // ---- 時間
  let dirty = false;
  let running = false;
  const listener = (log?: { births: [Cat, Cat[]][]; pairs: number }): Listener => ({
    onBirth: (mother, kittens) => {
      dirty = true;
      if (log) { log.births.push([mother, kittens]); return; }
      const kinds = [...new Set(kittens.map((k) => categoryOf(phenotype(k.genotype))))].join('、');
      news.textContent = `${catName(mother)}が${kittens.length}匹産みました(${kinds})`;
      news.onclick = () => select(mother.id, true);
    },
    onPair: () => { if (log) log.pairs++; },
  });
  /** 速度を変える前に、それまでの時間を今の速度で精算する */
  function settleClock(): void {
    if (running || w.day >= END_DAY) return;
    const now = Date.now();
    const away = now - clock.at;
    const days = clock.take(now);
    if (days === 0) return;
    if (away > 30_000 && (days > 3 || away > 600_000)) { void catchUp(days, away); return; }
    advance(w, days, listener());
    mansion.sync();
    after();
  }
  function after(): void {
    hud();
    controls();
    if (w.day < END_DAY || s.finished) return;
    s.finished = true;
    save();
    openStats(w, (id) => select(id, true));
  }
  async function catchUp(days: number, away: number): Promise<void> {
    running = true;
    const log = { births: [] as [Cat, Cat[]][], pairs: 0 };
    const from = w.day;
    const goal = Math.min(END_DAY, w.day + days);
    const bar = busy.querySelector('progress')!;
    while (w.day < goal && !signal.aborted) {
      advance(w, Math.min(60, goal - w.day), listener(log));
      if (performance.now() - tickStart > 40) {
        busy.hidden = false;
        bar.value = (w.day - from) / (goal - from);
        await new Promise((r) => setTimeout(r));
        tickStart = performance.now();
      }
    }
    busy.hidden = true;
    running = false;
    if (signal.aborted) return;
    mansion.sync();
    mansion.settle();
    visit(scene.place);
    save();
    if (operated) { operated = false; o.onOperate(); }
    const kittens = log.births.flatMap(([, k]) => k);
    if (away > 60_000 && w.day < END_DAY && !o.quiet) openDialog('おかえりなさい', (close) => [
      h('p', {}, `留守の間に${dateText(w.day - from)}(${w.day - from}日)たちました。${kittens.length ? `${log.births.length}匹の母猫から子猫が${kittens.length}匹生まれ、` : '子猫は生まれず、'}新しいカップルは${log.pairs}組です。`),
      h('div', { className: 'cats' }, ...kittens.slice(-12).reverse().map((c) => catButton(w, c, (id) => { close(); select(id, true); }, categoryOf(phenotype(c.genotype))))),
      ...(kittens.length > 12 ? [h('p', { className: 'note' }, `最近生まれた12匹を表示しています。`)] : []),
    ]);
    after();
  }
  let tickStart = 0;

  // ---- 保存
  let asleep = false;
  let savedAt = 0;
  function save(): void {
    if (asleep || running || signal.aborted) return;
    s.rooms = mansion.snapshot();
    const ok = store(s);
    savedAt = Date.now();
    dirty = false;
    const text = ok ? o.warning() : 'このブラウザに保存できません。閉じると続きが消えるため、ファイルに書き出してください。';
    banner.hidden = !text;
    // 同じ文のままなら作り直さない(押そうとしているボタンが入れ替わらないように)
    if (text && banner.firstChild?.textContent !== text) banner.replaceChildren(text, button('書き出す', exportFile));
  }
  function stop(): void { abort.abort(); clearInterval(timer); cancelAnimationFrame(raf); }

  addEventListener('storage', (e) => { if (e.key === SAVE_KEY) sleep(); }, { signal });
  /** 別のタブが続きを進め始めたら、二重に保存しないようこちらは止まる */
  function sleep(): void {
    if (asleep) return;
    asleep = true;
    stop();
    o.onSleep();
    banner.hidden = false;
    banner.replaceChildren('別のタブで続きが開かれたため、こちらは止まりました。', button('こちらで続ける', () => location.reload()));
  }
  document.addEventListener('visibilitychange', () => { settleClock(); if (document.hidden) { save(); o.onLeave(); } }, { signal });
  addEventListener('pagehide', () => save(), { signal });

  // ---- 操作
  let down: { x: number; y: number } | undefined;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointercancel', () => { down = undefined; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const [dx, dy] = [e.clientX - down.x, e.clientY - down.y];
    down = undefined;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { go(dx < 0 ? 1 : -1); return; }
    if (Math.hypot(dx, dy) > 14) return;
    const r = canvas.getBoundingClientRect();
    const t = scene.hit(e.clientX - r.left, e.clientY - r.top);
    if (!t) select(-1); else if ('cat' in t) select(t.cat); else { following = false; visit(t.place); }
  });
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'ArrowRight') go(1);
  });

  let last = performance.now();
  let raf = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (running) return;
    mansion.step(dt);
    if (following && scene.selected >= 0 && mansion.place[scene.selected] !== scene.place) visit(mansion.place[scene.selected]);
    scene.frame(dt);
  };
  const timer = setInterval(() => {
    if (document.hidden) return; // 裏にいる間の分は、戻ったときにまとめて計算する
    tickStart = performance.now();
    settleClock();
    if (running) return;
    hud();
    const since = Date.now() - savedAt;
    if (since > 10_000 || (dirty && since > 2000)) save();
  }, 250);

  news.textContent = o.news ?? '猫を押すと、名前や家族がわかります';
  news.onclick = () => select(mansion.catsIn(scene.place)[0] ?? 0, true);
  tickStart = performance.now();
  const at = o.place ?? 0;
  visit(at < mansion.rooms && (at >= 0 || floorOf(at) < mansion.floors) ? at : 0);
  if (o.selected !== undefined && o.selected < w.cats.length) select(o.selected);
  controls();
  settleClock();
  if (!running) save();
  raf = requestAnimationFrame(frame);
  return { stop, sleep, rooms: () => mansion.snapshot(), get place() { return scene.place; }, get selected() { return scene.selected; } };
}
