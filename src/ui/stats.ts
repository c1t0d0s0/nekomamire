import { L, many, term } from '../i18n';
import { eyesOf } from '../render/skin';
import { isMale, karyotype } from '../genetics/genotype';
import { CATEGORIES, categoryOf, coatName, phenotype } from '../genetics/phenotype';
import { dateText } from '../sim/clock';
import { AGE_BANDS, count, cross, keyOf, SEXES, type Axis } from '../sim/stats';
import { END_DAY, NONE, YEAR, type Cat, type World } from '../sim/world';
import { catButton, catList } from './cats';
import { openTree } from './tree';
import { button, h, openDialog, select } from './dom';

const AXIS: Record<Axis, string> = { coat: L('毛色', 'Coat'), sex: L('性別', 'Sex'), age: L('年齢', 'Age') };
const percent = (n: number, all: number): string => `${((n / all) * 100).toFixed(1)}%`;

function keysOf(axis: Axis, counts: Map<string, number>): string[] {
  if (axis === 'coat') return [...CATEGORIES].filter((k) => counts.has(k)).sort((a, b) => counts.get(b)! - counts.get(a)!);
  return axis === 'sex' ? [...SEXES] : [...AGE_BANDS];
}

function bars(w: World, axis: Axis, onSelect: (title: string, cats: Cat[]) => void): HTMLElement {
  const counts = count(w, axis);
  const max = Math.max(...counts.values());
  const all = w.cats.length;
  const rows = keysOf(axis, counts).map((k) => {
    const n = counts.get(k) ?? 0;
    const fill = h('i');
    fill.style.width = `${(n / max) * 100}%`;
    const b = h('button', { type: 'button', className: 'row', disabled: n === 0, onclick: () => onSelect(term(k), w.cats.filter((c) => keyOf(w, c, axis) === k)) },
      h('span', {}, term(k)), h('span', { className: 'track' }, fill), h('b', {}, L(`${n}匹`, String(n))), h('small', {}, percent(n, all)));
    return b;
  });
  const zero = axis === 'coat' ? CATEGORIES.filter((k) => !counts.has(k)) : [];
  return h('section', { className: 'bars', data: { axis } }, h('h2', {}, L(`${AXIS[axis]}ごとの数`, `Cats by ${AXIS[axis].toLowerCase()}`)), ...rows,
    ...(zero.length ? [h('p', { className: 'note' }, `${L('0匹の毛色', 'Coats with no cats')}: ${zero.map(term).join(L('、', ', '))}`)] : []));
}

function crossTable(w: World, a: Axis, b: Axis, onSelect: (title: string, cats: Cat[]) => void): HTMLElement {
  const [rows, ca, cb] = [cross(w, a, b), count(w, a), count(w, b)];
  const cols = keysOf(b, cb);
  const cell = (n: number, title: string, pick: (c: Cat) => boolean) => h('td', {}, n
    ? h('button', { type: 'button', onclick: () => onSelect(title, w.cats.filter(pick)) }, String(n)) : '0');
  return h('div', { className: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, AXIS[a]), ...cols.map((k) => h('th', { scope: 'col' }, term(k))), h('th', { scope: 'col' }, L('計', 'Total')))),
    h('tbody', {}, ...keysOf(a, ca).map((r) => h('tr', {}, h('th', { scope: 'row' }, term(r)),
      ...cols.map((k) => cell(rows.get(r)?.get(k) ?? 0, `${term(r)}${L('・', ', ')}${term(k)}`, (c) => keyOf(w, c, a) === r && keyOf(w, c, b) === k)), h('td', {}, String(ca.get(r) ?? 0))))),
    h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, L('計', 'Total')), ...cols.map((k) => h('td', {}, String(cb.get(k) ?? 0))), h('td', {}, String(w.cats.length))))));
}

