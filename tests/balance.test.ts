import { expect, test } from 'vitest';
import { Sim } from '../src/sim/sim';
import { play } from './bot';

const report = (name: string, r: ReturnType<typeof play>) =>
  console.log([`${name}: 2 Sterne an Tag ${r.twoStars || '–'}`, ...r.log].join('\n'));

test.each([1, 7919, 23757, 31676, 39595, 47514, 55433, 63352])('wer genug Kabinen baut, erreicht 2 und 3 Sterne (%i)', (seed) => {
  const r = play(new Sim(undefined, seed), 50, { perCar: 36, elevators: true });
  report(`Gut ausgebaut, 3 Sterne an Tag ${r.threeStars}`, r);
  expect(r.twoStars).toBeGreaterThan(6);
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
