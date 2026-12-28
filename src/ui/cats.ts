import { genotypeText, categoryOf, coatName, phenotype } from '../genetics/phenotype';
import { isMale, karyotype } from '../genetics/genotype';
import { drawCat, type PoseId } from '../render/poses';
import { ageClass } from '../render/scene';
import { EYE_NAMES, EYES, MARKING_NAMES, type Skin } from '../render/skin';
import { skinOfCat } from '../render/skins';
import { ageText } from '../sim/clock';
import { nameOf } from '../sim/names';
import { ageDays, NONE, type Cat, type World } from '../sim/world';
import { h } from './dom';

export const catName = (c: Cat): string => nameOf(c.seed);
export const sexText = (c: Cat): string => (isMale(c.genotype) ? 'オス' : 'メス');
export const childrenOf = (w: World, id: number): Cat[] => w.cats.filter((c) => c.mother === id || c.father === id);

/** 動かない小さな絵 */
export function portrait(skin: Skin, o: { pose?: PoseId; age?: 'kitten' | 'adult' | 'senior'; w?: number; h?: number } = {}): HTMLCanvasElement {
  const [w, hh] = [o.w ?? 64, o.h ?? 60];
  const dpr = Math.min(2, devicePixelRatio || 1);
  const c = h('canvas', { width: w * dpr, height: hh * dpr, className: 'portrait' });
  c.style.width = `${w}px`;
  c.style.height = `${hh}px`;
  c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d')!;
  const k = (hh * dpr) / 98 / (o.age === 'kitten' ? 0.78 : 1);
  g.setTransform(k, 0, 0, k, (w * dpr) / 2 + 3 * k, hh * dpr - 5 * k);
  drawCat(g, skin, { pose: o.pose ?? 'sit', t: 0.4, age: o.age });
  return c;
}
export const catPortrait = (w: World, c: Cat, width = 64, height = 60): HTMLCanvasElement =>
  portrait(skinOfCat(c), { age: ageClass(ageDays(w, c)), w: width, h: height });

export function catButton(w: World, c: Cat, on: (id: number) => void, note = ''): HTMLButtonElement {
  return h('button', { type: 'button', className: 'cat', onclick: () => on(c.id) }, catPortrait(w, c, 48, 46),
    h('span', {}, h('b', {}, catName(c)), h('small', {}, note || `${sexText(c)} ${ageText(ageDays(w, c))}`)));
}

/** 多いときは少しずつ増やして見せる一覧 */
export function catList(w: World, cats: Cat[], on: (id: number) => void): HTMLElement {
  const box = h('div', { className: 'cats' });
  const more = h('button', { type: 'button' });
  let shown = 0;
  const grow = () => {
    box.append(...cats.slice(shown, shown + 48).map((c) => catButton(w, c, on, `${categoryOf(phenotype(c.genotype))} ${ageText(ageDays(w, c))}`)));
    shown = Math.min(cats.length, shown + 48);
    more.hidden = shown >= cats.length;
    more.textContent = `続きを表示(残り${cats.length - shown}匹)`;
  };
  more.onclick = grow;
  grow();
  return h('div', { className: 'list' }, box, more);
}

function status(w: World, c: Cat): string {
  if (karyotype(c.genotype) === 'XXY') return '生まれつき繁殖しない(XXY)';
  if (c.neutered) return isMale(c.genotype) ? '去勢済み' : '避妊済み';
  if (c.due !== NONE) return '妊娠中';
  const days = ageDays(w, c);
  return days < 365 ? '子猫(繁殖は1歳から)' : days >= 12 * 365 ? '高齢のため繁殖しない' : '未避妊・未去勢'.split('・')[isMale(c.genotype) ? 1 : 0];
}

export function catDetails(w: World, c: Cat, on: (id: number) => void): HTMLElement {
  const row = (k: string, v: Node | string) => [h('dt', {}, k), h('dd', {}, v)];
  const relatives = (list: number[], none: string) => {
    const cats = list.filter((i) => i !== NONE).map((i) => w.cats[i]);
    if (!cats.length) return none;
    const chips = h('div', { className: 'chips' }, ...cats.map((x) => h('button', { type: 'button', onclick: () => on(x.id) }, catName(x))));
    return chips;
  };
  const skin = skinOfCat(c);
  const { marking, eyes: [one, two] } = skin;
  const color = (text: string, ...colors: string[]) => h('span', { className: 'color' }, ...[...new Set(colors)].map((x) => {
    const dot = h('i', { className: 'swatch' });
    dot.style.background = x;
    return dot;
  }), text);
  return h('div', {}, h('div', { className: 'who' }, catPortrait(w, c, 112, 104),
    h('div', {}, h('h2', {}, catName(c)), h('p', {}, `No.${c.id + 1}`), h('p', {}, `${sexText(c)} ${ageText(ageDays(w, c))}`), h('p', {}, coatName(phenotype(c.genotype))))),
  h('dl', {}, ...row('目の色', color(one === two ? EYE_NAMES[one] : `${EYE_NAMES[one]}と${EYE_NAMES[two]}(オッドアイ)`, EYES[one][0], EYES[two][0])),
    ...row('鼻', color(skin.noseName, skin.nose)), ...row('肉球', color(skin.padName, ...skin.pads.flat())),
    ...(marking === 'none' ? [] : row('白の入り方', MARKING_NAMES[marking])), ...row('避妊・去勢', status(w, c)), ...row('両親', relatives([c.mother, c.father], '最初の猫なので不明')),
    ...row('カップル', relatives([c.mate], 'まだいない')), ...row('子', relatives(childrenOf(w, c.id).map((x) => x.id), 'いない')),
    ...row('遺伝子型', h('span', { className: 'genes' }, genotypeText(c.genotype)))));
}
