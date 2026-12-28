import { ja, L } from '../i18n';
import { Rng } from '../rng';
import { type AlleleSpec, alleles, isMale, karyotype, orangeAlleles, randomGenotype } from './genotype';

export type Pigment = 'black' | 'blue' | 'chocolate' | 'lilac' | 'cinnamon' | 'fawn';
export type Tabby = 'ticked' | 'mackerel' | 'classic';
export interface Look {
  dominantWhite: boolean;
  pigment: Pigment;
  dilute: boolean;
  /** none = 黒系だけ、full = 茶系だけ、mosaic = サビ・三毛 */
  orange: 'none' | 'full' | 'mosaic';
  /** 黒系の毛に縞が出るか。茶系の毛には常に縞が出る */
  agouti: boolean;
  tabby: Tabby;
  silver: boolean;
  point: boolean;
  /** 白斑の遺伝子の数 */
  white: 0 | 1 | 2;
  /** 虹彩の色素の量 */
  iris: 0 | 1 | 2 | 3 | 4;
  /** 優性の青い目の遺伝子を持つか */
  blueEyed: boolean;
  /** 肌の濃さ */
  tone: 0 | 1 | 2;
}

export function phenotype(g: number): Look {
  const k = alleles(g, 'K');
  const has = (l: 'A' | 'Ti' | 'I') => alleles(g, l).includes(1);
  const both = (l: 'D' | 'Mc' | 'C') => alleles(g, l).every((x) => x === 1);
  const b = Math.min(...alleles(g, 'B')); // B > b > bl
  const dilute = both('D');
  const o = orangeAlleles(g);
  const count = (...l: ('Ia' | 'Ib' | 'Sk')[]) => l.flatMap((x) => alleles(g, x)).filter((x) => x === 1).length;
  return {
    dominantWhite: k.includes(2),
    pigment: (dilute ? ['blue', 'lilac', 'fawn'] : ['black', 'chocolate', 'cinnamon'])[b] as Pigment,
    dilute,
    orange: o.every((x) => x === 1) ? 'full' : o.includes(1) ? 'mosaic' : 'none',
    agouti: has('A'),
    tabby: has('Ti') ? 'ticked' : both('Mc') ? 'classic' : 'mackerel',
    silver: has('I'),
    point: both('C'),
    white: k.filter((x) => x === 1).length as 0 | 1 | 2,
    iris: count('Ia', 'Ib') as Look['iris'],
    blueEyed: alleles(g, 'Eb').includes(1),
    tone: count('Sk') as Look['tone'],
  };
}

/** 統計と開始画面で使う毛色の分類 */
export const CATEGORIES = [
  '黒', '黒白', 'グレー', 'グレー白', 'スモーク', 'チョコ・シナモン系', 'キジトラ', 'キジ白', 'サバトラ', 'サバ白',
  'グレートラ', '茶トラ', '茶白', 'クリーム', '三毛', 'サビ', 'ポイント', '白',
] as const;
export type Category = (typeof CATEGORIES)[number];

export function categoryOf(l: Look): Category {
  if (l.dominantWhite) return '白';
  if (l.point) return 'ポイント';
  if (l.orange === 'mosaic') return l.white ? '三毛' : 'サビ';
  if (l.orange === 'full') return l.dilute ? 'クリーム' : l.white ? '茶白' : '茶トラ';
  if (l.pigment !== 'black' && l.pigment !== 'blue') return 'チョコ・シナモン系';
  if (l.agouti) {
    if (l.silver) return l.white ? 'サバ白' : 'サバトラ';
    if (l.pigment === 'blue') return 'グレートラ';
    return l.white ? 'キジ白' : 'キジトラ';
  }
  if (l.silver) return 'スモーク';
  if (l.pigment === 'blue') return l.white ? 'グレー白' : 'グレー';
  return l.white ? '黒白' : '黒';
}

