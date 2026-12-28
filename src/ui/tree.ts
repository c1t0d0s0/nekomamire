import { L, many } from '../i18n';
import { coatName, phenotype } from '../genetics/phenotype';
import { ageText } from '../sim/clock';
import { ageDays, type World } from '../sim/world';
import { catName, catPortrait, sexText } from './cats';
import { button, h, openDialog } from './dom';
import { CARD_H, CARD_W, descendants, layoutTree, litters, type Item, type Layout } from './tree-layout';

const ZOOMS = [0.35, 0.5, 0.7, 1, 1.3];
const MARGIN = 160; // 画面の外側にも少し用意しておく
const KEEP = 240; // 残しておく絵の数

/** 家系図。猫が何千匹いてもよいように、見えている範囲の猫と線だけを置く */
export function openTree(w: World, start: number, onPick?: (id: number) => void): void {
  let focus = start;
  let open = new Set<number>();
  let up = new Set<string>();
  let all = false;
  let zoom = 3;
  let kids = litters(w);
  let plan: Layout;
  let offset = { x: 0, y: 0 };
  const elements = new Map<string, HTMLButtonElement>();
  const pictures = new Map<string, HTMLCanvasElement>();

  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const [lines, hearts] = ['lines', 'hearts'].map((name) => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('class', name);
    svg.append(p);
    return p;
  });
  const layer = h('div', { className: 'layer' });
  layer.append(svg);
  const sizer = h('div', { className: 'sizer' }, layer);
  const view = h('div', { className: 'forest' }, sizer);
  view.setAttribute('role', 'group');
  view.setAttribute('aria-label', L('家系図のツリー', 'Family tree view'));
  const who = h('p', { className: 'focus' });
  const expand = button('', () => { all = !all; defaults(); relayout(`c${focus}`); });
  const [minus, plus] = [button('−', () => setZoom(zoom - 1)), button('+', () => setZoom(zoom + 1))];
  minus.setAttribute('aria-label', L('縮小', 'Zoom out'));
  plus.setAttribute('aria-label', L('拡大', 'Zoom in'));
  const bar = h('div', { className: 'group' }, ...(onPick ? [button(L('この猫を見る', 'View cat'), () => { d.close(); onPick(focus); }, 'primary')] : []), expand, minus, plus);

  function defaults(): void {
    open = new Set([focus, ...(all ? descendants(kids, focus) : [])]);
    up = new Set(['m', 'f']);
  }
  const find = (key: string) => plan.items.find((i) => i.key === key);
  function center(key: string): void {
    const i = find(key)!;
    // カップルは2匹の真ん中を中央にする
    const x = find(key.replace('c', 'm')) ? i.x + CARD_W + 13 : i.x + CARD_W / 2;
    view.scrollTo(offset.x + x * ZOOMS[zoom] - view.clientWidth / 2, offset.y + (i.y + CARD_H / 2) * ZOOMS[zoom] - view.clientHeight / 2);
  }
  function resize(): void {
    const z = ZOOMS[zoom];
    const [tw, th] = [plan.width * z, plan.height * z];
    offset = { x: Math.max(0, (view.clientWidth - tw) / 2), y: Math.max(0, (view.clientHeight - th) / 2) };
    sizer.style.width = `${Math.max(tw, view.clientWidth)}px`;
    sizer.style.height = `${Math.max(th, view.clientHeight)}px`;
    layer.style.transform = `translate(${offset.x}px, ${offset.y}px) scale(${z})`;
    minus.disabled = zoom === 0;
    plus.disabled = zoom === ZOOMS.length - 1;
  }
  /** 並べ直す。keep の猫は画面の同じ位置に残す */
  function relayout(keep?: string): void {
    const at = (i: Item | undefined) => i && { x: offset.x + i.x * ZOOMS[zoom], y: offset.y + i.y * ZOOMS[zoom] };
    const old = keep && plan ? at(find(keep)) : undefined;
    const scroll = { x: view.scrollLeft, y: view.scrollTop };
    plan = layoutTree(w, kids, focus, open, up);
    resize();
    const now = keep ? at(find(keep)) : undefined;
    if (old && now) view.scrollTo(scroll.x + now.x - old.x, scroll.y + now.y - old.y);
    const c = w.cats[focus];
    who.replaceChildren(h('b', {}, catName(c)), ` ${[sexText(c), ageText(ageDays(w, c)), coatName(phenotype(c.genotype))].join(L(' ', ', '))}${L(' ', ', ')}${L(`子孫${descendants(kids, focus).size}匹`, many(descendants(kids, focus).size, 'descendant'))}`);
    expand.textContent = all ? L('最初の表示に戻す', 'Collapse') : L('子孫をすべて開く', 'Show all');
    expand.disabled = !kids.has(focus);
    render(true);
  }
  function setFocus(id: number): void {
    focus = id;
    all = false;
    kids = litters(w); // 開いている間に生まれた子も入れる
    defaults();
    relayout();
    center(`c${id}`);
    render();
    elements.get(`c${id}`)?.focus({ preventScroll: true });
  }
  function setZoom(next: number): void {
    const from = ZOOMS[zoom];
    const mid = { x: (view.scrollLeft + view.clientWidth / 2 - offset.x) / from, y: (view.scrollTop + view.clientHeight / 2 - offset.y) / from };
    zoom = Math.max(0, Math.min(ZOOMS.length - 1, next));
    resize();
    view.scrollTo(offset.x + mid.x * ZOOMS[zoom] - view.clientWidth / 2, offset.y + mid.y * ZOOMS[zoom] - view.clientHeight / 2);
    render();
  }

  function toggle(i: Item): void {
    if (i.kind === 'parents') {
      up.add(i.path!);
      relayout(`a${i.path}`);
    } else if (i.elsewhere !== undefined) {
      center(`c${i.elsewhere}`);
      render();
      elements.get(`c${i.elsewhere}`)?.focus({ preventScroll: true });
    } else {
      if (i.open) {
        // 同じ子がもう片方の親の枝に出てこないよう、両親とも閉じる
        const k = w.cats[kids.get(i.id)![0]];
        open.delete(k.mother);
        open.delete(k.father);
      } else open.add(i.id);
      relayout(`c${i.id}`);
    }
  }
  function fill(e: HTMLButtonElement, i: Item): void {
    e.style.transform = `translate(${i.x}px, ${i.y}px)`;
    e.style.width = `${i.w}px`;
    e.style.height = `${i.h}px`;
    e.className = i.kind === 'kids' || i.kind === 'parents' ? 'twig' : `kin ${i.kind}`;
    if (i.kind === 'parents') {
      e.textContent = L('両親を開く', 'Show parents');
      e.onclick = () => toggle(i);
    } else if (i.kind === 'kids') {
      e.textContent = i.elsewhere !== undefined ? L('子は別の枝に', 'Other branch') : `${L(`子${i.count}匹`, many(i.count!, 'kitten'))} ${i.open ? '−' : '+'}`;
      e.setAttribute('aria-label', `${catName(w.cats[i.id])}${L('の', ': ')}${e.textContent.replace(/ .$/, '')}`);
      if (i.elsewhere === undefined) e.setAttribute('aria-expanded', String(i.open)); else e.removeAttribute('aria-expanded');
      e.onclick = () => toggle(i);
    } else {
      const c = w.cats[i.id];
      const age = ageText(ageDays(w, c));
      e.replaceChildren(h('span', { className: 'face' }), h('b', {}, catName(c)), h('small', {}, `${sexText(c)} ${age}`));
      e.title = coatName(phenotype(c.genotype));
      if (i.kind === 'self') e.setAttribute('aria-current', 'true'); else e.removeAttribute('aria-current');
      e.onclick = () => setFocus(i.id);
    }
  }

  let waiting: Item[] = [];
  let drawing = 0;
  function paint(): void {
    drawing = 0;
    const until = performance.now() + 10;
    while (waiting.length && performance.now() < until) {
      const i = waiting.shift()!;
      const face = elements.get(i.key)?.querySelector('.face');
      if (!face) continue;
      const key = `${i.key}/${i.id}`;
      const picture = pictures.get(key) ?? catPortrait(w, w.cats[i.id], 84, 78);
      pictures.delete(key);
      pictures.set(key, picture);
      if (pictures.size > KEEP) pictures.delete(pictures.keys().next().value!);
      face.replaceChildren(picture);
    }
    if (waiting.length && d.open) drawing = requestAnimationFrame(paint);
  }
  function render(refill = false): void {
    const z = ZOOMS[zoom];
    const [l, t] = [(view.scrollLeft - offset.x) / z - MARGIN, (view.scrollTop - offset.y) / z - MARGIN];
    const [r, b] = [l + view.clientWidth / z + MARGIN * 2, t + view.clientHeight / z + MARGIN * 2];
    const visible = plan.items.filter((i) => i.x < r && i.x + i.w > l && i.y < b && i.y + i.h > t);
    const keys = new Set(visible.map((i) => i.key));
    for (const [key, e] of elements) {
      if (keys.has(key)) continue;
      // 操作中のボタンは、画面の外へ出ても残す
      const kept = e === document.activeElement ? find(key) : undefined;
      if (kept) { if (refill) fill(e, kept); continue; }
      e.remove();
      elements.delete(key);
    }
    let last: Element = svg;
    for (const i of visible) {
      let e = elements.get(i.key);
      if (!e || refill) {
        e ??= h('button', { type: 'button' });
        elements.set(i.key, e);
        fill(e, i);
      }
      // 上から下、左から右の順にタブ移動できるように並べる
      if (!e.isConnected) last.after(e);
      last = e;
    }
    let path = '';
    let marks = '';
    for (const f of plan.families) {
      const mid = (f.x1 + f.x2) / 2;
      if (f.y > b || f.busY + 16 < t) continue;
      const reach = f.kids.reduce((a, k) => [Math.min(a[0], k), Math.max(a[1], k)], [mid, mid]);
      if (Math.max(f.x2, reach[1]) < l || Math.min(f.x1, reach[0]) > r) continue;
      path += `M${f.x1} ${f.y}H${f.x2}`;
      if (f.kids.length) path += `M${mid} ${f.y}V${f.busY}M${Math.max(l, reach[0])} ${f.busY}H${Math.min(r, reach[1])}`;
      for (const k of f.kids) if (k > l && k < r) path += `M${k} ${f.busY}v16`;
      marks += `M${mid} ${f.y + 8}c-14 -9 -8 -18 0 -11c8 -7 14 2 0 11z`;
    }
    lines.setAttribute('d', path);
    hearts.setAttribute('d', marks);
    waiting = visible.filter((i) => elements.get(i.key)!.querySelector('.face:empty'));
    if (waiting.length && !drawing) drawing = requestAnimationFrame(paint);
  }

  // マウスでは、つかんで動かせる(指は普通のスクロール)
  let grab: { x: number; y: number; left: number; top: number; moved: boolean } | undefined;
  view.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button === 0 && e.offsetX >= 0) grab = { x: e.clientX, y: e.clientY, left: view.scrollLeft, top: view.scrollTop, moved: false };
  });
  view.addEventListener('pointermove', (e) => {
    if (!grab) return;
    if (!(e.buttons & 1)) { grab = undefined; return; }
    const [dx, dy] = [e.clientX - grab.x, e.clientY - grab.y];
    if (!grab.moved && Math.hypot(dx, dy) < 5) return;
    if (!grab.moved) { grab.moved = true; view.setPointerCapture(e.pointerId); view.classList.add('grab'); }
    view.scrollTo(grab.left - dx, grab.top - dy);
  });
  const release = () => { grab = undefined; view.classList.remove('grab'); };
  view.addEventListener('pointerup', release);
  view.addEventListener('pointercancel', release);
  let queued = 0;
  view.addEventListener('scroll', () => { queued ||= requestAnimationFrame(() => { queued = 0; render(); }); }, { passive: true });

  const d: HTMLDialogElement = openDialog(L('家系図', 'Family tree'), () => [
    h('div', { className: 'tools' }, who, bar), view,
    h('p', { className: 'note' }, L('猫を押すと、その猫が中心になります。', 'Press a cat to put it at the center.')),
  ], 'family');
  const watch = new ResizeObserver(() => { resize(); render(); });
  watch.observe(view);
  d.addEventListener('close', () => { watch.disconnect(); cancelAnimationFrame(drawing); });
  setFocus(start);
}
