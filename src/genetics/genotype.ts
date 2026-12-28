import { Rng } from '../rng';

/*
 * 遺伝子型は 32 ビットの符号なし整数で持つ。
 *   0- 9: 片方の常染色体セット(ハプロタイプ)
 *  10-19: もう片方の常染色体セット
 *  20-21: X 染色体の O 座(1 = オレンジ)。オス(XY)は 20 だけを使う
 *  22-23: 性染色体(0 = XX, 1 = XY, 2 = XXY)
 *  24-27: 目と肌の遺伝子の片方
 *  28-31: 目と肌の遺伝子のもう片方
 */
export const LOCI = {
  /** KIT 座: 0 = w(白なし) 1 = ws(白斑) 2 = W(優性白) */
  K: { shift: 0, bits: 2 },
  /** アグーチ: 0 = a(単色) 1 = A(縞あり) */
  A: { shift: 2, bits: 1 },
  /** ブラウン: 0 = B(黒) 1 = b(チョコ) 2 = bl(シナモン) */
  B: { shift: 3, bits: 2 },
  /** 希釈: 0 = D 1 = d */
  D: { shift: 5, bits: 1 },
  /** ティックド(縞の座とは別の遺伝子): 1 = Ti */
  Ti: { shift: 6, bits: 1 },
  /** 縞の形: 0 = Mc(マッカレル) 1 = mc(クラシック) */
  Mc: { shift: 7, bits: 1 },
  /** ポイント: 0 = C 1 = cs */
  C: { shift: 8, bits: 1 },
  /** シルバー: 1 = I */
  I: { shift: 9, bits: 1 },
  // ここから下は、多くの遺伝子が関わる性質を少数の座で代表させたもの。記号もこのゲームだけのもの
  /** 虹彩の色素 1、2: 1 の数(0〜4)が多いほど目の色が濃い */
  Ia: { shift: 24, bits: 1 },
  Ib: { shift: 25, bits: 1 },
  /** 毛色によらない優性の青い目: 1 = Eb */
  Eb: { shift: 26, bits: 1 },
  /** 肌の濃さ: 1 の数(0〜2)が多いほど鼻・耳の内側・肉球が濃い */
  Sk: { shift: 27, bits: 1 },
} as const;
export type Locus = keyof typeof LOCI;
export const LOCUS_NAMES = Object.keys(LOCI) as Locus[];

export type Karyotype = 'XX' | 'XY' | 'XXY';
const KARYO: Karyotype[] = ['XX', 'XY', 'XXY'];
/** 対になるもう片方までのビット数 */
const gap = (l: Locus) => (LOCI[l].shift < 24 ? 10 : 4);

export type AlleleSpec = { sex: Karyotype; O: [number, number] } & Record<Locus, [number, number]>;

export function encode(s: AlleleSpec): number {
  let g = 0;
  for (const l of LOCUS_NAMES) {
    g |= s[l][0] << LOCI[l].shift;
    g |= s[l][1] << (LOCI[l].shift + gap(l));
  }
  g |= s.O[0] << 20;
  if (s.sex !== 'XY') g |= s.O[1] << 21;
  return (g | (KARYO.indexOf(s.sex) << 22)) >>> 0;
}
/** 指定した座だけを変えた遺伝子型。ほかは黒一色のメスで、目は金、肌の濃さは中間 */
export const BLANK: AlleleSpec = {
  sex: 'XX', O: [0, 0], K: [0, 0], A: [0, 0], B: [0, 0], D: [0, 0], Ti: [0, 0], Mc: [0, 0], C: [0, 0], I: [0, 0],
  Ia: [1, 0], Ib: [1, 0], Eb: [0, 0], Sk: [1, 0],
};
export const make = (s: Partial<AlleleSpec>): number => encode({ ...BLANK, ...s });

