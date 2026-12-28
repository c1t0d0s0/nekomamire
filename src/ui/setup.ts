import { L, many, term } from '../i18n';
import { CATEGORIES, categoryOf, genotypeFor, phenotype, selectable, type Category } from '../genetics/phenotype';
import { randomGenotype } from '../genetics/genotype';
import { skinFor } from '../render/skins';
import { Rng } from '../rng';
import { portrait } from './cats';
import { button, h } from './dom';
import { openGuide } from './guide';
import { speedControl } from './speed';
import { speedAt } from '../sim/clock';

interface Founder { genotype: number; seed: number; male: boolean }
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

/** 最初の猫を決める画面 */
export function mountSetup(app: HTMLElement, o: { onStart(cats: { genotype: number; seed: number }[], speed: number): void; onImport(file: File): void; problem?: Node; account?: Node }): void {
  const rng = new Rng(newSeed());
  let male = false;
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
  const start = h('button', { type: 'button', className: 'primary', onclick: () => o.onStart(cats, pace) }, L('この猫たちではじめる', 'Start with these cats'));
  const palette = h('div', { className: 'palette' });

  const samples = new Map<string, HTMLButtonElement>();
  for (const m of [false, true]) for (const cat of CATEGORIES) {
    if (!selectable(cat, m)) continue;
    samples.set(`${m}${cat}`, h('button', { type: 'button', onclick: () => { add(genotypeFor(cat, m, rng), m); render(); } },
      portrait(skinFor(phenotype(genotypeFor(cat as Category, m, new Rng(3))), 7), { w: 74, h: 70 }), h('span', {}, term(cat))));
  }
  const sexes = [false, true].map((m) => button(m ? L('オスを迎える', 'Add males') : L('メスを迎える', 'Add females'), () => { male = m; render(); }));

  function render(): void {
    sexes.forEach((b, i) => b.setAttribute('aria-pressed', String((i === 1) === male)));
    palette.replaceChildren(...CATEGORIES.flatMap((c) => samples.get(`${male}${c}`) ?? []));
    roster.replaceChildren(...cats.map((c, i) => {
      const name = `${term(c.male ? 'オス' : 'メス')} ${term(categoryOf(phenotype(c.genotype))).toLowerCase()}`;
      const b = h('button', { type: 'button', onclick: () => { cats.splice(i, 1); render(); } }, portrait(skinFor(phenotype(c.genotype), c.seed), { w: 62, h: 58 }), h('span', {}, name));
      b.setAttribute('aria-label', L(`${name}をはずす`, `Remove ${name.toLowerCase()}`));
      return b;
    }));
    const males = cats.filter((c) => c.male).length;
    const pairs = Math.min(males, cats.length - males);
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
    h('section', { className: 'choose' }, h('h2', {}, L('最初の猫を選ぶ', 'Choose your first cats')), h('div', { className: 'group' }, ...sexes), palette,
      ...[L('三毛とサビのオスは子を残せないため、最初の猫には選べません。', "Male calicos and tortoiseshells can't have kittens, so you can't choose them here.")].map((t) => h('p', { className: 'note' }, t))),
    h('section', { className: 'chosen' }, h('h2', {}, L('迎える猫', 'Your cats')), summary, roster, h('p', { className: 'note' }, L('押すとはずせます。', 'Press a cat to remove it.')),
      h('div', { className: 'group' }, button(L('おまかせで5組', '5 random pairs'), random), button(L('全部はずす', 'Remove all'), () => { cats = []; render(); })), advice, speed.element, h('p', { className: 'note' }, L('速さは、はじめたあとでもメニューから変えられます。', 'You can change the speed later from the menu.')), start),
    h('footer', {}, button(L('毛色図鑑', 'Coat guide'), openGuide, 'quiet'), button(L('保存ファイルを読み込む', 'Open a save file'), () => file.click(), 'quiet'), file)));
  random();
}
