import { describe, expect, test } from 'vitest';
import { clockText, hourOf, isWeekend } from '../src/sim/clock';
import { CAR_CAPACITY, DEFS, MAX_LEAVE_SHARE, START_CASH, TICKS_PER_DAY, type BuildType } from '../src/sim/config';
import { missionView } from '../src/sim/missions';
import { Sim } from '../src/sim/sim';
import { run } from './bot';

const copy = (s: Sim) => new Sim(structuredClone(s.state));

describe('Uhr', () => {
  test('Tag beginnt um 7 Uhr und läuft nie rückwärts', () => {
    expect(clockText(0)).toBe('7:00');
    let last = 7;
    for (let t = 1; t < TICKS_PER_DAY; t++) {
      const h = hourOf(t) < 7 ? hourOf(t) + 24 : hourOf(t);
      expect(h).toBeGreaterThanOrEqual(last);
      last = h;
    }
  });
  test('jeder dritte Tag ist Wochenende', () => {
    expect([0, 1, 2, 3].map((d) => isWeekend(d * TICKS_PER_DAY))).toEqual([false, false, true, false]);
  });
});

describe('Bauen', () => {
  test('kostet Geld und braucht Halt darunter', () => {
    const s = new Sim();
    expect(s.check('office', 2, 10).ok).toBe(false);
    expect(s.build('office', 1, 10)).not.toBeNull();
    expect(s.state.cash).toBe(START_CASH - 40_000 - 6 * 500);
    expect(s.check('office', 1, 12).reason).toBe('Hier steht schon etwas');
    expect(s.check('office', 2, 10).ok).toBe(true);
    expect(s.check('office', 0, 10).ok).toBe(false);
  });
  test('ohne Geld wird nicht gebaut', () => {
    const s = new Sim();
    s.state.cash = 1000;
    expect(s.build('office', 1, 10)).toBeNull();
    expect(s.state.cash).toBe(1000);
  });
  test('Aufzug lässt sich verlängern, bis etwas im Weg steht', () => {
    const s = new Sim();
    const e = s.build('elevator', 0, 20)!;
    expect(s.shaft(e)!.hi).toBe(1);
    expect(s.extend(e, 1)).toBe(true);
    expect(s.extendCost(e, -1).ok).toBe(false);
    s.build('office', 1, 14);
    s.build('office', 1, 23);
    s.build('office', 2, 14);
    s.build('office', 3, 14);
    expect(s.build('office', 3, 18)).toBeNull();
  });
});

describe('Mieter', () => {
  test('ziehen nur ein, wenn sie den Raum erreichen', () => {
    const s = new Sim();
    s.build('office', 1, 10);
    run(s, 800);
    expect(s.population).toBe(0);
    s.build('stairs', 0, 20);
    run(s, 800);
    expect(s.population).toBe(6);
  });
  test('laufen höchstens vier Etagen Treppe', () => {
    const s = new Sim();
    for (let f = 0; f < 6; f++) s.build('stairs', f, f % 2 ? 20 : 26);
    expect(s.reachable(4)).toBe(true);
    expect(s.reachable(5)).toBe(false);
  });
  test('Büros zahlen jedes Quartal Miete', () => {
    const s = new Sim();
    s.build('stairs', 0, 20);
    s.build('office', 1, 10);
    run(s, TICKS_PER_DAY * 3 + 5);
    expect(s.state.lastLedger!.rent).toBe(10_000);
  });
  test('Arbeiter kommen morgens und gehen abends', () => {
    const s = new Sim();
    s.build('stairs', 0, 20);
    s.build('office', 1, 10);
    run(s, TICKS_PER_DAY + 420);
    expect(s.state.people.filter((p) => p.st === 'in').length).toBeGreaterThanOrEqual(5);
    run(s, 1900);
    expect(s.state.people.filter((p) => p.st === 'in').length).toBe(0);
  });
  test('zu viel Stress vertreibt Mieter, die günstigste Miete hält sie', () => {
    for (const [tier, stays] of [[2, false], [0, true]] as const) {
      const s = new Sim();
      s.build('stairs', 0, 20);
      const id = s.build('office', 1, 10)!;
      run(s, 700);
      s.setTier(id, tier);
      let left = false;
      for (let d = 0; d < 4; d++) {
        run(s, TICKS_PER_DAY - (s.state.tick % TICKS_PER_DAY) - 1);
        for (const p of s.state.people) { p.avg = 290; p.trips = 5; }
        if (s.unit(id)!.rented) s.unit(id)!.fresh = true;
        run(s, 1);
        left ||= !s.unit(id)!.rented;
      }
      expect(left).toBe(!stays);
    }
  });
  test('Wiederverkauf einer Wohnung bringt keinen Gewinn', () => {
    const s = new Sim();
    s.build('stairs', 0, 20);
    const id = s.build('condo', 1, 10)!;
    run(s, 800);
    const u = s.unit(id)!;
    expect(u.rented).toBe(true);
    expect(s.refund(u)).toBe(u.paid / 2);
    u.paid /= 2;
    expect(s.refund(u)).toBe(u.paid);
  });
});