export function alleles(g: number, locus: Locus): [number, number] {
  const { shift, bits } = LOCI[locus];
  const m = (1 << bits) - 1;
  return [(g >> shift) & m, (g >> (shift + gap(locus))) & m];
}
export const karyotype = (g: number): Karyotype => KARYO[(g >> 22) & 3];
export const isMale = (g: number): boolean => ((g >> 22) & 3) !== 0;
export function orangeAlleles(g: number): number[] {
  return karyotype(g) === 'XY' ? [(g >> 20) & 1] : [(g >> 20) & 1, (g >> 21) & 1];
}
export function decode(g: number): AlleleSpec {
  const o = orangeAlleles(g);
  const s = { sex: karyotype(g), O: [o[0], o[1] ?? 0] } as AlleleSpec;
  for (const l of LOCUS_NAMES) s[l] = alleles(g, l);
  return s;
}

/** 減数分裂: 座ごとに独立して、2 つのうち 1 つを渡す */
function gamete(g: number, rng: Rng): number {
  let hap = 0;
  for (const l of LOCUS_NAMES) hap |= alleles(g, l)[rng.int(2)] << LOCI[l].shift;
  return hap;
}

/** 母と父から来た片方ずつを合わせる */
const pair = (m: number, f: number) => m | ((f & 0x3ff) << 10) | ((f >>> 24) << 28);

/** オスの子が XXY になる確率。三毛・サビのうちオスが約 3 万匹に 1 匹になる */
export const XXY_RATE = 1 / 30000;

export function breed(mother: number, father: number, rng: Rng, xxyRate = XXY_RATE): number {
  if (karyotype(mother) !== 'XX' || karyotype(father) !== 'XY') throw new Error('繁殖できない組み合わせです');
  const autosomes = pair(gamete(mother, rng), gamete(father, rng));
  const mo = orangeAlleles(mother);
  const fromMother = mo[rng.int(2)];
  const fatherO = orangeAlleles(father)[0];
  if (rng.chance(0.5)) return (autosomes | (fromMother << 20) | (fatherO << 21)) >>> 0; // メス
  if (rng.chance(xxyRate)) {
    // 余分な X は両親のどちらからも来る
    const x: [number, number] = rng.chance(0.5) ? [fromMother, fatherO] : [mo[0], mo[1]];
    return (autosomes | (x[0] << 20) | (x[1] << 21) | (2 << 22)) >>> 0;
  }
  return (autosomes | (fromMother << 20) | (1 << 22)) >>> 0; // オスは母からだけ X を継ぐ
}

/** 最初の猫の「見えない遺伝子」を補うための、おおまかな頻度(概数) */
export const FREQ = {
  O: 0.3, W: 0.02, ws: 0.4, a: 0.65, b: 0.05, bl: 0.02, d: 0.3, Ti: 0.03, mc: 0.2, cs: 0.12, I: 0.12,
  iris: 0.45, Eb: 0.008, Sk: 0.5,
};

export function randomGenotype(sex: 'XX' | 'XY', rng: Rng): number {
  const f = FREQ;
  const three = (p2: number, p1: number) => { const r = rng.next(); return r < p2 ? 2 : r < p2 + p1 ? 1 : 0; };
  const two = (p: number) => (rng.chance(p) ? 1 : 0);
  const both = (fn: () => number): [number, number] => [fn(), fn()];
  return encode({
    sex, O: both(() => two(f.O)),
    K: both(() => three(f.W, f.ws)), A: both(() => two(1 - f.a)), B: both(() => three(f.bl, f.b)),
    D: both(() => two(f.d)), Ti: both(() => two(f.Ti)), Mc: both(() => two(f.mc)),
    C: both(() => two(f.cs)), I: both(() => two(f.I)),
    Ia: both(() => two(f.iris)), Ib: both(() => two(f.iris)), Eb: both(() => two(f.Eb)), Sk: both(() => two(f.Sk)),
  });
}

/** 目と肌の遺伝子がなかった頃の記録に、それらを補う。親がいれば親から受け継ぐ */
export function addTraits(old: number, rng: Rng, mother?: number, father?: number): number {
  const from = mother === undefined || father === undefined ? randomGenotype('XX', rng) : pair(gamete(mother, rng), gamete(father, rng));
  return ((old & 0xffffff) | (from & 0xff000000)) >>> 0;
}
