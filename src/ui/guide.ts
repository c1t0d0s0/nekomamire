import { L } from '../i18n';
import { make, type AlleleSpec } from '../genetics/genotype';
import { coatName, phenotype } from '../genetics/phenotype';
import { EYE_NAMES, IRIS, MARKING_NAMES, type EyeWish, type Marking } from '../render/skin';
import { skinFor } from '../render/skins';
import { portrait } from './cats';
import { h, openDialog } from './dom';

type Spec = Partial<AlleleSpec>;
const look = (s: Spec) => phenotype(make(s));
const TIGER: Spec = { A: [1, 0] };

const PAGES: { title: string; text: string; cats: Spec[]; marks?: Marking[]; eyes?: EyeWish[]; names?: string[]; belly?: boolean }[] = [
  { title: L('茶色と黒(X染色体の O)', 'Orange and black (O, on the X chromosome)'), cats: [{ O: [1, 1] }, {}, { O: [1, 0] }],
    text: L('オレンジの毛は、X染色体にある ARHGAP36 遺伝子の一部、約5,000塩基が欠けることで現れます。2025年に突き止められました。オスはX染色体を1本しか持たず、母猫からだけ受け継ぐため、茶色か黒系のどちらかになります。メスは2本持つので、両方が混ざることがあります。',
      'Orange fur appears when about 5,000 bases are missing near ARHGAP36, a gene on the X chromosome. This was pinned down in 2025. Males have only one X chromosome, inherited from their mother, so they are either orange or black-based. Females have two, so they can show both.') },
  { title: L('三毛とサビ', 'Calico and tortoiseshell'), cats: [{ O: [1, 0], K: [1, 0] }, { O: [1, 0], K: [1, 1] }, { O: [1, 0], D: [1, 1] }],
    text: L('メスの細胞では、2本のX染色体のうち1本が休みます。どちらが休むかは場所によって違うので、茶と黒のまだらになります。白斑が加わると三毛、なければサビです。オスの三毛はX染色体が1本多い場合などにごくまれに生まれ、ほとんどは子を残せません。',
      'In each cell of a female, one of the two X chromosomes is switched off. Which one differs from place to place, so orange and black appear in patches. Add white spotting and you get a calico. Without it, the cat is a tortoiseshell. Male calicos are very rare, for example when a male has an extra X chromosome, and almost all of them are sterile.') },
  { title: L('白い毛(KIT)', 'White fur (KIT)'), cats: [{ K: [1, 0] }, { K: [1, 1] }, { K: [2, 0] }],
    text: L('白斑の遺伝子は、1つだと白が少なめ、2つだと多めになります。同じ場所の「優性の白」は1つあれば全身が白くなり、ほかの色を隠します。隠れた色は子に伝わります。白猫、とくに青い目の猫には、生まれつき耳が聞こえにくい子がいます。',
      'One copy of the white spotting gene gives a little white, and two copies give more. “Dominant white” sits at the same place, and one copy turns the whole cat white and hides every other color. The hidden colors can still pass to kittens. Some white cats, especially those with blue eyes, are born with poor hearing.') },
  { title: L('白の入り方(靴下やブチ)', 'White patterns (socks and patches)'), cats: [{ K: [1, 0] }, { ...TIGER, K: [1, 0] }, { K: [1, 0] }, { K: [1, 1] }, { O: [1, 1], K: [1, 1] }, { K: [1, 1] }],
    marks: ['socks', 'mitted', 'low', 'patched', 'van', 'high'],
    text: L('白斑の遺伝子が同じでも、白の出方は1匹ずつ違います。白が少なめの猫には、足先だけが白い靴下や、胸元も白い子がいます。多めの猫には、白地に斑点が散るブチや、頭としっぽだけに色が残る子がいます。このゲームでは個体差として決めていて、出る割合はおおまかな値です。',
      'Even with the same white spotting genes, every cat shows its white differently. Cats with a little white may have only white socks, or socks and a white chest. Cats with more white may have scattered patches, or color left only on the head and tail. In this game the pattern is an individual trait, and the odds are rough estimates.') },
  { title: L('縞があるかどうか(A)', 'Stripes or no stripes (A)'), cats: [TIGER, {}, { O: [1, 1] }],
    text: L('Aが1つでもあれば縞が出て、aが2つそろうと単色になります。オレンジの毛はこの影響を受けないため、茶色の猫にはいつも縞が見えます。',
      'A single A gives stripes, and two copies of a give a solid coat. Orange fur ignores this gene, so orange cats always show stripes.') },
  { title: L('縞の形(Ti と Mc)', 'Stripe shapes (Ti and Mc)'), cats: [TIGER, { ...TIGER, Mc: [1, 1] }, { ...TIGER, Ti: [1, 0] }],
    text: L('細い縦縞のマッカレルが基本で、mcが2つそろうと渦巻きのクラシックになります。別の遺伝子 Ti があると、体の縞が消えて細かな色の粒に見えるティックドになります。',
      'Mackerel, with its thin vertical stripes, is the basic pattern. Two copies of mc give the swirls of a classic tabby. A separate gene, Ti, clears the stripes from the body and leaves fine flecks of color, called ticked.') },
  { title: L('黒の種類(B)と淡さ(D)', 'Types of black (B) and dilution (D)'), cats: [{ B: [1, 1] }, { B: [2, 2] }, { D: [1, 1] }, { D: [1, 1], O: [1, 1] }],
    text: L('Bの違いで、黒はチョコやシナモンになります。dが2つそろうと色が淡くなり、黒はグレーに、茶はクリームに変わります。',
      'Different versions of B turn black into chocolate or cinnamon. Two copies of d make the color paler: black becomes gray, and orange becomes cream.') },
  { title: L('ポイント(C)', 'Pointed (C)'), cats: [{ C: [1, 1] }, { C: [1, 1], D: [1, 1] }, { C: [1, 1], O: [1, 1] }],
    text: L('csが2つそろうと、体温の低い顔、耳、足先、しっぽだけに色が付きます。目は青くなります。',
      'Two copies of cs put color only on the cooler parts of the body: the face, ears, paws and tail. The eyes turn blue.') },
  { title: L('シルバー(I)', 'Silver (I)'), cats: [{ ...TIGER, I: [1, 0] }, { I: [1, 0] }, { O: [1, 1], I: [1, 0] }],
    text: L('毛の根元が白くなる遺伝子です。キジトラに加わるとサバトラ、黒に加わるとスモークになります。',
      'This gene turns the roots of the fur white. It makes a brown tabby into a silver tabby, and a black cat into a smoke.') },
  { title: L('目の色', 'Eye color'), cats: IRIS.map((_, i) => ({ Ia: [+(i > 0), +(i > 1)], Ib: [+(i > 2), +(i > 3)] })), names: IRIS.map((e) => EYE_NAMES[e]),
    text: L('虹彩の色素が少ないと緑、多いと金や銅になります。実際には多くの遺伝子が関わりますが、このゲームでは2つの遺伝子(目1・目2)にまとめました。濃くする P の数で5段階に分かれ、子は両親の中間に近い色になりやすくなります。',
      'Little pigment in the iris gives green eyes, and a lot gives gold or copper. Many genes are involved in real cats, but this game sums them up in two (Eye1 and Eye2). The number of P copies, which darken the eyes, gives five levels, and kittens tend to land between their parents.') },
  { title: L('青い目とオッドアイ', 'Blue eyes and odd eyes'), cats: [{ K: [2, 0] }, { K: [1, 1] }, { Eb: [1, 0] }], eyes: ['odd', 'odd', 'odd'], names: [L('全身が白い猫', 'All-white cat'), L('白多めの猫', 'Cat with lots of white'), L('青い目の遺伝子(Eb)', 'Blue eye gene (Eb)')],
    text: L('片目だけが青いオッドアイは、色素を作る細胞が片方の目に届かなかったときに現れます。全身が白い猫に多く、白斑の多い猫にもまれにいます。毛色に関係なく目を青くする優性の遺伝子も見つかっていて、このゲームでは Eb としてごくまれに登場します。なりやすさは子に伝わりますが、オッドアイになるかどうかは1匹ごとに違います。',
      'Odd eyes, with only one blue eye, appear when pigment-making cells never reach one of the eyes. They are most common in all-white cats and appear now and then in cats with a lot of white. Dominant genes that turn the eyes blue whatever the coat color have also been found, and they appear very rarely in this game as Eb. The tendency passes to kittens, but whether a cat ends up with odd eyes differs for each one.') },
  { title: L('鼻・耳の内側・肉球の色', 'Nose, inner ears and paw pads'), cats: [{}, { D: [1, 1] }, { B: [1, 1] }, { O: [1, 1] }, { O: [1, 0] }, { K: [1, 1] }], names: [L('黒', 'Black'), L('グレー', 'Gray'), L('チョコ', 'Chocolate'), L('茶トラ', 'Orange tabby'), L('サビ', 'Tortoiseshell'), L('白多め', 'Lots of white')], belly: true,
    text: L('肌の色は毛色の遺伝子とつながっています。黒猫の肉球は黒っぽく、グレーの猫は灰色、茶トラや足の白い猫はピンクです。サビ猫ではピンクと黒が混ざります。縞のある黒系の猫の鼻は、れんが色になります。濃さの個人差は、このゲームでは「肌」の遺伝子1つで表し、S が多いほど濃くなります。',
      'Skin color is tied to the coat genes. Black cats have blackish paw pads, gray cats have gray ones, and orange cats and cats with white feet have pink ones. Tortoiseshells mix pink and black. Black-based cats with stripes have a brick red nose. In this game one gene, Skin, stands for how dark the skin is, and more copies of S make it darker.') },
];

export function openGuide(): void {
  openDialog(L('毛色図鑑', 'Coat guide'), () => PAGES.map((p) => h('article', {}, h('h2', {}, p.title), h('div', { className: 'samples' }, ...p.cats.map((s, i) => {
    const l = look(s);
    return h('figure', {}, portrait(skinFor(l, 1234, p.eyes?.[i] ?? 'auto', p.marks?.[i]), p.belly ? { w: 116, h: 86, pose: 'hesoten' } : { w: 92, h: 86 }), h('figcaption', {}, p.names?.[i] ?? (p.marks ? MARKING_NAMES[p.marks[i]] : coatName(l))));
  })), h('p', {}, p.text))), 'wide guide');
}
