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
  if (sec < 90) return `${Math.round(sec)}秒`;
  if (sec < 5400) return `${Math.round(sec / 60)}分`;
  if (sec < 129600) return `${+(sec / 3600).toFixed(1)}時間`;
  return `${+(sec / 86400).toFixed(1)}日`;
}
export function speedText(s: number): string {
  const month = MONTH / s;
  return month >= 60 ? `1か月 = ${Math.abs(month - 86400) < 60 ? '1日' : span(month)}` : `1年 = ${month * 12 < 61 ? '1分' : span(month * 12)}`;
}
export const remainingText = (day: number, s: number): string => (day >= END_DAY ? '' : `20年後まで約${span((END_DAY - day) / s)}`);

export function dateText(day: number): string {
  const y = Math.floor(day / YEAR);
  return `${y}年${Math.min(11, Math.floor((day % YEAR) / MONTH))}か月`;
}
/** 4 月 1 日に始まる */
export const monthOf = (day: number): number => ((Math.floor((day % YEAR) / MONTH) + 3) % 12) + 1;
export function ageText(days: number): string {
  const m = Math.floor(days / MONTH);
  if (days < MONTH) return `生後${days}日`;
  return m < 12 ? `生後${m}か月` : `${Math.floor(days / YEAR)}歳`;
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