const PIGMENT_NAMES: Record<Pigment, string> = {
  black: L('黒', 'black'), blue: L('グレー', 'gray'), chocolate: L('チョコ', 'chocolate'),
  lilac: L('ライラック', 'lilac'), cinnamon: L('シナモン', 'cinnamon'), fawn: L('フォーン', 'fawn'),
};
const TABBY_NAMES: Record<Tabby, string> = { ticked: L('ティックド', 'ticked'), mackerel: L('マッカレル', 'mackerel'), classic: L('クラシック', 'classic') };

/** 詳しい毛色名 */
export const coatName = (l: Look): string => (ja ? japaneseName(l) : englishName(l));
function englishName(l: Look): string {
  if (l.dominantWhite) return 'White';
  const shape = l.tabby === 'mackerel' ? '' : `(${TABBY_NAMES[l.tabby]})`;
  const pigment = PIGMENT_NAMES[l.pigment];
  const silver = l.silver && 'silver';
  let words: (string | false)[];
  if (l.point) {
    const base = l.orange === 'full' ? (l.dilute ? 'cream' : 'flame') : l.pigment === 'black' ? 'seal' : l.pigment === 'blue' ? 'blue' : pigment;
    words = [base, l.orange === 'mosaic' && 'tortie', l.agouti && l.orange !== 'full' && 'lynx', silver, 'point'];
  } else if (l.orange === 'full') words = [silver, l.dilute ? 'cream' : 'orange', 'tabby', shape];
  else if (l.orange === 'mosaic') {
    const tone = l.pigment === 'black' ? '' : l.pigment === 'blue' ? 'dilute' : pigment;
    words = [tone, silver, l.agouti && 'tabby', l.white ? 'calico' : 'tortoiseshell', shape];
  } else if (l.agouti) words = [l.pigment !== 'black' ? pigment : !l.silver && 'brown', silver, 'tabby', shape];
  else words = [pigment, l.silver && 'smoke'];
  const name = [...words, ['', 'with some white', 'with lots of white'][l.white]].filter(Boolean).join(' ');
  return name[0].toUpperCase() + name.slice(1);
}
function japaneseName(l: Look): string {
  if (l.dominantWhite) return '白';
  const white = ['', '+白少なめ', '+白多め'][l.white];
  const shape = l.tabby === 'mackerel' ? '' : `(${TABBY_NAMES[l.tabby]})`;
  if (l.point) {
    const base = l.orange === 'full' ? (l.dilute ? 'クリーム' : 'フレーム')
      : (l.pigment === 'black' ? 'シール' : l.pigment === 'blue' ? 'ブルー' : PIGMENT_NAMES[l.pigment]);
    const tortie = l.orange === 'mosaic' ? 'トーティ' : '';
    return `${base}${tortie}${l.agouti && l.orange !== 'full' ? 'リンクス' : ''}${l.silver ? 'シルバー' : ''}ポイント${white}`;
  }
  const silver = l.silver ? 'シルバー' : '';
  if (l.orange === 'full') return `${silver}${l.dilute ? 'クリームトラ' : '茶トラ'}${shape}${white}`;
  if (l.orange === 'mosaic') {
    const tone = { black: '', blue: 'パステル', chocolate: 'チョコ', lilac: 'ライラック', cinnamon: 'シナモン', fawn: 'フォーン' }[l.pigment];
    return `${tone}${silver}${l.agouti ? '縞' : ''}${l.white ? '三毛' : 'サビ'}${shape}${l.white ? ['', '(白少なめ)', '(白多め)'][l.white] : ''}`;
  }
  if (l.agouti) {
    const base = l.pigment === 'black' ? (l.silver ? 'サバトラ' : 'キジトラ') : `${PIGMENT_NAMES[l.pigment]}${silver}トラ`;
    return `${base}${shape}${white}`;
  }
  return `${PIGMENT_NAMES[l.pigment]}${l.silver ? 'スモーク' : ''}${white}`;
}

