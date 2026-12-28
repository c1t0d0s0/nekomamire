import { encode, type AlleleSpec, type Karyotype } from '../genetics/genotype';
import { categoryOf, coatName, genotypeText, phenotype, type Pigment } from '../genetics/phenotype';
import { AGES, drawCat, POSE_IDS, POSES, type AgeClass, type PoseId } from '../render/poses';
import { MARKING_NAMES, type EyeColor, type Marking } from '../render/skin';
import { skinFor } from '../render/skins';
import { h, select } from '../ui/dom';

type Spec = Partial<AlleleSpec>;
const make = (s: Spec): number => encode({
  sex: 'XX', O: [0, 0], K: [0, 0], A: [0, 0], B: [0, 0], D: [0, 0], Ti: [0, 0], Mc: [0, 0], C: [0, 0], I: [0, 0], ...s,
});

const PIGMENTS: Record<Pigment, Spec> = {
  black: {}, blue: { D: [1, 1] }, chocolate: { B: [1, 1] }, lilac: { B: [1, 1], D: [1, 1] },
  cinnamon: { B: [2, 2] }, fawn: { B: [2, 2], D: [1, 1] },
};
const SHAPES: Spec[] = [{}, { Mc: [1, 1] }, { Ti: [1, 0] }];
const SILVERS: Spec[] = [{}, { I: [1, 0] }];

/** 見た目が区別できる毛色をすべて並べる。白斑は画面の切り替えで重ねる */
function allCoats(): [string, Spec[]][] {
  const p = Object.values(PIGMENTS);
  const dilutes: Spec[] = [{}, { D: [1, 1] }];
  const agouti: Spec = { A: [1, 0] };
  const mix = (...lists: Spec[][]): Spec[] => lists.reduce((acc, l) => acc.flatMap((a) => l.map((b) => ({ ...a, ...b }))), [{}]);
  const point: Spec = { C: [1, 1] };
  return [
    ['単色・スモーク', mix(p, SILVERS)],
    ['トラ(黒系)', mix([agouti], p, SHAPES, SILVERS)],
    ['茶トラ・クリーム', mix([{ O: [1, 1] }], dilutes, SHAPES, SILVERS)],
    ['サビ・三毛', mix([{ O: [1, 0] }], p, SILVERS)],
    ['縞のあるサビ・三毛', mix([{ O: [1, 0] }, ], [agouti], p, SHAPES, SILVERS)],
    ['ポイント', [
      ...mix([point], p, [{}, agouti]), ...mix([point], dilutes, [{ O: [1, 1] }]), ...mix([point], p, [{ O: [1, 0] }], [{}, agouti]),
    ]],
    ['全身の白', [{ K: [2, 0] }]],
  ];
}

interface View { canvas: HTMLCanvasElement; draw(g: CanvasRenderingContext2D, t: number): void; visible: boolean }

