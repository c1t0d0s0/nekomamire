import { L, many } from '../i18n';
import { END_DAY, YEAR } from './world';

const MONTH = YEAR / 12;
/** 1 秒あたりのシミュレーション日数 */
export const SLOWEST = MONTH / 86400; // 1 か月 = 1 日
export const FASTEST = YEAR / 60; // 1 年 = 1 分
export const clampSpeed = (s: number): number => Math.min(FASTEST, Math.max(SLOWEST, s));

/** つまみの位置 0〜1 と速度を対数で対応させる */
export const speedAt = (p: number): number => clampSpeed(SLOWEST * (FASTEST / SLOWEST) ** p);
export const positionOf = (s: number): number => Math.log(clampSpeed(s) / SLOWEST) / Math.log(FASTEST / SLOWEST);

function span(sec: number): string {
  if (sec < 90) return L(`${Math.round(sec)}秒`, `${Math.round(sec)} sec`);
  if (sec < 5400) return L(`${Math.round(sec / 60)}分`, `${Math.round(sec / 60)} min`);
  if (sec < 129600) return L(`${+(sec / 3600).toFixed(1)}時間`, many(+(sec / 3600).toFixed(1), 'hour'));
  return L(`${+(sec / 86400).toFixed(1)}日`, many(+(sec / 86400).toFixed(1), 'day'));
}
export function speedText(s: number): string {
  const month = MONTH / s;
  return month >= 60 ? `${L('1か月', '1 month')} = ${Math.abs(month - 86400) < 60 ? L('1日', '1 day') : span(month)}`
    : `${L('1年', '1 year')} = ${month * 12 < 61 ? L('1分', '1 min') : span(month * 12)}`;
}
export const remainingText = (day: number, s: number): string => {
  if (day >= END_DAY) return '';
  const left = span((END_DAY - day) / s);
  return L(`20年後まで約${left}`, `About ${left} until year 20`);
};

export function dateText(day: number): string {
  const y = Math.floor(day / YEAR);
  const m = Math.min(11, Math.floor((day % YEAR) / MONTH));
  return L(`${y}年${m}か月`, `${y} yr ${m} mo`);
}
/** 4 月 1 日に始まる */
export const monthOf = (day: number): number => ((Math.floor((day % YEAR) / MONTH) + 3) % 12) + 1;
export function ageText(days: number): string {
  const m = Math.floor(days / MONTH);
  if (days < MONTH) return L(`生後${days}日`, many(days, 'day'));
  return m < 12 ? L(`生後${m}か月`, `${m} mo`) : L(`${Math.floor(days / YEAR)}歳`, `${Math.floor(days / YEAR)} yr`);
}

/** 実時間から進めるべき日数を出す。端数は次に持ち越す */
export class Clock {
  constructor(public speed: number, public paused: boolean, public at: number, public carry = 0) {}
  take(now: number): number {
    const sec = Math.max(0, now - this.at) / 1000; // 端末の時計が戻っても巻き戻さない
    this.at = now;
    if (this.paused) return 0;
    this.carry += sec * this.speed;
    const days = Math.floor(this.carry);
    this.carry -= days;
    return days;
  }
}
