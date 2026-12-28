import { expect, test } from 'vitest';
import { randomGenotype } from '../src/genetics/genotype';
import { Rng } from '../src/rng';
import { Clock, FASTEST, positionOf, SLOWEST, speedAt, speedText } from '../src/sim/clock';
import { CROWDED, floorOf, Mansion, NURSING_DAYS, roomsFor, themeOf } from '../src/sim/mansion';
import { ageDays, advance, createWorld, END_DAY, YEAR, type World } from '../src/sim/world';
import { pack, unpack } from '../src/storage/save';

function start(pairs: number, seed: number): World {
  const r = new Rng(seed);
  return createWorld(Array.from({ length: pairs * 2 }, (_, i) => randomGenotype(i % 2 ? 'XY' : 'XX', r)), seed);
}
function check(w: World, m: Mansion): void {
  expect(m.place.length).toBe(w.cats.length);
  let total = 0;
  for (let r = 0; r < m.rooms; r++) {
    expect(m.count(r)).toBeLessThanOrEqual(CROWDED + 6); // 出産直後だけ少しあふれる
    total += m.count(r);
  }
  expect(total).toBe(w.cats.length);
  m.place.forEach((p, id) => expect(p < 0).toBe(m.trips.has(id)));
}

test('部屋は20匹あたり1部屋で、猫は混まずに行き来する', () => {
  const w = start(8, 5);
  const m = new Mansion(w, new Rng(1));
  let moved = 0;
  while (w.day < END_DAY) {
    advance(w, 90);
    m.sync();
    const before = [...m.place];
    for (let i = 0; i < 20; i++) m.step(1);
    moved += before.filter((p, id) => p !== m.place[id]).length;
    check(w, m);
    expect(m.rooms).toBe(roomsFor(w.cats.length));
    for (const c of w.cats) if (c.mother >= 0 && ageDays(w, c) < NURSING_DAYS) expect(m.place[c.id]).toBe(m.place[c.mother]);
  }
  expect(moved).toBeGreaterThan(100);
});
test('半年までの子猫は、前の記録で別の部屋にいても母猫の部屋に戻る', () => {
  expect(NURSING_DAYS).toBeGreaterThanOrEqual(180);
  const w = start(10, 3);
  advance(w, YEAR * 6);
  const rooms = roomsFor(w.cats.length);
  const young = w.cats.filter((c) => c.mother >= 0 && ageDays(w, c) < NURSING_DAYS);
  expect(young.length).toBeGreaterThan(0);
  const m = new Mansion(w, new Rng(1), w.cats.map((c) => c.id % rooms));
  for (const c of young) expect(m.place[c.id]).toBe(m.place[c.mother]);
  check(w, m);
});
test('長い不在のあとも一度で落ち着く', () => {
  const w = start(10, 2);
  const m = new Mansion(w, new Rng(1));
  advance(w, END_DAY);
  m.sync();
  m.settle();
  for (let r = 0; r < m.rooms; r++) expect(m.count(r)).toBeLessThanOrEqual(CROWDED + 6);
  check(w, m);
});
test('同じ階に同じ内装はない', () => {
  for (let r = 0; r < 200; r++) for (let q = r + 1; floorOf(q) === floorOf(r); q++) expect(themeOf(q)).not.toBe(themeOf(r));
});

test('速度の両端', () => {
  expect(SLOWEST * 86400 * 12).toBeCloseTo(YEAR);
  expect(FASTEST * 60).toBeCloseTo(YEAR);
  expect(speedText(speedAt(0))).toBe('1か月 = 1日');
  expect(speedText(speedAt(1))).toBe('1年 = 1分');
  expect(positionOf(speedAt(0.37))).toBeCloseTo(0.37);
});
test('不在分は実時間から計算し、一時停止中や時計の巻き戻りでは進まない', () => {
  const c = new Clock(SLOWEST, false, 0);
  let days = 0;
  for (let hour = 1; hour <= 24 * 12; hour++) days += c.take(hour * 3600_000);
  expect(days).toBeGreaterThanOrEqual(YEAR - 1);
  expect(days).toBeLessThanOrEqual(YEAR);
  expect(new Clock(SLOWEST, false, 0).take(12 * 86400_000)).toBeGreaterThanOrEqual(YEAR - 1);
  expect(c.take(0)).toBe(0);
  c.paused = true;
  expect(c.take(1e12)).toBe(0);
});
test('続きの保存と復元', () => {
  const w = start(4, 9);
  advance(w, 3000);
  const m = new Mansion(w, new Rng(1));
  const s = { world: w, rooms: m.snapshot(), clock: new Clock(1, true, 123, 0.5), finished: false };
  const back = unpack(pack(s));
  expect(pack(back)).toBe(pack(s));
  expect(new Mansion(back.world, new Rng(9), back.rooms).snapshot()).toEqual(s.rooms);
  expect(() => unpack('{"app":"other"}')).toThrow();
  expect(() => unpack('こわれた')).toThrow();
});
