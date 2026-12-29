import { L, many, term } from '../i18n';
import { canBreed, CATEGORIES, genotypeFor, phenotype, SAMPLES, selectable } from '../genetics/phenotype';
import { isMale, make, randomGenotype } from '../genetics/genotype';
import { skinFor } from '../render/skins';
import { Rng } from '../rng';
import { portrait } from './cats';
import { button, h } from './dom';
import { favorites, keyOf, watch, type Favorite } from '../storage/favorites';
import { YEAR } from '../sim/world';
import { favoriteName, HOW_TO, looksText, openFavorites, picture, type FavoriteCloud } from './favorites';
import { openGuide } from './guide';
import { speedControl } from './speed';
import { speedAt } from '../sim/clock';

/** like は、お気に入りから迎えた猫 */
interface Founder { genotype: number; seed: number; male: boolean; name?: string; age?: number; like?: Favorite }
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

/** 最初の猫を決める画面 */
export function mountSetup(app: HTMLElement, o: { onStart(cats: { genotype: number; seed: number; name?: string; age?: number }[], speed: number): void; onImport(file: File): void; problem?: Node; account?: Node; favorites?: FavoriteCloud }): void {
  const rng = new Rng(newSeed());
  let male = false;
  /** お気に入りを見せているか */
  let liked = false;
  let cats: Founder[] = [];
  const add = (genotype: number, m: boolean) => { cats.push({ genotype, seed: rng.int(1 << 24), male: m }); };
  const random = () => { cats = []; for (let i = 0; i < 5; i++) { add(randomGenotype('XX', rng), false); add(randomGenotype('XY', rng), true); } render(); };

  // はじめは 1 年 = 10 分ほど。すぐに変化が見える
  let pace = speedAt(0.765);
  const speed = speedControl((v) => { pace = v; speed.show(v, 0); });
  speed.show(pace, 0);

  const roster = h('div', { className: 'roster' });
  const summary = h('p', { className: 'summary' });
  summary.setAttribute('aria-live', 'polite');
  const advice = h('p', { className: 'note' });
  const sterile = h('p', { className: 'note' });
  const start = h('button', { type: 'button', className: 'primary', onclick: () => o.onStart(cats, pace) }, L('この猫たちではじめる', 'Start with these cats'));
  const palette = h('div', { className: 'palette' });
  const hint = h('p', { className: 'note' });
  const tidy = button(L('お気に入りを整理する', 'Edit favorites'), () => openFavorites(o.favorites), 'quiet');

  const samples = new Map<string, HTMLButtonElement>();
  for (const m of [false, true]) for (const cat of CATEGORIES) {
    if (!selectable(cat, m)) continue;
    samples.set(`${m}${cat}`, h('button', { type: 'button', onclick: () => { add(genotypeFor(cat, m, rng), m); render(); } },
      portrait(skinFor(phenotype(make(SAMPLES[cat])), 7), { w: 74, h: 70 }), h('span', {}, term(cat))));
  }
  const sexes = [false, true].map((m) => button(m ? L('オスを迎える', 'Add males') : L('メスを迎える', 'Add females'), () => { male = m; liked = false; render(); }));
  const likes = button(L('お気に入り', 'Favorites'), () => { liked = true; render(); o.favorites?.favorites(); });
  /** お気に入りの猫。押すと迎え、もう一度押すとはずす */
  const likeCard = (f: Favorite): HTMLButtonElement => {
    const at = cats.findIndex((c) => c.like && keyOf(c) === keyOf(f));
    const b = h('button', { type: 'button', onclick: () => {
      if (at >= 0) cats.splice(at, 1); else cats.push({ genotype: f.genotype, seed: f.seed, male: isMale(f.genotype), name: f.name, age: YEAR, like: f });
      const focus = document.activeElement === b;
      render();
      if (focus) palette.querySelector<HTMLElement>(`[data-key="${keyOf(f)}"]`)?.focus();
    } }, picture(f), h('b', {}, favoriteName(f)), h('span', {}, looksText(f)));
    b.dataset.key = keyOf(f);
    b.setAttribute('aria-pressed', String(at >= 0));
    return b;
  };

  function render(): void {
    sexes.forEach((b, i) => b.setAttribute('aria-pressed', String(!liked && (i === 1) === male)));
    likes.setAttribute('aria-pressed', String(liked));
    const list = liked ? favorites() : [];
    palette.replaceChildren(...(liked ? list.map(likeCard) : CATEGORIES.flatMap((c) => samples.get(`${male}${c}`) ?? [])));
    hint.textContent = !liked ? L('三毛とサビのオスは子を残せないため、最初の猫には選べません。', "Male calicos and tortoiseshells can't have kittens, so you can't choose them here.")
      : list.length ? L('お気に入りの猫は、1歳から新しい暮らしをはじめます。', 'Favorite cats start their new life at age 1.') : HOW_TO();
    tidy.hidden = !list.length;
    roster.replaceChildren(...cats.map((c, i) => {
      const name = c.like ? favoriteName(c.like) : looksText(c);
      const b = h('button', { type: 'button', onclick: () => { cats.splice(i, 1); render(); } }, c.like ? picture(c.like, 62) : portrait(skinFor(phenotype(c.genotype), c.seed), { w: 62, h: 58 }), h('span', {}, ...(c.like ? [h('b', {}, name)] : [name])));
      b.setAttribute('aria-label', L(`${name}をはずす`, `Remove ${c.like ? name : name.toLowerCase()}`));
      return b;
    }));
    const males = cats.filter((c) => c.male).length;
    const fertile = cats.filter((c) => canBreed(c.genotype));
    const fathers = fertile.filter((c) => c.male).length;
    const pairs = Math.min(fathers, fertile.length - fathers);
    const barren = cats.filter((c) => !canBreed(c.genotype)).map((c) => (c.like ? favoriteName(c.like) : looksText(c)));
    sterile.hidden = !barren.length;
    sterile.textContent = L(`${barren.join('、')}は生まれつき子を残せないので、組数には入りません。`, `${barren.join(', ')} can't have kittens, so ${barren.length === 1 ? "it doesn't" : "they don't"} count toward your pairs.`);
    summary.textContent = L(`メス${cats.length - males}匹、オス${males}匹`, `${many(cats.length - males, 'female')}, ${many(males, 'male')}`);
    start.disabled = pairs === 0;
    advice.textContent = pairs === 0 ? L('メスとオスを1匹ずつ以上選んでください。', 'Choose at least one female and one male.')
      : pairs < 3 ? L('4親等以上離れた相手が見つからず、早く途絶えることがあります。3組以上がおすすめです。', 'Your cats may soon run out of partners who are not close relatives. Three or more pairs are recommended.')
        : pairs > 15 ? L('20年後には数千匹を超えることがあり、スマホでは重くなるかもしれません。', 'You could have thousands of cats after 20 years, which may be slow on a phone.') : '';
  }

  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => { if (file.files?.[0]) o.onImport(file.files[0]); file.value = ''; } });
  app.replaceChildren(h('main', { className: 'setup' },
    h('header', {}, h('h1', {}, L('猫まみれ', 'Nekomamire')), h('p', {}, L('猫マンションに最初の猫を迎えて、20年後まで見届けましょう。子猫の毛色と性別は、遺伝の決まりどおりに決まります。', 'Welcome your first cats to the cat apartments and watch over them for 20 years. Real genetics decide the coat and sex of every kitten.'))),
    ...(o.problem ? [o.problem] : []),
    ...(o.account ? [o.account] : []),
    h('section', { className: 'choose' }, h('h2', {}, L('最初の猫を選ぶ', 'Choose your first cats')), h('div', { className: 'group' }, ...sexes, likes), palette, hint, tidy),
    h('section', { className: 'chosen' }, h('h2', {}, L('迎える猫', 'Your cats')), summary, roster, h('p', { className: 'note' }, L('押すとはずせます。', 'Press a cat to remove it.')),
      h('div', { className: 'group' }, button(L('おまかせで5組', '5 random pairs'), random), button(L('全部はずす', 'Remove all'), () => { cats = []; render(); })), advice, sterile, speed.element, h('p', { className: 'note' }, L('速さは、はじめたあとでもメニューから変えられます。', 'You can change the speed later from the menu.')), start),
    h('footer', {}, button(L('毛色図鑑', 'Coat guide'), openGuide, 'quiet'), button(L('保存ファイルを読み込む', 'Open a save file'), () => file.click(), 'quiet'), file)));
  random();
  // お気に入りが、別の端末や一覧の画面で変わったとき
  watch(() => { if (!palette.isConnected) return false; if (liked) render(); return true; });
}
