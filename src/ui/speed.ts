import { L } from '../i18n';
import { positionOf, remainingText, speedAt, speedText } from '../sim/clock';
import { h } from './dom';

export interface SpeedControl { element: HTMLElement; show(speed: number, day: number, disabled?: boolean): void }

/** 時間の速さを決めるつまみ。最初の画面とメニューで使う。onInput は動かしている間、onChange は決めたときに呼ぶ */
export function speedControl(onInput: (speed: number) => void, onChange: () => void = () => {}): SpeedControl {
  const range = h('input', { type: 'range', min: '0', max: '1', step: 'any', id: 'speed' });
  const label = h('output');
  label.htmlFor.add('speed');
  const left = h('small');
  range.oninput = () => {
    // 両端のすぐ近くでは、端の速度にそろえる
    const p = Number(range.value);
    onInput(speedAt(p < 0.01 ? 0 : p > 0.99 ? 1 : p));
  };
  range.onchange = onChange;
  return {
    element: h('div', { className: 'speed' }, h('label', { htmlFor: 'speed' }, L('時間の速さ', 'Speed of time')), label, range, left),
    show(speed, day, disabled = false) {
      const text = speedText(speed);
      range.value = String(positionOf(speed));
      range.disabled = disabled;
      range.setAttribute('aria-valuetext', text);
      label.textContent = text;
      left.textContent = remainingText(day, speed);
    },
  };
}
