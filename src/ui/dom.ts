import { L } from '../i18n';
/** 要素を作る。文字は必ずテキストとして入る */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> & { data?: Record<string, string> } = {}, ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  const { data, ...rest } = props;
  Object.assign(e, rest);
  Object.assign(e.dataset, data);
  e.append(...kids);
  return e;
}
export function select<T extends string>(label: string, options: [T, string][], value: T, on: (v: T) => void): HTMLLabelElement {
  const s = h('select', {}, ...options.map(([v, text]) => h('option', { value: v }, text)));
  s.value = value;
  s.onchange = () => on(s.value as T);
  return h('label', {}, label, s);
}

export const button = (text: string, onclick: () => void, className = ''): HTMLButtonElement =>
  h('button', { type: 'button', className, onclick }, text);

/** 開くたびに作り、閉じたら消えるダイアログ。fixed は、答えを選ぶまで閉じられないようにする */
export function openDialog(title: string, body: (close: () => void) => (Node | string)[], className = '', fixed = false): HTMLDialogElement {
  const id = `d${Math.random().toString(36).slice(2)}`;
  const d = h('dialog', { className });
  d.setAttribute('aria-labelledby', id);
  d.setAttribute('closedby', fixed ? 'none' : 'any');
  const close = () => d.close();
  d.append(h('header', {}, h('h1', { id }, title), ...(fixed ? [] : [button(L('閉じる', 'Close'), close, 'quiet')])), ...body(close));
  if (fixed) d.addEventListener('cancel', (e) => e.preventDefault());
  else if (!('closedBy' in HTMLDialogElement.prototype)) {
    let pressed = false;
    const outside = (e: PointerEvent) => {
      const r = d.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    d.addEventListener('pointerdown', (e) => { pressed = outside(e); });
    d.addEventListener('pointerup', (e) => { if (pressed && outside(e)) close(); });
  }
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}

export function download(name: string, data: string | Blob): void {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type: 'application/json' }) : data);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
