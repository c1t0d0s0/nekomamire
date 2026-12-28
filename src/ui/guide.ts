import { encode, type AlleleSpec } from '../genetics/genotype';
import { coatName, phenotype } from '../genetics/phenotype';
import { MARKING_NAMES, type Marking } from '../render/skin';
import { skinFor } from '../render/skins';
import { portrait } from './cats';
import { h, openDialog } from './dom';

type Spec = Partial<AlleleSpec>;
const look = (s: Spec) => phenotype(encode({ sex: 'XX', O: [0, 0], K: [0, 0], A: [0, 0], B: [0, 0], D: [0, 0], Ti: [0, 0], Mc: [0, 0], C: [0, 0], I: [0, 0], ...s }));
const TIGER: Spec = { A: [1, 0] };

const PAGES: { title: string; text: string; cats: Spec[]; marks?: Marking[] }[] = [
  { title: '茶色と黒(X染色体の O)', cats: [{ O: [1, 1] }, {}, { O: [1, 0] }],
    text: 'オレンジの毛は、X染色体にある ARHGAP36 遺伝子の一部、約5,000塩基が欠けることで現れます。2025年に突き止められました。オスはX染色体を1本しか持たず、母猫からだけ受け継ぐため、茶色か黒系のどちらかになります。メスは2本持つので、両方が混ざることがあります。' },
  { title: '三毛とサビ', cats: [{ O: [1, 0], K: [1, 0] }, { O: [1, 0], K: [1, 1] }, { O: [1, 0], D: [1, 1] }],
    text: 'メスの細胞では、2本のX染色体のうち1本が休みます。どちらが休むかは場所によって違うので、茶と黒のまだらになります。白斑が加わると三毛、なければサビです。オスの三毛はX染色体が1本多い場合などにごくまれに生まれ、ほとんどは子を残せません。' },
  { title: '白い毛(KIT)', cats: [{ K: [1, 0] }, { K: [1, 1] }, { K: [2, 0] }],
    text: '白斑の遺伝子は、1つだと白が少なめ、2つだと多めになります。同じ場所の「優性の白」は1つあれば全身が白くなり、ほかの色を隠します。隠れた色は子に伝わります。白猫、とくに青い目の猫には、生まれつき耳が聞こえにくい子がいます。' },
  { title: '白の入り方(靴下やブチ)', cats: [{ K: [1, 0] }, { ...TIGER, K: [1, 0] }, { K: [1, 0] }, { K: [1, 1] }, { O: [1, 1], K: [1, 1] }, { K: [1, 1] }],
    marks: ['socks', 'mitted', 'low', 'patched', 'van', 'high'],
    text: '白斑の遺伝子が同じでも、白の出方は1匹ずつ違います。白が少なめの猫には、足先だけが白い靴下や、胸元も白い子がいます。多めの猫には、白地に斑点が散るブチや、頭としっぽだけに色が残る子がいます。このゲームでは個体差として決めていて、出る割合はおおまかな値です。' },
  { title: '縞があるかどうか(A)', cats: [TIGER, {}, { O: [1, 1] }],
    text: 'Aが1つでもあれば縞が出て、aが2つそろうと単色になります。オレンジの毛はこの影響を受けないため、茶色の猫にはいつも縞が見えます。' },
  { title: '縞の形(Ti と Mc)', cats: [TIGER, { ...TIGER, Mc: [1, 1] }, { ...TIGER, Ti: [1, 0] }],
    text: '細い縦縞のマッカレルが基本で、mcが2つそろうと渦巻きのクラシックになります。別の遺伝子 Ti があると、体の縞が消えて細かな色の粒に見えるティックドになります。' },
  { title: '黒の種類(B)と淡さ(D)', cats: [{ B: [1, 1] }, { B: [2, 2] }, { D: [1, 1] }, { D: [1, 1], O: [1, 1] }],
    text: 'Bの違いで、黒はチョコやシナモンになります。dが2つそろうと色が淡くなり、黒はグレーに、茶はクリームに変わります。' },
  { title: 'ポイント(C)', cats: [{ C: [1, 1] }, { C: [1, 1], D: [1, 1] }, { C: [1, 1], O: [1, 1] }],
    text: 'csが2つそろうと、体温の低い顔、耳、足先、しっぽだけに色が付きます。目は青くなります。' },
  { title: 'シルバー(I)', cats: [{ ...TIGER, I: [1, 0] }, { I: [1, 0] }, { O: [1, 1], I: [1, 0] }],
    text: '毛の根元が白くなる遺伝子です。キジトラに加わるとサバトラ、黒に加わるとスモークになります。' },
];

export function openGuide(): void {
  openDialog('毛色図鑑', () => PAGES.map((p) => h('article', {}, h('h2', {}, p.title), h('div', { className: 'samples' }, ...p.cats.map((s, i) => {
    const l = look(s);
    return h('figure', {}, portrait(skinFor(l, 1234, 'auto', p.marks?.[i]), { w: 92, h: 86 }), h('figcaption', {}, p.marks ? MARKING_NAMES[p.marks[i]] : coatName(l)));
  })), h('p', {}, p.text))), 'wide guide');
}
