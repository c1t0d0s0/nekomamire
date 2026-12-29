import { L, term } from '../i18n';
import { genotypeText, categoryOf, coatName, phenotype } from '../genetics/phenotype';
import { isMale, karyotype } from '../genetics/genotype';
import { drawCat, type PoseId } from '../render/poses';
import { ageClass } from '../render/scene';
import { EYE_NAMES, EYES, MARKING_NAMES, type Skin } from '../render/skin';
import { skinOfCat } from '../render/skins';
import { ageText } from '../sim/clock';
import { cleanName, NAME_LENGTH, nameOf } from '../sim/names';
import { ageDays, NONE, type Cat, type World } from '../sim/world';
import { button, h, openDialog } from './dom';

export const catName = (c: Cat): string => c.name ?? nameOf(c.seed);
/** 名前を変えるダイアログ。空にするか元の名前を入れると、元の名前に戻る */
export function openRename(c: Cat, onChange: () => void): void {
  const own = nameOf(c.seed);
  const input = h('input', { type: 'text', id: 'cat-name', value: catName(c), placeholder: own, maxLength: NAME_LENGTH, autocomplete: 'off', autofocus: true });
  openDialog(L('名前を変える', 'Rename'), (close) => {
    const rename = (text: string) => {
      const name = cleanName(text);
      const next = name === own ? undefined : name;
      close();
      if (next === c.name) return;
      c.name = next;
      onChange();
    };
    const form = h('form', { className: 'rename', onsubmit: (e) => { e.preventDefault(); rename(input.value); } },
      h('label', { htmlFor: 'cat-name' }, L(`新しい名前(${NAME_LENGTH}文字まで)`, `New name (up to ${NAME_LENGTH} characters)`)), input,
      h('div', { className: 'group' }, h('button', { type: 'submit', className: 'primary' }, L('変える', 'Save')), button(L('やめる', 'Cancel'), close),
        ...(c.name ? [button(L(`元の「${own}」に戻す`, `Change back to ${own}`), () => rename(''), 'quiet')] : [])));
    return [form];
  });
  input.select();
}
export const sexText = (c: Cat): string => term(isMale(c.genotype) ? 'オス' : 'メス');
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
    box.append(...cats.slice(shown, shown + 48).map((c) => catButton(w, c, on, `${term(categoryOf(phenotype(c.genotype)))} ${ageText(ageDays(w, c))}`)));
    shown = Math.min(cats.length, shown + 48);
    more.hidden = shown >= cats.length;
    more.textContent = L(`続きを表示(残り${cats.length - shown}匹)`, `Show more (${cats.length - shown} left)`);
  };
  more.onclick = grow;
  grow();
  return h('div', { className: 'list' }, box, more);
}

function status(w: World, c: Cat): string {
  if (karyotype(c.genotype) === 'XXY') return L('生まれつき繁殖しない(XXY)', 'Sterile from birth (XXY)');
  if (c.neutered) return isMale(c.genotype) ? L('去勢済み', 'Neutered') : L('避妊済み', 'Spayed');
  if (c.due !== NONE) return L('妊娠中', 'Pregnant');
  const days = ageDays(w, c);
  return days < 365 ? L('子猫(繁殖は1歳から)', 'Kitten (can breed from age 1)') : days >= 12 * 365 ? L('高齢のため繁殖しない', 'Too old to breed')
    : isMale(c.genotype) ? L('未去勢', 'Not neutered') : L('未避妊', 'Not spayed');
}

export function catDetails(w: World, c: Cat, on: (id: number) => void, onRename: () => void, ...actions: Node[]): HTMLElement {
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
    h('div', {}, h('h2', {}, catName(c)), h('p', {}, `No.${c.id + 1}`), h('p', {}, `${sexText(c)} ${ageText(ageDays(w, c))}`), h('p', {}, coatName(phenotype(c.genotype))),
      button(L('名前を変える', 'Rename'), () => openRename(c, onRename)), ...actions)),
  h('dl', {}, ...row(L('目の色', 'Eyes'), color(one === two ? EYE_NAMES[one] : L(`${EYE_NAMES[one]}と${EYE_NAMES[two]}(オッドアイ)`, `${EYE_NAMES[one]} and ${EYE_NAMES[two].toLowerCase()} (odd eyes)`), EYES[one][0], EYES[two][0])),
    ...row(L('鼻', 'Nose'), color(skin.noseName, skin.nose)), ...row(L('肉球', 'Paw pads'), color(skin.padName, ...skin.pads.flat())),
    ...(marking === 'none' ? [] : row(L('白の入り方', 'White pattern'), MARKING_NAMES[marking])), ...row(L('避妊・去勢', 'Spayed or neutered'), status(w, c)), ...row(L('両親', 'Parents'), relatives([c.mother, c.father], L('最初の猫なので不明', 'Unknown (one of the first cats)'))),
    ...row(L('カップル', 'Partner'), relatives([c.mate], L('まだいない', 'None yet'))), ...row(L('子', 'Kittens'), relatives(childrenOf(w, c.id).map((x) => x.id), L('いない', 'None'))),
    ...row(L('遺伝子型', 'Genotype'), h('span', { className: 'genes' }, genotypeText(c.genotype)))));
}
