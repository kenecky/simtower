import { expect, test } from 'vitest';
import { Sim } from '../src/sim/sim';
import { dayOf } from '../src/sim/clock';
import { place, play, run } from './bot';

const report = (name: string, r: ReturnType<typeof play>) =>
  console.log([`${name}: 2 Sterne an Tag ${r.twoStars || '–'}`, ...r.log].join('\n'));

test.each([1, 7919, 23757, 31676, 39595, 47514, 55433, 63352])('wer genug Kabinen baut, erreicht 2 und 3 Sterne (%i)', (seed) => {
  const r = play(new Sim(undefined, seed), 50, { perCar: 36, elevators: true });
  report(`Gut ausgebaut, 3 Sterne an Tag ${r.threeStars}`, r);
  expect(r.twoStars).toBeGreaterThan(4);
  expect(r.threeStars).toBeGreaterThan(r.twoStars + 5);
}, 60_000);

test('zu wenige Kabinen kosten Mieter', () => {
  const good = play(new Sim(), 12, { perCar: 45, elevators: true });
  const bad = play(new Sim(), 12, { perCar: 1000, elevators: true });
  report('Zu wenige Kabinen', bad);
  expect(good.population).toBeGreaterThan(bad.population * 1.2);
}, 60_000);

test('nur mit Treppen kommt niemand in den fünften Stock', () => {
  const s = new Sim();
  const r = play(s, 15, { perCar: 45, elevators: false });
  report('Nur Treppe', r);
  expect(r.twoStars).toBe(0);
}, 60_000);

/** Gelegenheitsspieler: ergänzt Kabinen und Schächte spät oder gar nicht. */
function casual(seed: number, perCar: number, second: number, food: number) {
  const s = new Sim(undefined, seed); let star = 0;
  s.build('elevator', 0, 23);
  for (let d = 0; d < 160; d++) {
    const pop = s.population, sh = s.state.shafts, top = Math.max(1, ...s.state.units.map((u) => u.f));
    for (const e of sh) while (e.hi < top + 1 && s.extend(e.id, 1));
    const cars = sh.reduce((a, e) => a + e.cars.length, 0);
    if (pop > cars * perCar && s.state.cash > 90000) { const e = sh.find((e) => e.cars.length < 6); if (e) s.addCar(e.id); }
    if (sh.length === 1 && pop > second && s.state.cash > 210000) s.build('elevator', 0, 26);
    if (s.count('food') * food < pop && s.state.cash > 110000) place(s, 'food', 1, 29);
    const vac = s.state.units.filter((u) => !u.rented).length;
    if (s.state.cash > 90000 && vac < 6) place(s, s.count('office') <= s.count('condo') ? 'office' : 'condo', 1, 29);
    run(s, 260);
    if (s.state.stars > 1 && !star) star = dayOf(s.state.tick);
  }
  return star;
}

test.each([[50, 150, 60], [70, 200, 100], [100, 999, 100]])('auch wer Aufzüge vernachlässigt, schafft den 2. Stern (%i Leute je Kabine)', (perCar, second, food) => {
  for (const seed of [1, 7919, 31676]) {
    const day = casual(seed, perCar, second, food);
    expect(day).toBeGreaterThan(3);
    expect(day).toBeLessThan(16);
  }
}, 60_000);
