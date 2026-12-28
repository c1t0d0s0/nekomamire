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
  const start = h('button', { type: 'button', className: 'primary', onclick: () => o.onStart(cats, pace) }, 'この猫たちではじめる');
  const palette = h('div', { className: 'palette' });

  const samples = new Map<string, HTMLButtonElement>();
  for (const m of [false, true]) for (const cat of CATEGORIES) {
    if (!selectable(cat, m)) continue;
    samples.set(`${m}${cat}`, h('button', { type: 'button', onclick: () => { add(genotypeFor(cat, m, rng), m); render(); } },
      portrait(skinFor(phenotype(genotypeFor(cat as Category, m, new Rng(3))), 7), { w: 74, h: 70 }), h('span', {}, cat)));
  }
  const sexes = [false, true].map((m) => button(m ? 'オスを迎える' : 'メスを迎える', () => { male = m; render(); }));

  function render(): void {
    sexes.forEach((b, i) => b.setAttribute('aria-pressed', String((i === 1) === male)));
    palette.replaceChildren(...CATEGORIES.flatMap((c) => samples.get(`${male}${c}`) ?? []));
    roster.replaceChildren(...cats.map((c, i) => {
      const name = `${c.male ? 'オス' : 'メス'} ${categoryOf(phenotype(c.genotype))}`;
      const b = h('button', { type: 'button', onclick: () => { cats.splice(i, 1); render(); } }, portrait(skinFor(phenotype(c.genotype), c.seed), { w: 62, h: 58 }), h('span', {}, name));
      b.setAttribute('aria-label', `${name}をはずす`);
      return b;
    }));
    const males = cats.filter((c) => c.male).length;
    const pairs = Math.min(males, cats.length - males);
    summary.textContent = `メス${cats.length - males}匹、オス${males}匹`;
    start.disabled = pairs === 0;
    advice.textContent = pairs === 0 ? 'メスとオスを1匹ずつ以上選んでください。'
      : pairs < 3 ? '4親等以上離れた相手が見つからず、早く途絶えることがあります。3組以上がおすすめです。'
        : pairs > 15 ? '20年後には数千匹を超えることがあり、スマホでは重くなるかもしれません。' : '';
  }

  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => { if (file.files?.[0]) o.onImport(file.files[0]); file.value = ''; } });
  app.replaceChildren(h('main', { className: 'setup' },
    h('header', {}, h('h1', {}, '猫まみれ'), h('p', {}, '猫マンションに最初の猫を迎えて、20年後まで見届けましょう。子猫の毛色と性別は、遺伝の決まりどおりに決まります。')),
    ...(o.problem ? [o.problem] : []),
    ...(o.account ? [o.account] : []),
    h('section', { className: 'choose' }, h('h2', {}, '最初の猫を選ぶ'), h('div', { className: 'group' }, ...sexes), palette,
      ...['三毛とサビのオスは子を残せないため、最初の猫には選べません。'].map((t) => h('p', { className: 'note' }, t))),
    h('section', { className: 'chosen' }, h('h2', {}, '迎える猫'), summary, roster, h('p', { className: 'note' }, '押すとはずせます。'),
      h('div', { className: 'group' }, button('おまかせで5組', random), button('全部はずす', () => { cats = []; render(); })), advice, speed.element, h('p', { className: 'note' }, '速さは、はじめたあとでもメニューから変えられます。'), start),
    h('footer', {}, button('毛色図鑑', openGuide, 'quiet'), button('保存ファイルを読み込む', () => file.click(), 'quiet'), file)));
  random();
}
