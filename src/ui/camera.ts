import { L } from '../i18n';
import { areaAt, photoName, photoSize, ZOOMS, type Area, type Shape } from '../render/frame';
import type { Scene } from '../render/scene';
import { button, download, h, openDialog } from './dom';

/** スマホやタブレットか。写真アプリへ渡せるように、ダウンロードではなく共有メニューを使う */
const mobile = (): boolean => matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod/.test(navigator.userAgent)
  || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); // iPad は Mac と名乗る

/** 撮った写真を見せて、保存するか撮り直す */
function review(file: File, alt: string, [w, hh]: [number, number]): void {
  const url = URL.createObjectURL(file);
  const phone = mobile();
  const share = phone && Boolean(navigator.canShare?.({ files: [file] }));
  const hold = L('保存できないときは、写真を長押しすると保存できます。', "If it doesn't save, touch and hold the photo to save it.");
  const state = h('p', { className: 'note' }, share ? L('保存先は共有メニューで選びます。iPhoneとiPadでは「画像を保存」を選ぶと「写真」に入ります。', 'Choose where to save it from the share menu. On iPhone and iPad, “Save Image” adds it to Photos.') : phone ? hold : '');
  state.setAttribute('role', 'status');
  const fall = () => {
    download(file.name, file);
    state.textContent = `${L('ダウンロードをはじめました。', 'Download started.')}${phone ? L('', ' ') + hold : ''}`;
  };
  const save = async () => {
    if (!share) { fall(); return; }
    try {
      await navigator.share({ files: [file] });
      state.textContent = L('選んだアプリに渡しました。', 'Sent to the app you chose.');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') fall(); // 選ばずに閉じただけなら、何もしない
    }
  };
  const d = openDialog(L('撮れた写真', 'Your photo'), (close) => [h('img', { src: url, alt, width: w, height: hh }), state,
    h('div', { className: 'group' }, Object.assign(button(L('保存する', 'Save'), () => void save(), 'primary'), { autofocus: true }), button(L('撮り直す', 'Retake'), close))], 'photo');
  d.addEventListener('close', () => setTimeout(() => URL.revokeObjectURL(url), 10_000));
}

