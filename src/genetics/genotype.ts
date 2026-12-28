import { Rng } from '../rng';

/*
 * 遺伝子型は 24 ビットの整数で持つ。
 *   0- 9: 片方の常染色体セット(ハプロタイプ)
 *  10-19: もう片方の常染色体セット
 *  20-21: X 染色体の O 座(1 = オレンジ)。オス(XY)は 20 だけを使う
 *  22-23: 性染色体(0 = XX, 1 = XY, 2 = XXY)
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
} as const;
export type Locus = keyof typeof LOCI;
export const LOCUS_NAMES = Object.keys(LOCI) as Locus[];

export type Karyotype = 'XX' | 'XY' | 'XXY';
const KARYO: Karyotype[] = ['XX', 'XY', 'XXY'];
const HAP = 10;

export type AlleleSpec = { sex: Karyotype; O: [number, number] } & Record<Locus, [number, number]>;

export function encode(s: AlleleSpec): number {
  let g = 0;
  for (const l of LOCUS_NAMES) {
    g |= s[l][0] << LOCI[l].shift;
    g |= s[l][1] << (LOCI[l].shift + HAP);
  }
  g |= s.O[0] << 20;
  if (s.sex !== 'XY') g |= s.O[1] << 21;
  return g | (KARYO.indexOf(s.sex) << 22);
}

export function alleles(g: number, locus: Locus): [number, number] {
  const { shift, bits } = LOCI[locus];
  const m = (1 << bits) - 1;
  return [(g >> shift) & m, (g >> (shift + HAP)) & m];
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

/** オスの子が XXY になる確率。三毛・サビのうちオスが約 3 万匹に 1 匹になる */
export const XXY_RATE = 1 / 30000;

export function breed(mother: number, father: number, rng: Rng, xxyRate = XXY_RATE): number {
  if (karyotype(mother) !== 'XX' || karyotype(father) !== 'XY') throw new Error('繁殖できない組み合わせです');
  const autosomes = gamete(mother, rng) | (gamete(father, rng) << HAP);
  const mo = orangeAlleles(mother);
  const fromMother = mo[rng.int(2)];
  const fatherO = orangeAlleles(father)[0];
  if (rng.chance(0.5)) return autosomes | (fromMother << 20) | (fatherO << 21); // メス
  if (rng.chance(xxyRate)) {
    // 余分な X は両親のどちらからも来る
    const x: [number, number] = rng.chance(0.5) ? [fromMother, fatherO] : [mo[0], mo[1]];
    return autosomes | (x[0] << 20) | (x[1] << 21) | (2 << 22);
  }
  return autosomes | (fromMother << 20) | (1 << 22); // オスは母からだけ X を継ぐ
}

/** 最初の猫の「見えない遺伝子」を補うための、おおまかな頻度(概数) */
export const FREQ = {
  O: 0.3, W: 0.02, ws: 0.4, a: 0.65, b: 0.05, bl: 0.02, d: 0.3, Ti: 0.03, mc: 0.2, cs: 0.12, I: 0.12,
};

export function randomGenotype(sex: 'XX' | 'XY', rng: Rng): number {
  const f = FREQ;
  const three = (p2: number, p1: number) => { const r = rng.next(); return r < p2 ? 2 : r < p2 + p1 ? 1 : 0; };
  const two = (p: number) => (rng.chance(p) ? 1 : 0);
  const pair = (fn: () => number): [number, number] => [fn(), fn()];
  return encode({
    sex, O: pair(() => two(f.O)),
    K: pair(() => three(f.W, f.ws)), A: pair(() => two(1 - f.a)), B: pair(() => three(f.bl, f.b)),
    D: pair(() => two(f.d)), Ti: pair(() => two(f.Ti)), Mc: pair(() => two(f.mc)),
    C: pair(() => two(f.cs)), I: pair(() => two(f.I)),
  });
}
