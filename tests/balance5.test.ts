import { expect, test } from 'vitest';
import { Sim } from '../src/sim/sim';
import { play } from './bot';

test.each([7919, 31676])('mit Umsteige-Lobby und Express sind 5 Sterne erreichbar (%i)', (seed) => {
  const s = new Sim(undefined, seed);
  const r = play(s, 105, { perCar: 36, elevators: true });
  console.log(`Sterne an Tag ${r.stars.join(', ')}\n${r.log.join('\n')}`);
  expect(s.state.stars).toBe(5);
  expect(s.sky.size).toBeGreaterThan(0);
  expect(r.stars[3] - r.stars[2]).toBeGreaterThan(5);
  expect(r.stars[4] - r.stars[3]).toBeGreaterThan(5);
}, 90_000);
