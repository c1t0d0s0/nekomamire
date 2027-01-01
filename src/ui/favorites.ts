import { L, term } from '../i18n';
import { categoryOf, phenotype } from '../genetics/phenotype';
import { isMale } from '../genetics/genotype';
import { skinOfCat } from '../render/skins';
import { nameOf } from '../sim/names';
import type { Cat } from '../sim/world';
import { addFavorite, FAVORITES_MAX, favorites, isFavorite, keyOf, removeFavorite, watch, type Favorite } from '../storage/favorites';
import { portrait } from './cats';
import { button, h, openDialog } from './dom';

/** クラウドとのやりとり。ログインを使わないときは undefined */
export interface FavoriteCloud { favorites(): void; favoritesNote(): string }
/** いま一緒に暮らしている猫の居場所。遊んでいないときは undefined */
export interface Whereabouts {
  /** いる部屋か廊下の名前。一緒に暮らしていなければ undefined */
  find(key: string): string | undefined;
  /** その猫のところへ移る */
  go(key: string): void;
}

export const favoriteName = (f: Favorite): string => f.name ?? nameOf(f.seed);
export const looksText = (c: Pick<Cat, 'genotype'>): string => `${term(isMale(c.genotype) ? 'オス' : 'メス')} ${term(categoryOf(phenotype(c.genotype))).toLowerCase()}`;
export const HOW_TO = (): string => L('まだいません。遊んでいるときに猫を押し、「お気に入りに入れる」を押すと、ここに並びます。', 'None yet. While playing, press a cat and then “Add to favorites” to see it here.');

/** 描き終えた絵と、これから描く絵。毛皮を作るのは重いので、1 匹につき 1 回だけ、画面を止めないように少しずつ描く */
const drawn = new Map<string, HTMLCanvasElement>();
const queue: { f: Favorite; to: HTMLCanvasElement }[] = [];
function drawSome(): void {
  const until = performance.now() + 12;
  do {
    const next = queue.shift();
    if (!next) return;
    if (!next.to.isConnected) continue; // もう見えていない
    const key = keyOf(next.f);
    const done = drawn.get(key) ?? portrait(skinOfCat(next.f), { w: 74, h: 70 });
    drawn.set(key, done);
    next.to.getContext('2d')!.drawImage(done, 0, 0);
  } while (performance.now() < until);
  requestAnimationFrame(drawSome);
}
export function picture(f: Favorite, width = 74): HTMLCanvasElement {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const c = h('canvas', { width: 74 * dpr, height: 70 * dpr, className: 'portrait' });
  c.style.width = `${width}px`;
  c.style.height = `${width * 70 / 74}px`;
  c.setAttribute('aria-hidden', 'true');
  const done = drawn.get(keyOf(f));
  if (done) c.getContext('2d')!.drawImage(done, 0, 0);
  else if (queue.push({ f, to: c }) === 1) requestAnimationFrame(drawSome);
  return c;
}

/** 入れられなかったときは、わけを知らせる */
export function like(c: Pick<Cat, 'genotype' | 'seed' | 'name'>, cloud?: FavoriteCloud): void {
  const result = addFavorite(c);
  if (result === 'ok') { cloud?.favorites(); return; }
  openDialog(L('お気に入りの猫', 'Favorite cats'), () => [h('p', {}, result === 'full'
    ? L(`お気に入りは${FAVORITES_MAX}匹までです。メニューの「お気に入りの猫」から外すと、入れられます。`, `You can have up to ${FAVORITES_MAX} favorites. Remove some from “Favorite cats” in the menu to add more.`)
    : L('このブラウザに保存できません。ページを閉じると、お気に入りから消えます。', "This browser can't save your favorites. They will be lost when you close the page."))]);
}
/** 猫の欄に置く、お気に入りに入れる・外すボタン */
export function likeButton(c: Cat, cloud?: FavoriteCloud): HTMLButtonElement {
  const b = button('', () => { if (isFavorite(c)) { removeFavorite(c); cloud?.favorites(); } else like(c, cloud); });
  const draw = () => { b.textContent = isFavorite(c) ? L('★ お気に入りから外す', '★ Remove favorite') : L('☆ お気に入りに入れる', '☆ Add to favorites'); };
  draw();
  // 別の端末で変わったときも書き直す
  watch(() => { if (!b.isConnected) return false; draw(); return true; });
  return b;
}

/** 一覧。外した猫も、閉じるまでは残して戻せるようにする */
export function openFavorites(cloud?: FavoriteCloud, where?: Whereabouts): void {
  const box = h('div', { className: 'likes' });
  const count = h('p', { className: 'note' });
  const note = h('p', { className: 'note' });
  const rows = new Map<string, (own?: Favorite) => void>();
  const places: (() => void)[] = [];
  const draw = () => {
    const list = favorites();
    for (const f of list) {
      if (rows.has(keyOf(f))) continue;
      const [name, act] = [h('b'), button('', () => { if (isFavorite(f)) { removeFavorite(shown); cloud?.favorites(); } else like(shown, cloud); })];
      let shown = f;
      const [at, absent] = [button('', () => { d?.close(); where?.go(keyOf(f)); }, 'at'), h('small', {}, L('いまは暮らしていません', 'Not living here now'))];
      const row = h('div', { className: 'like' }, picture(f, 57), h('span', {}, name, h('small', {}, looksText(f)), ...(where ? [at, absent] : [])), act);
      if (where) places.push(() => {
        const text = where.find(keyOf(f));
        at.hidden = !(absent.hidden = text !== undefined);
        if (text === undefined) return;
        at.textContent = text;
        at.setAttribute('aria-label', L(`${text}にいる${favoriteName(shown)}を見る`, `${text}: go to ${favoriteName(shown)}`));
      });
      rows.set(keyOf(f), (own) => {
        shown = own ?? shown;
        name.textContent = favoriteName(shown);
        act.textContent = own ? L('外す', 'Remove') : L('戻す', 'Put back');
        act.setAttribute('aria-label', own ? L(`${favoriteName(shown)}を外す`, `Remove ${favoriteName(shown)}`) : L(`${favoriteName(shown)}を戻す`, `Put ${favoriteName(shown)} back`));
        row.classList.toggle('gone', !own);
      });
      box.append(row);
    }
    const now = new Map(list.map((f) => [keyOf(f), f]));
    for (const [key, update] of rows) update(now.get(key));
    for (const update of places) update();
    count.textContent = rows.size ? L(`${list.length}匹。新しくはじめるときに、最初の猫として迎えられます。`, `${list.length} saved. You can choose them as your first cats when you start a new game.`) : HOW_TO();
    note.textContent = cloud?.favoritesNote() ?? '';
    note.hidden = !note.textContent;
  };
  let d: HTMLDialogElement | undefined;
  draw();
  const hint = h('p', { className: 'note' }, L('部屋の名前を押すと、その猫のところへ移ります。', 'Press a room name to go to that cat.'));
  d = openDialog(L('お気に入りの猫', 'Favorite cats'), () => [count, ...(where && rows.size ? [hint] : []), note, box], 'wide');
  // 猫は部屋を移るので、開いている間は書き直す
  const timer = setInterval(() => { if (!d?.isConnected) clearInterval(timer); else for (const update of places) update(); }, 500);
  watch(() => { if (!d?.isConnected) return false; draw(); return true; });
  cloud?.favorites();
}