export function mountDebug(app: HTMLElement): void {
  let clock = 0;
  let speed = 1;
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let dirty = true;
  let views: View[] = [];
  let shared = { genotype: make({ O: [1, 0], K: [1, 0] }), seed: 20 };

  const observer = new IntersectionObserver((entries) => {
    for (const e of entries) for (const v of views) if (v.canvas === e.target) v.visible = e.isIntersecting;
    dirty = true;
  }, { rootMargin: '100px' });
  const view = (draw: View['draw'], label: string, tall = true): HTMLCanvasElement => {
    const canvas = h('canvas', { data: tall ? { tall: '1' } : {} });
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    views.push({ canvas, draw, visible: false });
    observer.observe(canvas);
    return canvas;
  };
  const paint = (v: View) => {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const { clientWidth: w, clientHeight: hh } = v.canvas;
    if (!w || !hh) return;
    const [cw, ch] = [Math.round(w * dpr), Math.round(hh * dpr)];
    if (v.canvas.width !== cw || v.canvas.height !== ch) { v.canvas.width = cw; v.canvas.height = ch; }
    const g = v.canvas.getContext('2d')!;
    // 幅 150 × 高さ 120(仕草を見る場面では 142)の範囲が必ず入る倍率
    const tall = v.canvas.dataset.tall ? 142 : 120;
    const k = Math.min(cw / 150, ch / tall);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cw, ch);
    g.setTransform(k, 0, 0, k, cw / 2, ch - 12 * k);
    v.draw(g, clock);
  };
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (playing) clock += dt * speed;
    if (playing || dirty) { dirty = false; for (const v of views) if (v.visible) paint(v); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  addEventListener('resize', () => { dirty = true; });

  const shadow = (g: CanvasRenderingContext2D, w = 40) => {
    g.fillStyle = 'rgba(30,50,50,.13)';
    g.beginPath(); g.ellipse(0, 0, w, 5, 0, 0, 7); g.fill();
  };

  const sheet = h('section', { className: 'sheet' });
  const dialog = h('dialog');
  dialog.addEventListener('close', () => { views = views.filter((v) => v.canvas.closest('dialog') !== dialog); dialog.replaceChildren(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  let tab: 'coats' | 'poses' | 'build' = 'coats';
  let marking: Marking | 'auto' = 'auto';
  const wish = () => (marking === 'auto' ? undefined : marking);
  const markingSelect = (on: () => void) => select<Marking | 'auto'>('白の入り方', [['auto', 'おまかせ'],
    ...(['socks', 'mitted', 'low', 'patched', 'van', 'high'] as const).map((m): [Marking, string] => [m, `${['socks', 'mitted', 'low'].includes(m) ? '少なめ' : '多め'}: ${MARKING_NAMES[m]}`])], marking, (v) => { marking = v; on(); });
  const randomSeed = () => Math.floor(Math.random() * (1 << 24));

  function enlarge(genotype: number, seed: number): void {
    const look = phenotype(genotype);
    let [s, pose] = [seed, 'sit' as PoseId];
    const canvas = view((g, t) => { shadow(g); if (POSES[pose].duo) g.scale(0.75, 0.75); drawCat(g, skinFor(look, s, 'auto', wish()), { pose, t, partner: skinFor(look, s + 1) }); }, coatName(look));
    const reroll = h('button', { type: 'button', onclick: () => { s = randomSeed(); dirty = true; } }, '模様を引き直す');
    const use = h('button', { type: 'button', onclick: () => { shared = { genotype, seed: s }; dialog.close(); show('poses'); } }, 'この毛色で仕草を見る');
    const close = h('button', { type: 'button', onclick: () => dialog.close() }, '閉じる');
    dialog.replaceChildren(h('h2', {}, coatName(look)), canvas, h('div', { className: 'tools' },
      select('仕草', POSE_IDS.map((id) => [id, POSES[id].name]), pose, (v) => { pose = v; dirty = true; }), reroll, use, close));
    dialog.showModal();
  }

  let white: 0 | 1 | 2 = 0;
  function coats(): void {
    let reroll = 0;
    const seeds = (i: number) => 1000 + i * 7919 + reroll;
    const grids = h('div');
    const build = () => {
      views = [];
      observer.disconnect();
      let i = 0;
      grids.replaceChildren(...allCoats().flatMap(([title, specs]) => {
        const cards = specs.map((spec) => {
          const genotype = make({ K: ([[0, 0], [1, 0], [1, 1]] as [number, number][])[white], ...spec });
          const look = phenotype(genotype);
          const seed = seeds(i++);
          const name = coatName(look);
          return h('button', { type: 'button', className: 'card', onclick: () => enlarge(genotype, seed) },
            view((g, t) => { shadow(g, 30); drawCat(g, skinFor(look, seed, 'auto', wish()), { pose: 'walk', t: t + seed % 7 }); }, name, false), h('span', {}, name));
        });
        return [h('h2', {}, `${title}(${cards.length})`), h('div', { className: 'grid' }, ...cards)];
      }));
      dirty = true;
    };
    const whites = (['白斑なし', '白少なめ', '白多め'] as const).map((text, n) => {
      const b = h('button', { type: 'button', onclick: () => { white = n as 0 | 1 | 2; press(); build(); } }, text);
      return b;
    });
    const press = () => whites.forEach((b, n) => b.setAttribute('aria-pressed', String(n === white)));
    press();
    sheet.replaceChildren(h('div', { className: 'tools' }, h('div', { className: 'group' }, ...whites),
      markingSelect(() => {
        // 選んだ柄が出る白の量へ切り替える
        if (marking !== 'auto') white = ['socks', 'mitted', 'low'].includes(marking) ? 1 : 2;
        press(); build();
      }),
      h('button', { type: 'button', onclick: () => { reroll = randomSeed(); build(); } }, '模様の個体差を引き直す')), grids);
    build();
  }

  let age: AgeClass = 'adult';
  let left = false;
  const ageOptions = Object.entries(AGES).map(([k, v]) => [k, v.name]) as [AgeClass, string][];

  function posesTab(): void {
    const partner = make({ A: [1, 0], K: [1, 0] });
    const name = h('p', {}, `毛色: ${coatName(phenotype(shared.genotype))}`);
    const kinds = ['動き', '遊び', 'くつろぎ', '寝姿'] as const;
    sheet.replaceChildren(h('div', { className: 'tools' }, name,
      select('年齢', ageOptions, age, (v) => { age = v; dirty = true; }), markingSelect(() => { dirty = true; }),
      select('向き', [['r', '右'], ['l', '左']], left ? 'l' : 'r', (v) => { left = v === 'l'; dirty = true; })),
    ...kinds.flatMap((kind) => {
      const ids = POSE_IDS.filter((id) => POSES[id].kind === kind);
      return [h('h2', {}, `${kind}(${ids.length})`), h('div', { className: 'grid' }, ...ids.map((id) => h('div', { className: 'card' },
        view((g, t) => {
          shadow(g);
          if (POSES[id].duo) g.scale(0.75, 0.75);
          drawCat(g, skinFor(phenotype(shared.genotype), shared.seed, 'auto', wish()), { pose: id, t, age, left, partner: skinFor(phenotype(partner), 5) });
        }, POSES[id].name), h('span', {}, POSES[id].name))))];
    }));
    sheet.classList.add('poses');
  }

  const built: AlleleSpec = { sex: 'XX', O: [1, 0], K: [1, 0], A: [1, 0], B: [0, 0], D: [0, 1], Ti: [0, 0], Mc: [0, 1], C: [0, 1], I: [0, 0] };
  let eye: EyeColor | 'auto' = 'auto';
  let pose: PoseId = 'sit';
  let seed = 20;
  function buildTab(): void {
    const title = h('h2', { id: 'coat-name' });
    const detail = h('p');
    let genotype = 0;
    const update = () => {
      genotype = encode(built);
      const look = phenotype(genotype);
      title.textContent = coatName(look);
      detail.textContent = `分類: ${categoryOf(look)} / ${genotypeText(genotype)}`;
      shared = { genotype, seed };
      dirty = true;
    };
    const pairs = (names: string[]): [string, string][] => names.flatMap((a, i) => names.slice(i).map((b, j) => [`${i}${i + j}`, `${a}/${b}`] as [string, string]));
    const locus = (label: string, key: Exclude<keyof AlleleSpec, 'sex'>, names: string[]) =>
      select(label, pairs(names), [...built[key]].sort().join(''), (v) => { built[key] = [Number(v[0]), Number(v[1])]; update(); });
    const orange = h('div', { style: 'display:contents' } as unknown as Partial<HTMLDivElement>);
    const orangeSelect = () => {
      const opts: [string, string][] = built.sex === 'XY' ? [['00', 'o/Y'], ['11', 'O/Y']]
        : pairs(['o', 'O']).map(([v, t]) => [v, built.sex === 'XXY' ? `${t}/Y` : t]);
      if (built.sex === 'XY') built.O[1] = built.O[0];
      orange.replaceChildren(select('O(オレンジ)', opts, [...built.O].sort().join(''), (v) => { built.O = [Number(v[0]), Number(v[1])]; update(); }));
    };
    orangeSelect();
    const stage = h('div', { className: 'stage' },
      view((g, t) => {
        shadow(g);
        if (POSES[pose].duo) g.scale(0.75, 0.75);
        drawCat(g, skinFor(phenotype(genotype), seed, eye, wish()), { pose, t, age, left, partner: skinFor(phenotype(make({})), 5) });
      }, '組み立てた猫'), title, detail);
    const form = h('div', { className: 'form' },
      select<Karyotype>('性別', [['XX', 'メス'], ['XY', 'オス'], ['XXY', 'オス(XXY)']], built.sex, (v) => { built.sex = v; orangeSelect(); update(); }),
      orange, locus('KIT(白)', 'K', ['w', 'ws', 'W']), locus('A(縞の有無)', 'A', ['a', 'A']), locus('B(黒の種類)', 'B', ['B', 'b', 'bl']),
      locus('D(希釈)', 'D', ['D', 'd']), locus('Ti(ティックド)', 'Ti', ['+', 'Ti']), locus('Mc(縞の形)', 'Mc', ['Mc', 'mc']),
      locus('C(ポイント)', 'C', ['C', 'cs']), locus('I(シルバー)', 'I', ['i', 'I']),
      markingSelect(() => { dirty = true; }),
      select('仕草', POSE_IDS.map((id) => [id, POSES[id].name]), pose, (v) => { pose = v; dirty = true; }),
      select('年齢', ageOptions, age, (v) => { age = v; dirty = true; }),
      select<EyeColor | 'auto'>('目の色', [['auto', 'おまかせ'], ['gold', '金'], ['green', '緑'], ['copper', '銅'], ['hazel', 'ヘーゼル'], ['blue', '青']], eye, (v) => { eye = v; dirty = true; }),
      select('向き', [['r', '右'], ['l', '左']], left ? 'l' : 'r', (v) => { left = v === 'l'; dirty = true; }),
      h('button', { type: 'button', onclick: () => { seed = randomSeed(); update(); } }, '模様の個体差を引き直す'));
    sheet.replaceChildren(h('div', { className: 'build' }, stage, form));
    update();
  }

  const tabs = ([['coats', '毛色一覧'], ['poses', '仕草一覧'], ['build', '組み立て']] as const).map(([id, text]) =>
    [id, h('button', { type: 'button', onclick: () => show(id) }, text)] as const);
  function show(id: typeof tab): void {
    tab = id;
    views = [];
    observer.disconnect();
    sheet.classList.remove('poses');
    root.dataset.tab = id;
    for (const [k, b] of tabs) b.setAttribute('aria-pressed', String(k === id));
    ({ coats, poses: posesTab, build: buildTab })[id]();
    dirty = true;
  }

  const play = h('button', { type: 'button' });
  const step = h('button', { type: 'button', onclick: () => { clock += 1 / 12; dirty = true; } }, 'コマ送り');
  const setPlaying = (v: boolean) => { playing = v; play.textContent = v ? '一時停止' : '再生'; step.disabled = v; };
  play.onclick = () => setPlaying(!playing);
  setPlaying(playing);
  const out = h('output', {}, '1.0倍');
  const range = h('input', { type: 'range', min: '0.1', max: '3', step: '0.1', value: '1' });
  range.oninput = () => { speed = Number(range.value); out.textContent = `${speed.toFixed(1)}倍`; };

  const root = h('main', { className: 'debug' }, h('h1', {}, '猫まみれ デザイン確認'),
    h('div', { className: 'bar' }, h('div', { className: 'tabs' }, ...tabs.map(([, b]) => b)),
      h('div', { className: 'group' }, play, step)),
    h('div', { className: 'tools' }, h('label', {}, '速さ', range, out),
      select('背景', [['light', '明るい壁'], ['wood', '木の床'], ['dark', '夜']], 'light', (v) => { root.dataset.floor = v; })),
    sheet, dialog);
  app.replaceChildren(root);
  show('coats');
}