test('Aufträge laufen weiter und zahlen aus', () => {
  const s = new Sim();
  for (const x of [6, 12, 30]) s.build('office', 1, x);
  const cash = s.state.cash;
  for (let i = 0; i < 10; i++) s.tick();
  expect(s.events.some((e) => e.k === 'mission')).toBe(true);
  expect(s.state.cash).toBe(cash + 20_000);
  expect(missionView(s).no).toBe(2);
});

/** Baut und reißt zufällig ab und prüft dabei, dass der Zustand gesund bleibt. */
function chaos(s: Sim, seed: number, steps: number, check: boolean) {
  let r = seed;
  const rnd = (n: number) => (r = (r * 48271) % 2147483647) % n;
  const types: BuildType[] = ['office', 'condo', 'food', 'stairs', 'elevator', 'lobby', 'office', 'condo', 'hotel', 'hotel', 'shop', 'restaurant', 'cleaning', 'security', 'escalator', 'service'];
  for (let i = 0; i < steps; i++) {
    s.state.cash = Math.max(s.state.cash, 2_000_000);
    for (let k = 0; k < 4; k++) s.build(types[rnd(types.length)], rnd(9), rnd(48));
    const { shafts, units, stairs } = s.state;
    if (shafts.length) {
      const e = shafts[rnd(shafts.length)];
      s.extend(e.id, 1);
      s.addCar(e.id);
      if (rnd(12) === 0) s.demolish(e.id);
    }
    if (units.length && rnd(4) === 0) s.demolish(units[rnd(units.length)].id);
    if (stairs.length && rnd(10) === 0) s.demolish(stairs[rnd(stairs.length)].id);
    run(s, 97);
    if (!check) continue;
    const ids = new Set(s.state.people.map((p) => p.id));
    for (const e of s.state.shafts) {
      for (const c of e.cars) {
        expect(c.r.length).toBeLessThanOrEqual(CAR_CAPACITY);
        expect(c.p).toBeGreaterThanOrEqual(e.lo);
        expect(c.p).toBeLessThanOrEqual(e.hi);
        for (const id of c.r) expect(s.person(id).st).toBe('ride');
      }
      for (const id of Object.values(e.q).flat()) { expect(ids.has(id)).toBe(true); expect(s.person(id).st).toBe('wait'); }
    }
    const inShaft = new Set(s.state.shafts.flatMap((e) => [...Object.values(e.q).flat(), ...e.cars.flatMap((c) => c.r)]));
    for (const p of s.state.people) {
      if (p.st === 'wait' || p.st === 'ride') expect(inShaft.has(p.id)).toBe(true);
      if (p.at) expect(s.unit(p.at)).toBeDefined();
      expect(Number.isFinite(p.x + p.avg)).toBe(true);
    }
    for (const u of s.state.units) {
      const seats = DEFS[u.type].seats;
      if (!seats) continue;
      const on = s.state.people.filter((p) => p.goal === u.id && p.st !== 'out').length;
      expect(u.seats).toBe(on);
      expect(u.seats).toBeLessThanOrEqual(seats);
    }
  }
}

test.each([11, 222, 3333, 44444])('bleibt bei wildem Umbau gesund (%i)', (seed) => {
  chaos(new Sim(undefined, seed), seed, 160, true);
});
test.each([12, 223, 3334, 44445])('auch mit allen Räumen ab 2 Sternen (%i)', (seed) => {
  const s = new Sim(undefined, seed);
  s.state.stars = 2;
  chaos(s, seed, 160, true);
});

test('gleicher Start ergibt gleiches Ergebnis, auch nach dem Laden', () => {
  const a = new Sim(undefined, 5);
  a.state.stars = 2;
  chaos(a, 5, 60, false);
  const b = copy(a);
  chaos(a, 9, 40, false);
  chaos(b, 9, 40, false);
  expect(b.state).toEqual(a.state);
});

test('an einem schlechten Tag zieht nie der halbe Turm aus', () => {
  const s = new Sim();
  s.state.cash = 5_000_000;
  s.build('elevator', 0, 22);
  for (let f = 1; f < 5; f++) { for (const x of [6, 12, 25, 31]) s.build('office', f, x); s.extend(s.state.shafts[0].id, 1); }
  run(s, 1600);
  for (const u of s.state.units) { u.bad = 1; u.fresh = true; }
  for (const p of s.state.people) { p.avg = 290; p.trips = 3; }
  const before = s.count('office', true);
  run(s, TICKS_PER_DAY - (s.state.tick % TICKS_PER_DAY));
  expect(before).toBeGreaterThan(8);
  expect(s.count('office', true)).toBe(before - Math.round(before * MAX_LEAVE_SHARE));
});