export function canBreed(g: number): boolean { return karyotype(g) !== 'XXY'; }
/** 繁殖できるオスに三毛・サビはいない */
export function selectable(cat: Category, male: boolean): boolean { return !(male && (cat === '三毛' || cat === 'サビ')); }

/** 開始画面の見本。どの毛色も、ひと目で違いがわかる典型的な姿にする */
export const SAMPLES: Record<Category, Partial<AlleleSpec>> = {
  黒: {}, 黒白: { K: [1, 1] }, グレー: { D: [1, 1] }, グレー白: { D: [1, 1], K: [1, 1] }, スモーク: { I: [1, 0] }, 'チョコ・シナモン系': { B: [1, 1] },
  キジトラ: { A: [1, 0] }, キジ白: { A: [1, 0], K: [1, 1] }, サバトラ: { A: [1, 0], I: [1, 0] }, サバ白: { A: [1, 0], I: [1, 0], K: [1, 1] },
  グレートラ: { A: [1, 0], D: [1, 1] }, 茶トラ: { O: [1, 1] }, 茶白: { O: [1, 1], K: [1, 1] }, クリーム: { O: [1, 1], D: [1, 1] },
  三毛: { O: [1, 0], K: [1, 1] }, サビ: { O: [1, 0] }, ポイント: { C: [1, 1] }, 白: { K: [2, 0] },
};
/** 白い部分のある猫を選べる毛色。ほかの毛色では、見本と違って見えないように白の入らない猫を選ぶ */
const WITH_WHITE: Category[] = ['黒白', 'グレー白', 'キジ白', 'サバ白', '茶白', '三毛', '白'];

/** 指定した毛色になる遺伝子型を、頻度に従って引く。見えない遺伝子もその頻度に従う */
export function genotypeFor(cat: Category, male: boolean, rng: Rng): number {
  if (!selectable(cat, male)) throw new Error(`オスの${cat}は選べません`);
  for (let i = 0; i < 1_000_000; i++) {
    const g = randomGenotype(male ? 'XY' : 'XX', rng);
    const look = phenotype(g);
    if (categoryOf(look) === cat && (!look.white || WITH_WHITE.includes(cat))) return g;
  }
  throw new Error(`${cat}の猫を用意できませんでした`);
}

export function genotypeText(g: number): string {
  const show = (l: Parameters<typeof alleles>[1], names: string[], order: number[]) =>
    alleles(g, l).sort((x, y) => order.indexOf(x) - order.indexOf(y)).map((x) => names[x]).join('/');
  const o = orangeAlleles(g).map((x) => (x ? 'O' : 'o')).sort();
  return [
    `X: ${o.join('/')}${isMale(g) ? '/Y' : ''}`, `KIT: ${show('K', ['w', 'ws', 'W'], [2, 1, 0])}`,
    `A: ${show('A', ['a', 'A'], [1, 0])}`, `B: ${show('B', ['B', 'b', 'bl'], [0, 1, 2])}`,
    `D: ${show('D', ['D', 'd'], [0, 1])}`, `Ti: ${show('Ti', ['+', 'Ti'], [1, 0])}`,
    `Mc: ${show('Mc', ['Mc', 'mc'], [0, 1])}`, `C: ${show('C', ['C', 'cs'], [0, 1])}`, `I: ${show('I', ['i', 'I'], [1, 0])}`,
    `${L('目1', 'Eye1')}: ${show('Ia', ['p', 'P'], [1, 0])}`, `${L('目2', 'Eye2')}: ${show('Ib', ['p', 'P'], [1, 0])}`, `${L('青い目', 'Blue eyes')}: ${show('Eb', ['+', 'Eb'], [1, 0])}`, `${L('肌', 'Skin')}: ${show('Sk', ['s', 'S'], [1, 0])}`,
  ].join('  ');
}
