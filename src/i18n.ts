import type { Category } from './genetics/phenotype';
import type { PoseKind } from './render/poses';
import type { Theme } from './sim/mansion';
import type { AGE_BANDS, SEXES } from './sim/stats';

/** 日本語で表示するか。ブラウザの言語は index.html で調べ、html の lang に入れてある */
export const ja = typeof document === 'undefined' || document.documentElement.lang !== 'en';
/** 今の言語の文を選ぶ */
export const L = <T>(japanese: T, english: T): T => (ja ? japanese : english);
/** 英語の数と名詞。1 のときだけ単数形にする */
export const many = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** 分類の名前。プログラムの中では日本語のまま扱い、見せるときだけ言い換える */
export type Term = Category | Theme | PoseKind | (typeof AGE_BANDS)[number] | (typeof SEXES)[number];
const TERMS: Record<Term, string> = {
  黒: 'Black', 黒白: 'Black & white', グレー: 'Gray', グレー白: 'Gray & white', スモーク: 'Smoke', 'チョコ・シナモン系': 'Chocolate & cinnamon',
  キジトラ: 'Brown tabby', キジ白: 'Brown tabby & white', サバトラ: 'Silver tabby', サバ白: 'Silver tabby & white', グレートラ: 'Gray tabby',
  茶トラ: 'Orange tabby', 茶白: 'Orange & white', クリーム: 'Cream', 三毛: 'Calico', サビ: 'Tortoiseshell', ポイント: 'Pointed', 白: 'White',
  オス: 'Male', メス: 'Female',
  '1歳未満': 'Under 1', '1〜4歳': '1–4 years', '5〜11歳': '5–11 years', '12〜15歳': '12–15 years', '16歳以上': '16 and over',
  居間: 'Living room', 和室: 'Tatami room', ひだまり: 'Sunroom', 遊び部屋: 'Playroom', 図書室: 'Library', 寝室: 'Bedroom',
  動き: 'Moving', 遊び: 'Playing', くつろぎ: 'Relaxing', 寝姿: 'Sleeping',
};
export const term = (id: string): string => (ja ? id : TERMS[id as Term]);