describe('Etappe 2', () => {
  const tower = () => {
    const s = new Sim(undefined, 3);
    s.state.stars = 2;
    s.state.cash = 5_000_000;
    s.build('stairs', 0, 20);
    return s;
  };
  test('neue Räume gibt es erst ab 2 Sternen', () => {
    const s = new Sim();
    expect(s.check('hotel', 1, 10).reason).toBe('Gibt es ab 2 Sternen');
    expect(tower().check('hotel', 1, 10).ok).toBe(true);
  });
  test('Hotelgäste zahlen morgens, danach ist das Zimmer schmutzig, bis jemand putzt', () => {
    const s = tower();
    for (let i = 0; i < 4; i++) s.setTier(s.build('hotel', 1, 26 + i * 4)!, 0);
    run(s, TICKS_PER_DAY + 700);
    const nights = s.state.totals.nights;
    expect(nights).toBeGreaterThan(0);
    expect(s.state.ledger.hotel).toBe(nights * 2_000);
    expect(s.state.units.filter((u) => u.dirty).length).toBe(nights);
    s.build('cleaning', 1, 10);
    run(s, 800);
    expect(s.state.units.some((u) => u.dirty)).toBe(false);
  });
  test('den Personalaufzug nutzt nur die Reinigung', () => {
    const s = new Sim(undefined, 3);
    s.state.stars = 2;
    s.state.cash = 5_000_000;
    s.build('service', 0, 20);
    expect(s.reachable(1)).toBe(false);
    s.build('cleaning', 1, 10);
    expect(s.staffReachable(1)).toBe(true);
    run(s, 900);
    expect(s.state.people.filter((p) => p.kind === 'staff' && p.st === 'in').length).toBe(3);
  });
  test('Lärm stört Wohnungen neben einem Imbiss, aber erst ab 2 Sternen', () => {
    const s = tower();
    const id = s.build('condo', 1, 10)!;
    expect(s.check('food', 1, 26).warn).toBeUndefined();
    expect(s.check('food', 1, 2).ok).toBe(false);
    s.build('food', 1, 24);
    expect(s.unitNoise(s.unit(id)!).v).toBe(0);
    expect(s.check('condo', 1, 32).warn).toContain('Imbiss');
    const loud = s.build('condo', 1, 32)!;
    expect(s.unitNoise(s.unit(loud)!).v).toBe(25);
    s.state.stars = 1;
    expect(s.unitNoise(s.unit(loud)!).v).toBe(0);
  });
  test('ein Laden ohne genug Kunden gibt auf', () => {
    const s = tower();
    const id = s.build('shop', 1, 10)!;
    run(s, 900);
    s.unit(id)!.rented = true;
    let left = false;
    for (let d = 0; d < 4; d++) {
      s.unit(id)!.guests = 0;
      if (d) s.unit(id)!.tier = 3;
      run(s, TICKS_PER_DAY - (s.state.tick % TICKS_PER_DAY) - 1);
      s.unit(id)!.guests = 0;
      s.tick();
      left ||= !s.unit(id)!.rented;
    }
    expect(left).toBe(true);
  });
  test('Sicherheit verhindert Diebstahl', () => {
    for (const guard of [false, true]) {
      const s = tower();
      s.build('office', 1, 10);
      if (guard) s.build('security', 1, 26);
      let loss = 0;
      for (let d = 0; d < 24; d++) { run(s, TICKS_PER_DAY); loss += s.state.ledger.loss; }
      expect(loss < 0).toBe(!guard);
    }
  });
  test('Spielstände aus Etappe 1 laufen weiter', () => {
    const s = new Sim(undefined, 7);
    s.build('stairs', 0, 20);
    s.build('office', 1, 10);
    run(s, 900);
    const old = JSON.parse(JSON.stringify(s.state));
    delete old.history;
    for (const k of ['hotel', 'shops', 'loss']) delete old.ledger[k];
    delete old.totals.nights;
    delete old.totals.customers;
    for (const u of old.units) { delete u.dirty; delete u.score; }
    for (const t of old.stairs) delete t.esc;
    old.stars = 2;
    const n = new Sim(old);
    expect(n.upgraded).toBe(true);
    expect(missionView(n).title).toContain('Hotelzimmer');
    run(n, TICKS_PER_DAY * 4);
    expect(Number.isFinite(n.state.cash)).toBe(true);
    expect(n.state.history.length).toBe(1);
  });
});