export interface Camera {
  readonly on: boolean;
  /** 画像に変換している間。画面を描き続けると後回しにされて何秒もかかるので、そのあいだ描画を休む */
  readonly taking: boolean;
  /** 撮影モードで画面の下に出す操作 */
  readonly bar: HTMLElement;
  /** 写る範囲の枠 */
  readonly finder: HTMLElement;
  /** 枠を動かせるか(部屋全体ではないか) */
  readonly framed: boolean;
  enter(shape: Shape): void;
  leave(): void;
  /** 選んでいる猫に枠を合わせ、追いかける */
  aim(): void;
  /** 枠を動かす。単位は部屋の座標 */
  move(dx: number, dy: number): void;
  /** 枠の中心を画面上の位置に合わせる */
  center(px: number, py: number): void;
  frame(dt: number): void;
}
export function createCamera(scene: Scene, o: {
  following(): boolean; follow(on: boolean): void;
  /** 選んでいる猫がこの部屋にいるか */
  near(): boolean;
  /** 写真の名前になる、猫か部屋の名前 */
  title(cat: boolean): string;
  ready(): boolean;
  onEnter(): void; onLeave(): void;
}): Camera {
  let on = false;
  let shape: Shape = 'room';
  let zoom = 1;
  let [cx, cy] = [0, 0];
  let seen = NaN;
  let taking = false;
  const finder = h('div', { className: 'finder', hidden: true });
  const area = (): Area => areaAt(scene.size, shape, zoom, cx, cy);
  const NAMES: [Shape, string][] = [['tall', L('縦', 'Portrait')], ['wide', L('横', 'Landscape')], ['room', '']];
  const shapes = NAMES.map(([s, name]) => button(name, () => set(s)));
  const [out, near] = [button(L('引く', 'Wider'), () => step(-1)), button(L('寄る', 'Closer'), () => step(1))];
  const shutter = button(L('撮る', 'Take photo'), () => void take(), 'primary');
  const group = (label: string, ...kids: Node[]) => { const g = h('div', { className: 'group' }, ...kids); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label); return g; };
  const bar = h('div', { className: 'camera', hidden: true }, group(L('写す範囲', 'Framing'), ...shapes), group(L('広さ', 'Zoom'), out, near), shutter, button(L('やめる', 'Cancel'), () => camera.leave()));

  function set(next: Shape): void {
    if (shape === 'room' && next !== 'room') {
      [cx, cy] = [scene.size.w / 2, scene.size.h * 0.55];
      if (o.near()) o.follow(true);
      seen = NaN;
    }
    shape = next;
    if (shape === 'room') o.follow(false);
    draw();
  }
  function step(n: number): void { zoom = Math.max(0, Math.min(ZOOMS.length - 1, zoom + n)); draw(); }
  function draw(): void {
    shapes.forEach((b, i) => b.setAttribute('aria-pressed', String(NAMES[i][0] === shape)));
    shapes[2].textContent = scene.place < 0 ? L('廊下全体', 'Whole hallway') : L('部屋全体', 'Whole room');
    out.disabled = shape === 'room' || zoom === 0;
    near.disabled = shape === 'room' || zoom === ZOOMS.length - 1;
    scene.canvas.classList.toggle('framing', on && shape !== 'room');
    place();
  }
  function place(): void {
    const k = scene.canvas.clientWidth / scene.size.w;
    const a = area();
    Object.assign(finder.style, { left: `${a.x * k}px`, top: `${a.y * k}px`, width: `${a.w * k}px`, height: `${a.h * k}px` });
  }
  async function take(): Promise<void> {
    if (taking || !o.ready()) return;
    taking = true;
    shutter.setAttribute('aria-busy', 'true');
    const a = area();
    const title = o.title(shape !== 'room' && o.following());
    try {
      const size = photoSize(a);
      const c = scene.photo(a, ...size);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
      c.width = c.height = 0; // 大きな絵のメモリーをすぐに返す
      if (!blob) throw new Error('toBlob');
      if (on) review(new File([blob], photoName(title, new Date()), { type: 'image/png' }), L(`${title}の写真`, `Photo of ${title}`), size);
    } catch (e) {
      console.error(e);
      openDialog(L('写真を撮れませんでした', "Couldn't take the photo"), () => [h('p', {}, L('この端末のメモリーが足りないようです。ほかのアプリやタブを閉じて、もう一度撮ってください。', 'This device may be low on memory. Close other apps or tabs and try again.'))]);
    } finally { taking = false; shutter.removeAttribute('aria-busy'); }
  }
  const camera: Camera = {
    bar, finder,
    get on() { return on; },
    get taking() { return taking; },
    get framed() { return on && shape !== 'room'; },
    enter(next) {
      on = true;
      shape = 'room';
      finder.hidden = bar.hidden = false;
      o.onEnter();
      set(next);
      shutter.focus();
    },
    leave() {
      if (!on) return;
      on = false;
      finder.hidden = bar.hidden = true;
      draw();
      o.onLeave();
    },
    aim() { if (shape !== 'room') o.follow(true); },
    move(dx, dy) {
      // 端で止まった枠を戻すとき、行き過ぎた分だけ空振りしないよう、いまの枠から動かす
      const a = area();
      [cx, cy] = [a.x + a.w / 2 + dx, a.y + a.h / 2 + dy];
      o.follow(false);
      place();
    },
    center(px, py) {
      const k = scene.size.w / scene.canvas.clientWidth;
      [cx, cy] = [px * k, py * k];
      o.follow(false);
      place();
    },
    frame(dt) {
      if (!on) return;
      const at = o.following() ? scene.whereIs(scene.selected) : undefined;
      if (at) {
        const k = seen === scene.place ? 1 - Math.exp(-dt * 7) : 1; // 部屋が替わったら、すぐに合わせる
        [cx, cy] = [cx + (at.x - cx) * k, cy + (at.y - cy) * k];
        if (seen !== scene.place) seen = scene.place;
      }
      draw();
    },
  };
  return camera;
}
