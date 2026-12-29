import { L } from '../i18n';
const KANA = `ミケ タマ コタロウ ハナ ソラ モモ レオ ココ ルナ マル チャチャ キナコ アズキ ムギ コムギ ゴマ クロ シロ トラ チビ
ミミ フク ダイズ オモチ ワラビ ダンゴ アンコ ユズ スダチ カボス ミカン リンゴ イチゴ クルミ マロン ココア モカ ラテ プリン クッキー
マカロン シナモン ノリ オカカ シャケ イクラ タラコ コンブ ワカメ シラス サバ アジ ブリ カツオ ニボシ トロ ウニ ホタテ タイ フグ
サクラ ウメ ツバキ スミレ ヒマワリ コスモス モミジ カエデ ユキ ハル ナツ アキ フユ ヒナタ ツキ ホシ ニジ カゼ ナギ シズク
スズ ポン コロ フワ モフ ムク ピノ チロル ニコ ルル ララ リリ ロロ メイ ジジ ベル テン ミント バニラ メロン
カリン ナツメ ビワ アンズ ザクロ スイカ カボチャ ナスビ オクラ ゴボウ レンコン サトイモ ウドン ソバ ヒヤムギ オハギ カリントウ センベイ アラレ キンツバ`;
/** 英語の画面での名前。同じ順に並べ、同じ猫が同じ名前になるようにする */
const ROMAJI = `Mike Tama Kotaro Hana Sora Momo Leo Coco Luna Maru Chacha Kinako Azuki Mugi Komugi Goma Kuro Shiro Tora Chibi
Mimi Fuku Daizu Omochi Warabi Dango Anko Yuzu Sudachi Kabosu Mikan Ringo Ichigo Kurumi Marron Cocoa Mocha Latte Purin Cookie
Macaron Cinnamon Nori Okaka Shake Ikura Tarako Kombu Wakame Shirasu Saba Aji Buri Katsuo Niboshi Toro Uni Hotate Tai Fugu
Sakura Ume Tsubaki Sumire Himawari Cosmos Momiji Kaede Yuki Haru Natsu Aki Fuyu Hinata Tsuki Hoshi Niji Kaze Nagi Shizuku
Suzu Pon Koro Fuwa Mofu Muku Pino Chiroru Nico Lulu Lala Lily Loro Mei Jiji Belle Ten Mint Vanilla Melon
Karin Natsume Biwa Anzu Zakuro Suika Kabocha Nasubi Okura Gobo Renkon Satoimo Udon Soba Hiyamugi Ohagi Karinto Senbei Arare Kintsuba`;
const NAMES = L(KANA, ROMAJI).split(/\s+/);
export const nameOf = (seed: number): string => NAMES[(seed >>> 5) % NAMES.length];

export const NAME_LENGTH = 20;
/** 付けた名前を整える。改行や制御文字は除き、長すぎるぶんは切る。何も残らなければ undefined */
export function cleanName(text: string): string | undefined {
  const s = text.normalize('NFC').replace(/\s+/gu, ' ').replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}]/gu, '').trim();
  return [...s].slice(0, NAME_LENGTH).join('').trim() || undefined;
}
