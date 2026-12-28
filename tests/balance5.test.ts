import { expect, test } from 'vitest';
import { Sim } from '../src/sim/sim';
import { play, run } from './bot';

test.each([7919, 31676])('mit Umsteige-Lobby und Express sind 5 Sterne erreichbar (%i)', (seed) => {
  const s = new Sim(undefined, seed);
  const r = play(s, 105, { perCar: 36, elevators: true });
  console.log(`Sterne an Tag ${r.stars.join(', ')}\n${r.log.join('\n')}`);
  expect(s.state.stars).toBe(5);
  expect(s.sky.size).toBeGreaterThan(0);
  expect(r.stars[3] - r.stars[2]).toBeGreaterThan(5);
  expect(r.stars[4] - r.stars[3]).toBeGreaterThan(5);

  // Danach ist auch das Finale mit eigenem Geld und echten Bauregeln zu schaffen.
  for (let d = 0; d < 20 && s.state.cash < 5_000_000; d++) run(s, 2600);
  const cash = s.state.cash;
  const express = s.state.shafts.find((e) => e.express)!;
  s.extendMany(express.id, 99);
  for (let n = 0; n < 12 && (s.state.floors[100].r - s.state.floors[100].l) < 16; n++) for (let f = 101; f > 1; f--) if (s.build('frame', f, 24)) break;
  const put = (t: 'skylobby' | 'elevator' | 'observatory', f: number) => { for (let x = s.plot.l; x < s.plot.r; x++) { const id = s.build(t, f, x); if (id) return id; } return null; };
  expect(put('skylobby', 70)).not.toBeNull();
  const up = put('elevator', 70)!;
  for (let i = 0; i < 3; i++) s.addCar(up);
  expect(put('observatory', 100)).not.toBeNull();
  expect(cash - s.state.cash).toBeLessThan(7_000_000);
  run(s, 2600 * 7);
  expect(s.state.finale).toBeGreaterThan(0);
}, 90_000);