/** 毛色の割合の推移。全員が生き続けるので、誕生日だけから過去を復元できる */
function trends(w: World): HTMLElement {
  const years = Math.max(1, Math.ceil(w.day / YEAR));
  const day = (y: number) => Math.min(w.day, y * YEAR);
  const now = count(w, 'coat');
  const keys = keysOf('coat', now);
  const kinds = w.cats.map((c) => categoryOf(phenotype(c.genotype)));
  const totals: number[] = [];
  const table = new Map(keys.map((k) => [k, [] as number[]]));
  for (let y = 0; y <= years; y++) {
    const alive = w.cats.flatMap((c, i) => (c.birth <= day(y) ? [kinds[i]] : []));
    totals.push(alive.length);
    for (const k of keys) table.get(k)!.push(alive.filter((x) => x === k).length / alive.length);
  }
  const top = Math.max(...[...table.values()].flat());
  const [W, H] = [160, 56];
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag: string, attrs: Record<string, string | number>) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    return e;
  };
  const charts = keys.map((k) => {
    const v = table.get(k)!;
    const x = (y: number) => 5 + (y / years) * (W - 10);
    const yy = (n: number) => H - 3 - (n / top) * (H - 12);
    const line = v.map((n, y) => `${y ? 'L' : 'M'}${x(y)} ${yy(n)}`).join('');
    const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': L(`${k}の割合の推移。最後は${percent(v[years], 1)}`, `Share of ${term(k)} over time, ending at ${percent(v[years], 1)}`) });
    const guide = svg('path', { class: 'guide', d: '' });
    const dot = svg('circle', { class: 'dot', r: 4, cx: x(years), cy: yy(v[years]) });
    g.append(svg('path', { class: 'axis', d: `M5 ${H - 3}H${W - 5}` }), svg('path', { class: 'area', d: `${line}L${x(years)} ${H - 3}L5 ${H - 3}Z` }), guide, svg('path', { class: 'line', d: line }), dot);
    const read = h('span', {}, percent(v[years], 1));
    const at = (y: number, hover: boolean) => {
      read.textContent = `${hover ? L(`${y}年目 `, `Year ${y}: `) : ''}${percent(v[y], 1)}`;
      dot.setAttribute('cx', String(x(y))); dot.setAttribute('cy', String(yy(v[y])));
      guide.setAttribute('d', hover ? `M${x(y)} 0V${H - 3}` : '');
    };
    g.addEventListener('pointermove', (e) => {
      const r = g.getBoundingClientRect();
      at(Math.max(0, Math.min(years, Math.round((((e.clientX - r.left) / r.width) * W - 5) / ((W - 10) / years)))), true);
    });
    g.addEventListener('pointerleave', () => at(years, false));
    return h('figure', {}, h('figcaption', {}, h('b', {}, term(k)), read), g);
  });
  const step = Math.max(1, Math.round(years / 5));
  const cols = [...new Set([...Array.from({ length: Math.floor(years / step) + 1 }, (_, i) => i * step), years])];
  return h('section', {}, h('h2', {}, L('毛色の割合の移り変わり', 'How the coats changed')), h('p', { className: 'note' }, L(`横は0〜${years}年目、縦の目盛りはすべて共通です。`, `From year 0 to year ${years}. Every chart uses the same vertical scale.`)),
    h('div', { className: 'trends' }, ...charts),
    h('details', {}, h('summary', {}, L('数字の表で見る', 'See the numbers')), h('div', { className: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, L('毛色', 'Coat')), ...cols.map((y) => h('th', { scope: 'col' }, L(`${y}年目`, `Year ${y}`))))),
      h('tbody', {}, ...keys.map((k) => h('tr', {}, h('th', { scope: 'row' }, term(k)), ...cols.map((y) => h('td', {}, percent(table.get(k)![y], 1)))))),
      h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, L('総数', 'All cats')), ...cols.map((y) => h('td', {}, L(`${totals[y]}匹`, String(totals[y]))))))))));
}

