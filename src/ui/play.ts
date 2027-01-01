import { L, many, term } from '../i18n';
import { categoryOf, phenotype } from '../genetics/phenotype';
import { Scene } from '../render/scene';
import { Rng } from '../rng';
import { dateText, remainingText } from '../sim/clock';
import { corridorOf, floorOf, Mansion, PER_FLOOR, roomName, themeOf } from '../sim/mansion';
import { advance, END_DAY, type Cat, type Listener } from '../sim/world';
import { keyOf, renameFavorite } from '../storage/favorites';
import { pack, SAVE_KEY, store, type Session } from '../storage/save';
import { catButton, catDetails, catName } from './cats';
import { createCamera } from './camera';
import { button, download, h, openDialog } from './dom';
import { likeButton, openFavorites, type FavoriteCloud, type Whereabouts } from './favorites';
import { openGuide } from './guide';
import { speedControl } from './speed';
import { openStats } from './stats';
import { openTree } from './tree';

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
  favorites?: FavoriteCloud;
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
  panel.setAttribute('aria-label', L('選んだ猫', 'Selected cat'));
  const busy = h('div', { className: 'busy', hidden: true }, h('p', {}, L('留守の間のできごとを計算しています', 'Working out what happened while you were away')), h('progress', { max: 1, value: 0 }));

  const play = button('', () => { settleClock(); clock.paused = !clock.paused; controls(); operate(); }, 'primary');
  const left = h('small', { className: 'left' });
  // メニューを開くたびに同じものを入れる。開いている間も、日付が進むと残り時間が変わる
  const speed = speedControl((v) => {
    settleClock(); // それまでの時間は、今の速度で精算する
    clock.speed = v;
    controls();
  }, () => operate());
  let operated = false;
  function operate(): void {
    // 留守の分を計算している間は保存できないので、終わってから伝える
    if (running) { operated = true; return; }
    save();
    o.onOperate();
  }
  function controls(): void {
    const over = w.day >= END_DAY;
    play.textContent = over ? L('20年たちました', '20 years have passed') : clock.paused ? L('時間を進める', 'Resume') : L('一時停止', 'Pause');
    play.disabled = over;
    speed.show(clock.speed, w.day, over);
    left.textContent = clock.paused && !over ? L('止まっています', 'Paused') : remainingText(w.day, clock.speed);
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
    if (scene.selected >= 0 && !camera.on) select(scene.selected);
  }
  function select(id: number, jump = false): void {
    if (camera.on) {
      if (id >= 0) {
        scene.selected = id;
        if (mansion.place[id] !== scene.place) visit(mansion.place[id]);
        camera.aim();
      }
      return;
    }
    if (id !== scene.selected) following = false;
    scene.selected = id;
    if (jump && mansion.place[id] !== scene.place) visit(mansion.place[id]);
    panel.hidden = id < 0;
    if (id < 0) { hud(); return; }
    const c = w.cats[id];
    const follow = button(L('追いかける', 'Follow'), () => {
      following = !following;
      follow.setAttribute('aria-pressed', String(following));
      if (following && mansion.place[id] !== scene.place) visit(mansion.place[id]);
    });
    follow.setAttribute('aria-pressed', String(following));
    panel.replaceChildren(h('div', { className: 'group' }, follow, button(L('家系図', 'Family tree'), () => openTree(w, id, (x) => select(x, true))), button(L('閉じる', 'Close'), () => select(-1), 'quiet')),
      catDetails(w, c, (x) => select(x, true), () => { renameFavorite(c); o.favorites?.favorites(); select(id); operate(); }, likeButton(c, o.favorites), button(L('この猫を撮る', 'Take a photo'), () => {
        if (mansion.place[id] !== scene.place) visit(mansion.place[id]);
        camera.enter('tall');
      })));
    panel.scrollTo(0, 0);
    hud();
  }

  /** お気に入りの猫の居場所。猫は増えるだけなので、増えた分だけ書き足す */
  const ids = new Map<string, number>();
  let known = 0;
  const idOf = (key: string): number | undefined => {
    for (; known < w.cats.length; known++) { const k = keyOf(w.cats[known]); if (!ids.has(k)) ids.set(k, known); }
    return ids.get(key);
  };
  const whereabouts: Whereabouts = {
    find: (key) => {
      const p = mansion.place[idOf(key) ?? -1];
      return p === undefined ? undefined : p < 0 ? roomName(p) : `${roomName(p)} ${term(themeOf(p))}`;
    },
    go: (key) => { const id = idOf(key); if (id !== undefined && mansion.place[id] !== undefined) select(id, true); },
  };

  // ---- 写真
  let followed = false;
  const camera = createCamera(scene, {
    following: () => following && scene.selected >= 0,
    follow: (on) => { following = on; },
    near: () => scene.selected >= 0 && mansion.place[scene.selected] === scene.place,
    title: (cat) => (cat ? catName(w.cats[scene.selected]) : roomName(scene.place)),
    ready: () => !running,
    onEnter: () => { followed = following; panel.hidden = footer.hidden = true; },
    onLeave: () => {
      footer.hidden = false;
      following = followed;
      if (scene.selected >= 0) select(scene.selected);
      shoot.focus();
    },
  });
  const shoot = button(L('写真を撮る', 'Camera'), () => camera.enter('room'));

  function openMap(): void {
    openDialog(L('館内図', 'Floor map'), (close) => {
      const cell = (p: number, text: string, note: string) => {
        const b = h('button', { type: 'button', onclick: () => { close(); following = false; visit(p); } }, h('b', {}, text), h('small', {}, note));
        if (p === scene.place) b.setAttribute('aria-current', 'location');
        return b;
      };
      const floors = Array.from({ length: mansion.floors }, (_, i) => mansion.floors - 1 - i).map((f) => h('div', { className: 'floor' },
        cell(corridorOf(f), L(`${f + 1}階`, `Floor ${f + 1}`), L('廊下', 'Hallway')),
        ...Array.from({ length: PER_FLOOR }, (_, i) => f * PER_FLOOR + i).filter((r) => r < mansion.rooms).map((r) => cell(r, roomName(r).replace(/室|Room /, ''), `${term(themeOf(r))} ${L(`${mansion.count(r)}匹`, many(mansion.count(r), 'cat'))}`))));
      return [h('p', { className: 'note' }, L(`${mansion.floors}階建て、${mansion.rooms}部屋に${w.cats.length}匹が暮らしています。`,
        `${many(w.cats.length, 'cat')} living in ${many(mansion.rooms, 'room')} on ${many(mansion.floors, 'floor')}.`)), h('div', { className: 'building' }, ...floors)];
    }, 'wide');
  }

  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => { if (file.files?.[0]) o.onImport(file.files[0]); file.value = ''; } });
  const exportFile = () => { settleClock(); s.rooms = mansion.snapshot(); download(fileName(), pack(s)); };
  function openMenu(): void {
    openDialog(L('メニュー', 'Menu'), (close) => [speed.element, h('div', { className: 'menu' },
      button(L('毛色図鑑', 'Coat guide'), () => { close(); openGuide(); }),
      button(L('お気に入りの猫', 'Favorite cats'), () => { close(); openFavorites(o.favorites, whereabouts); }),
      button(L('ファイルに書き出す', 'Export to a file'), () => { exportFile(); close(); }),
      button(L('ファイルから読み込む', 'Open a save file'), () => { close(); file.click(); }),
      button(L('最初からやり直す', 'Start over'), () => {
        close();
        openDialog(L('最初からやり直しますか?', 'Start over?'), (shut) => [h('p', {}, L(`${o.shared() ? 'ログイン中のすべての端末で、' : ''}${w.cats.length}匹の記録が消えます。残したいときは、先にファイルへ書き出してください。`,
          `This deletes ${w.cats.length === 1 ? 'your cat' : `all ${w.cats.length} cats`}${o.shared() ? ' on every device where you are signed in' : ''}. Export them to a file first if you want to keep them.`)), h('p', {}, L('お気に入りの猫は消えません。', 'Your favorite cats are kept.')),
          h('div', { className: 'group' }, Object.assign(button(L('やめる', 'Cancel'), shut), { autofocus: true }), button(L('書き出す', 'Export'), exportFile), button(L('消してやり直す', 'Delete and start over'), () => { shut(); stop(); o.onReset(); }, 'danger'))]);
      })), ...(o.account ? [o.account()] : []), h('p', { className: 'note' }, L('続きはこのブラウザに自動で保存されます。閉じている間も、選んだ速さで時間が進みます。', 'Your cats are saved in this browser automatically. Time keeps passing at the speed you chose, even while the page is closed.'))]);
  }

  const footer = h('footer', {}, play, shoot, left, file);
  app.replaceChildren(h('main', { className: 'play' },
    h('header', {}, h('div', { className: 'when' }, date, total), news, h('div', { className: 'group' }, button(L('統計', 'Stats'), () => openStats(w, (id) => select(id, true))), button(L('メニュー', 'Menu'), openMenu))),
    banner,
    h('nav', {}, prev, h('div', { className: 'plate' }, place, crowd), next, button(L('館内図', 'Floor map'), openMap)),
    h('div', { className: 'view' }, canvas, camera.finder, panel, busy),
    footer, camera.bar));

  function hud(): void {
    const p = scene.place;
    const corridor = p < 0;
    date.textContent = `${dateText(w.day)}${L('目', '')}`;
    total.textContent = L(`${w.cats.length}匹 / ${mansion.rooms}部屋`, `${many(w.cats.length, 'cat')} / ${many(mansion.rooms, 'room')}`);
    place.textContent = corridor ? roomName(p) : `${roomName(p).replace('Room ', '')} ${term(themeOf(p))}`;
    crowd.textContent = L(`${mansion.count(p)}匹`, many(mansion.count(p), 'cat'));
    prev.setAttribute('aria-label', corridor ? L('下の階へ', 'Downstairs') : L('前の部屋へ', 'Previous room'));
    next.setAttribute('aria-label', corridor ? L('上の階へ', 'Upstairs') : L('次の部屋へ', 'Next room'));
    prev.disabled = corridor ? floorOf(p) === 0 : p === 0;
    next.disabled = corridor ? floorOf(p) + 1 >= mansion.floors : p + 1 >= mansion.rooms;
    canvas.setAttribute('aria-label', L(`${roomName(p)}。猫が${mansion.count(p)}匹います`, `${roomName(p)}, ${many(mansion.count(p), 'cat')}`));
  }

  // ---- 時間
  let dirty = false;
  let running = false;
  const listener = (log?: { births: [Cat, Cat[]][]; pairs: number }): Listener => ({
    onBirth: (mother, kittens) => {
      dirty = true;
      if (log) { log.births.push([mother, kittens]); return; }
      const kinds = [...new Set(kittens.map((k) => term(categoryOf(phenotype(k.genotype))).toLowerCase()))].join(L('、', ', '));
      news.textContent = L(`${catName(mother)}が${kittens.length}匹産みました(${kinds})`, `${catName(mother)} had ${many(kittens.length, 'kitten')} (${kinds})`);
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
    if (away > 60_000 && w.day < END_DAY && !o.quiet) openDialog(L('おかえりなさい', 'Welcome back'), (close) => [
      h('p', {}, L(`留守の間に${dateText(w.day - from)}(${w.day - from}日)たちました。${kittens.length ? `${log.births.length}匹の母猫から子猫が${kittens.length}匹生まれ、` : '子猫は生まれず、'}新しいカップルは${log.pairs}組です。`,
        `${dateText(w.day - from)} (${many(w.day - from, 'day')}) went by while you were away. ${kittens.length ? `${many(log.births.length, 'mother')} had ${many(kittens.length, 'kitten')}` : 'No kittens were born'}, and ${many(log.pairs, 'new pair')} formed.`)),
      h('div', { className: 'cats' }, ...kittens.slice(-12).reverse().map((c) => catButton(w, c, (id) => { close(); select(id, true); }, term(categoryOf(phenotype(c.genotype)))))),
      ...(kittens.length > 12 ? [h('p', { className: 'note' }, L('最近生まれた12匹を表示しています。', 'Showing the 12 youngest.'))] : []),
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
    const text = ok ? o.warning() : L('このブラウザに保存できません。閉じると続きが消えるため、ファイルに書き出してください。', "This browser can't save your cats. Export them to a file, or they will be lost when you close the page.");
    banner.hidden = !text;
    // 同じ文のままなら作り直さない(押そうとしているボタンが入れ替わらないように)
    if (text && banner.firstChild?.textContent !== text) banner.replaceChildren(text, button(L('書き出す', 'Export'), exportFile));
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
    banner.replaceChildren(L('別のタブで続きが開かれたため、こちらは止まりました。', 'Your cats were opened in another tab, so this one has stopped.'), button(L('こちらで続ける', 'Continue here'), () => location.reload()));
  }
  document.addEventListener('visibilitychange', () => { settleClock(); if (document.hidden) { save(); o.onLeave(); } }, { signal });
  addEventListener('pagehide', () => save(), { signal });

  // ---- 操作
  let down: { x: number; y: number } | undefined;
  let drag: { x: number; y: number } | undefined; // 撮影の枠を動かしている指の、前の位置
  canvas.addEventListener('pointerdown', (e) => { if (!e.isPrimary) return; down = { x: e.clientX, y: e.clientY }; drag = undefined; });
  canvas.addEventListener('pointermove', (e) => {
    if (!down || !e.isPrimary || !camera.framed) return;
    if (!drag && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 8) return;
    if (!drag) canvas.setPointerCapture(e.pointerId);
    const from = drag ?? down;
    const u = scene.size.w / canvas.clientWidth;
    camera.move((e.clientX - from.x) * u, (e.clientY - from.y) * u);
    drag = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointercancel', () => { down = undefined; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || !e.isPrimary) return;
    if (drag) { down = drag = undefined; return; }
    const [dx, dy] = [e.clientX - down.x, e.clientY - down.y];
    down = undefined;
    if (!camera.framed && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { go(dx < 0 ? 1 : -1); return; }
    if (Math.hypot(dx, dy) > 14) return;
    const r = canvas.getBoundingClientRect();
    const t = scene.hit(e.clientX - r.left, e.clientY - r.top);
    if (!t && camera.framed) camera.center(e.clientX - r.left, e.clientY - r.top); else if (!t) select(-1); else if ('cat' in t) select(t.cat); else { following = false; visit(t.place); }
  });
  document.addEventListener('keydown', (e) => {
    if (!camera.on || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') camera.leave();
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!move || !camera.framed) return;
    e.preventDefault();
    camera.move(move[0] * 24, move[1] * 24);
  }, { signal });
  canvas.addEventListener('keydown', (e) => {
    if (camera.framed) return;
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'ArrowRight') go(1);
  });

  let last = performance.now();
  let raf = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (running || camera.taking) return;
    mansion.step(dt);
    if (following && scene.selected >= 0 && mansion.place[scene.selected] !== scene.place) visit(mansion.place[scene.selected]);
    scene.frame(dt);
    camera.frame(dt);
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

  news.textContent = o.news ?? L('猫を押すと、名前や家族がわかります', 'Press a cat to see its name and family');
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