function rare(w: World): { cat: Cat; note: string }[] {
  const names = w.cats.map((c) => coatName(phenotype(c.genotype)));
  const freq = new Map<string, number>();
  for (const n of names) freq.set(n, (freq.get(n) ?? 0) + 1);
  const special = w.cats.filter((c) => karyotype(c.genotype) === 'XXY')
    .map((cat) => ({ cat, note: phenotype(cat.genotype).orange === 'mosaic' ? L('オスの三毛・サビ!', 'Male calico or tortoiseshell!') : L('性染色体が XXY のオス', 'Male with XXY chromosomes') }));
  const odd = w.cats.filter((c) => { const [a, b] = eyesOf(phenotype(c.genotype), c.seed); return a !== b; });
  special.push(...odd.filter((c) => !special.some((s) => s.cat === c)).slice(0, 2).map((cat) => ({ cat, note: L(`オッドアイ(${odd.length}匹だけ)`, `Odd eyes (only ${odd.length})`) })));
  const first = new Set<string>();
  const rest = w.cats.filter((c) => !special.some((s) => s.cat === c)).sort((a, b) => freq.get(names[a.id])! - freq.get(names[b.id])!)
    .filter((c) => { const n = names[c.id]; if (first.has(n)) return false; first.add(n); return true; })
    .map((cat) => ({ cat, note: L(`${names[cat.id]}(${freq.get(names[cat.id])}匹だけ)`, `${names[cat.id]} (only ${freq.get(names[cat.id])})`) }));
  return [...special, ...rest].slice(0, 6);
}

export function generations(w: World): number {
  const depth: number[] = [];
  for (const c of w.cats) depth.push(c.mother === NONE ? 1 : 1 + Math.max(depth[c.mother], depth[c.father]));
  return Math.max(...depth);
}

export function openStats(w: World, onPick: (id: number) => void): void {
  const done = w.day >= END_DAY;
  openDialog(done ? L('20年後の猫まみれ', 'Nekomamire after 20 years') : L(`統計(${dateText(w.day)}目)`, `Stats (${dateText(w.day)})`), (close) => {
    const pick = (id: number) => { close(); onPick(id); };
    const onSelect = (title: string, cats: Cat[]) => openDialog(L(`${title}(${cats.length}匹)`, `${title} (${cats.length})`), (shut) => [catList(w, cats, (id) => { shut(); pick(id); })], 'wide');
    const founders = w.cats.filter((c) => c.mother === NONE).length;
    const males = w.cats.filter((c) => isMale(c.genotype)).length;
    const table = h('div');
    const pairs: Record<string, [Axis, Axis]> = { cs: ['coat', 'sex'], ca: ['coat', 'age'], as: ['age', 'sex'] };
    const show = (v: string) => table.replaceChildren(crossTable(w, ...pairs[v], onSelect));
    show('cs');
    return [
      h('p', { className: 'lead' }, h('b', {}, L(`${w.cats.length}匹`, many(w.cats.length, 'cat'))), L(` 最初の${founders}匹から${w.cats.length - founders}匹が生まれ、${generations(w)}世代になりました。オス${males}匹、メス${w.cats.length - males}匹です。`,
        ` The first ${many(founders, 'cat')} led to ${many(w.cats.length - founders, 'kitten')} over ${many(generations(w), 'generation')}. ${many(males, 'male')} and ${many(w.cats.length - males, 'female')}.`)),
      h('div', { className: 'charts' }, bars(w, 'coat', onSelect), h('div', {}, bars(w, 'sex', onSelect), bars(w, 'age', onSelect))),
      h('p', { className: 'note' }, L('棒や数字を押すと、その猫の一覧を見られます。12歳以上は繁殖を引退しています。', 'Press a bar or a number to list those cats. Cats aged 12 and over no longer breed.')),
      h('section', {}, h('h2', {}, L('組み合わせで見る', 'Compare two groups')), select(L('内訳', 'Show'), [['cs', L('毛色と性別', 'Coat and sex')], ['ca', L('毛色と年齢', 'Coat and age')], ['as', L('年齢と性別', 'Age and sex')]], 'cs', show), table),
      trends(w),
      h('section', {}, h('h2', {}, L('珍しい猫', 'Rare cats')), h('div', { className: 'cats' }, ...rare(w).map((r) => catButton(w, r.cat, pick, r.note)))),
      h('section', {}, h('h2', {}, L('家系図', 'Family tree')), h('p', { className: 'note' }, L('最初の猫から子孫をたどれます。', 'Start from one of the first cats and follow its descendants.')),
        h('div', { className: 'cats' }, ...w.cats.slice(0, founders).map((c) => catButton(w, c, (id) => openTree(w, id, pick)))), button(L('最後に生まれた猫からたどる', 'Start from the youngest cat'), () => openTree(w, w.cats.length - 1, pick))),
    ];
  }, 'wide stats');
}
