import { describe, expect, test } from 'vitest';
import { clockText, hourOf, isWeekend } from '../src/sim/clock';
import { DEFS, MAX_LEAVE_SHARE, START_CASH, TICKS_PER_DAY, type BuildType } from '../src/sim/config';
import { capacityOf } from '../src/sim/elevator';
import { advise } from '../src/sim/advice';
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
  const types: BuildType[] = ['office', 'condo', 'food', 'stairs', 'elevator', 'lobby', 'office', 'condo', 'hotel', 'hotel', 'shop', 'restaurant', 'cleaning', 'security', 'escalator', 'service', 'cinema', 'party', 'clinic', 'parking', 'recycling', 'metro', 'skylobby', 'express', 'elevator', 'observatory'];
  for (let i = 0; i < steps; i++) {
    s.state.cash = Math.max(s.state.cash, 2_000_000);
    for (let k = 0; k < 4; k++) {
      const t = types[rnd(types.length)];
      const f = t === 'observatory' ? 100 : t === 'metro' ? -3 : DEFS[t].under ? -1 - rnd(3) : t === 'skylobby' ? 10 + rnd(4) : rnd(s.state.stars > 2 ? 16 : 9) - (t === 'stairs' && s.state.stars > 2 ? rnd(4) : 0);
      s.build(t, f, rnd(s.plot.r - s.plot.l) + s.plot.l);
    }
    const { shafts, units, stairs } = s.state;
    if (shafts.length) {
      const e = shafts[rnd(shafts.length)];
      s.extend(e.id, 1);
      s.addCar(e.id);
      if (s.state.stars > 2) { s.extend(e.id, -1); if (rnd(8) === 0) s.shrink(e.id, rnd(2) ? 1 : -1); s.setPlan(e.id, rnd(3), rnd(4)); }
      if (rnd(12) === 0) s.demolish(e.id);
    }
    if (units.length && rnd(4) === 0) s.demolish(units[rnd(units.length)].id);
    if (stairs.length && rnd(10) === 0) s.demolish(stairs[rnd(stairs.length)].id);
    run(s, 97);
    if (!check) continue;
    const ids = new Set(s.state.people.map((p) => p.id));
    for (const e of s.state.shafts) {
      for (const c of e.cars) {
        expect(c.r.length).toBeLessThanOrEqual(capacityOf(e));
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

test.each([13, 224, 3335, 44446])('auch mit Untergeschossen und Express ab 3 Sternen (%i)', (seed) => {
  const s = new Sim(undefined, seed);
  s.state.stars = 5;
  s.state.vip.day = 1;
  s.state.danger = { fire: 1, bomb: 1 };
  chaos(s, seed, 160, true);
});

test('gleicher Start ergibt gleiches Ergebnis, auch nach dem Laden', () => {
  const a = new Sim(undefined, 5);
  a.state.stars = 4;
  a.state.vip.day = 1;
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
    expect(n.upgraded).toBe(1);
    expect(missionView(n).title).toContain('Hotelzimmer');
    run(n, TICKS_PER_DAY * 4);
    expect(Number.isFinite(n.state.cash)).toBe(true);
    expect(n.state.history.length).toBe(1);
  });
});

describe('Etappe 3', () => {
  const tower = (stars = 3) => {
    const s = new Sim(undefined, 3);
    s.state.stars = stars;
    s.state.cash = 20_000_000;
    s.state.danger = { fire: 999, bomb: 999 };
    return s;
  };
  /** Turm mit Aufzug und leeren Büros bis zur Etage top */
  const tall = (top: number) => {
    const s = tower();
    s.build('elevator', 0, 20);
    for (let f = 1; f <= top; f++) if (f !== 28) s.build('condo', f, 24);
    if (top > 28) { s.state.floors[28] = { l: 20, r: 32 }; for (let f = 29; f <= top; f++) s.build('condo', f, 24); }
    while (s.state.shafts[0].hi < Math.min(top, 30) && s.extend(s.state.shafts[0].id, 1));
    return s;
  };
  test('unter der Erde geht nur, was dorthin gehört', () => {
    const s = tower();
    expect(s.check('office', -1, 10).ok).toBe(false);
    expect(s.check('parking', 1, 10).reason).toBe('Gehört unter die Erde');
    expect(s.check('metro', -3, 10).reason).toBe('Gibt es ab 4 Sternen');
    expect(s.check('parking', -4, 10).ok).toBe(false);
    s.build('parking', -3, 10);
    expect(s.state.under.length).toBe(3);
    expect(tower(2).check('parking', -1, 10).ok).toBe(false);
  });
  test('ein Büro mit Parkplatz zahlt mehr Miete, wenn das Parkhaus erreichbar ist', () => {
    const s = tower();
    s.build('stairs', 0, 20);
    const o = s.unit(s.build('office', 1, 10)!)!;
    run(s, 900);
    expect(o.rented).toBe(true);
    s.build('parking', -1, 24);
    expect(s.rentOf(o)).toBe(10_000);
    s.build('stairs', -1, 16);
    expect(s.rentOf(o)).toBe(12_500);
    run(s, TICKS_PER_DAY - (s.state.tick % TICKS_PER_DAY) + 500);
    expect(s.state.people.some((p) => p.kind === 'worker' && p.gate > 0)).toBe(true);
  });
  test('der Express hält nur in Lobbys, darüber braucht es einen zweiten Aufzug', () => {
    const s = tall(36);
    expect(s.check('express', 0, 14).reason).toBe('Baue zuerst eine Umsteige-Lobby');
    expect(s.check('skylobby', 5, 32).ok).toBe(false);
    expect(s.build('skylobby', 28, 24)).not.toBeNull();
    expect(s.check('skylobby', 33, 24).reason).toContain('Abstand');
    const e = s.build('express', 0, 14);
    expect(e).not.toBeNull();
    expect(s.stopsOf(s.shaft(e!)!)).toEqual([0, 28]);
    expect(s.reachable(35)).toBe(false);
    expect(s.build('elevator', 28, 17)).not.toBeNull();
    expect(s.reachable(35)).toBe(true);
    s.demolish(s.state.units.find((u) => u.type === 'skylobby')!.id);
    expect(s.stopsOf(s.shaft(e!)!)).toEqual([0]);
  });
  test('Schächte lassen sich oben und unten kürzen, ohne dass jemand verloren geht', () => {
    const s = tall(12);
    run(s, TICKS_PER_DAY + 200);
    const n = s.state.people.length;
    const e = s.state.shafts[0];
    expect(s.shrink(e.id, 1)).toBe(true);
    expect(e.hi).toBe(11);
    expect(s.state.people.length).toBe(n);
    expect(s.reachable(12)).toBe(false);
  });
  test('leere Kabinen warten dort, wo der Zeitplan es sagt', () => {
    const s = tower();
    const id = s.build('elevator', 0, 20)!;
    for (let f = 1; f < 10; f++) { s.build('stairs', f, 26); s.extend(id, 1); }
    const e = s.shaft(id)!;
    s.addCar(id);
    s.setPlan(id, 0, 3);
    run(s, 300);
    expect(e.cars.map((c) => c.p)).toEqual([e.hi, e.hi]);
    s.setPlan(id, 1, 2);
    run(s, 300);
    expect(new Set(e.cars.map((c) => c.p)).size).toBe(2);
    s.setPlan(id, 2, 1);
    run(s, 1200);
    expect(e.cars.map((c) => c.p)).toEqual([0, 0]);
  });
  test('eine volle U-Bahn-Station lähmt den Turm nicht', () => {
    const s = tower(4);
    s.build('elevator', 0, 20);
    while (s.extend(s.state.shafts[0].id, -1));
    for (let f = 1; f < 8; f++) { for (const x of [8, 14, 23, 29]) s.build('office', f, x); s.extend(s.state.shafts[0].id, 1); }
    s.build('metro', -3, 24);
    let most = 0;
    let below = 0;
    for (let i = 0; i < 40; i++) {
      run(s, 200);
      most = Math.max(most, s.state.people.filter((p) => p.st === 'wait' && p.f === -3).length);
      below += s.state.people.filter((p) => p.f === -3 && p.st !== 'out').length;
    }
    expect(below).toBeGreaterThan(0);
    expect(most).toBeLessThan(60);
  });
  test('ein neuer Film bringt mehr Gäste ins Kino', () => {
    const s = tower();
    s.build('stairs', 0, 20); s.build('stairs', 1, 20);
    const u = s.unit(s.build('cinema', 1, 26)!)!;
    expect(s.build('office', 2, 26)).toBeNull();
    u.film = 12;
    run(s, TICKS_PER_DAY * 2);
    const old = u.guestsYesterday;
    s.setFilm(u.id, true);
    run(s, TICKS_PER_DAY);
    expect(u.guestsYesterday).toBeGreaterThan(old * 1.8);
  });
  test('ohne Recycling stapelt sich Müll und schadet dem Ruf', () => {
    const s = tower();
    s.build('stairs', 0, 20);
    for (let f = 1; f < 4; f++) s.build('stairs', f, 20);
    for (let i = 0; i < 60; i++) s.state.units.push({ ...s.state.units[0], id: 9000 + i, type: 'office', f: 1, x: 0, w: 6, tier: 0, rented: true, bad: 0, fresh: false, coolUntil: 0, paid: 0, used: false, guests: 0, guestsYesterday: 0, seats: 0, dirty: false, score: 0 });
    expect(s.population).toBe(360);
    run(s, TICKS_PER_DAY * 3);
    expect(s.state.trash).toBe(3);
    expect(s.reputation).toBeCloseTo(0.82);
    s.build('recycling', -1, 10); s.build('stairs', -1, 24);
    run(s, TICKS_PER_DAY);
    expect(s.state.trash).toBe(0);
  });
  test('ein VIP ist mit ruhigem Zimmer zufrieden, sonst nicht', () => {
    for (const quiet of [true, false]) {
      const s = tower();
      s.state.vip.day = 1;
      s.build('stairs', 0, 20);
      s.build('hotel', 1, 26);
      if (!quiet) s.build('food', 1, 30);
      run(s, TICKS_PER_DAY + 700);
      expect(s.state.vip.last).toContain(quiet ? 'zufrieden' : 'Zu laut');
      expect(s.state.vip.ok).toBe(quiet);
      expect(s.state.vip.day).toBeGreaterThan(3);
    }
  });
  test('zur Feier kommen viele Gäste gleichzeitig und zahlen', () => {
    const s = tower(4);
    s.build('stairs', 0, 20); s.build('stairs', 1, 20);
    s.build('party', 1, 26);
    run(s, 1500);
    expect(s.state.people.filter((p) => p.kind === 'guest' && p.st === 'in').length).toBe(40);
    run(s, TICKS_PER_DAY - 1500);
    expect(s.state.ledger.fun).toBeGreaterThan(15_000);
  });
  test('Spielstände aus Etappe 2 laufen weiter', () => {
    const s = new Sim(undefined, 7);
    s.build('elevator', 0, 20);
    s.build('office', 1, 10);
    run(s, 900);
    const old = JSON.parse(JSON.stringify(s.state));
    for (const k of ['under', 'adv', 'trash', 'vip', 'danger', 'fire', 'bomb', 'finds', 'finale']) delete old[k];
    delete old.ledger.fun;
    for (const e of old.shafts) { delete e.express; delete e.plan; }
    for (const p of old.people) delete p.gate;
    old.stars = 3;
    const n = new Sim(old);
    expect(n.upgraded).toBe(2);
    expect(n.state.danger.fire).toBeGreaterThan(2);
    n.state.danger = { fire: 999, bomb: 999 };
    expect(missionView(n).title).toContain('Parkhaus');
    run(n, TICKS_PER_DAY * 4);
    expect(Number.isFinite(n.state.cash)).toBe(true);
    expect(n.population).toBe(6);
  });
});

describe('Etappe 4', () => {
  const tower = (stars = 3, seed = 3) => {
    const s = new Sim(undefined, seed);
    s.state.stars = stars;
    s.state.cash = 100_000_000;
    s.state.danger = { fire: 999, bomb: 999 };
    s.state.vip.day = 999;
    return s;
  };
  const block = (s: Sim) => { s.build('elevator', 0, 20); for (let f = 1; f < 8; f++) for (const x of [8, 14, 23, 29]) s.build('office', f, x); while (s.extend(s.state.shafts[0].id, 1) && s.state.shafts[0].hi < 7); };
  const burn = (guard: boolean, call: boolean) => {
    let lost = 0;
    for (let seed = 1; seed < 7; seed++) {
      const s = tower(3, seed);
      block(s);
      if (guard) s.build('security', 1, 35);
      run(s, 700);
      const n = s.count('office');
      s.startFire(s.state.units.find((u) => u.f === 4)!);
      if (call) expect(s.callBrigade()).toBe(true);
      run(s, 4000);
      expect(s.state.fire).toBeNull();
      expect(n - s.count('office')).toBeLessThanOrEqual(6);
      lost += n - s.count('office');
    }
    return lost;
  };
  test('Feuer: die Feuerwehr rettet alles, Sicherheit das meiste, ohne Hilfe brennt es aus', () => {
    expect(burn(false, true)).toBe(0);
    expect(burn(true, false)).toBe(0);
    expect(burn(false, false)).toBeGreaterThan(6);
  });
  test('Bombe: antippen entschärft, zahlen beendet, sonst explodiert sie', () => {
    for (const how of ['find', 'pay', 'wait']) {
      const s = tower();
      block(s);
      const u = s.state.units.find((u) => u.f === 5)!;
      s.startBomb(u);
      const { lo, hi } = s.state.bomb!;
      expect(u.f).toBeGreaterThanOrEqual(lo);
      expect(u.f).toBeLessThanOrEqual(hi);
      expect(s.searchRoom(s.state.units[0].id)).toBe(false);
      const n = s.state.units.length;
      const cash = s.state.cash;
      if (how === 'find') { expect(s.searchRoom(u.id)).toBe(true); expect(s.state.cash).toBeGreaterThan(cash); }
      if (how === 'pay') { expect(s.payRansom()).toBe(true); expect(s.state.cash).toBeLessThan(cash); }
      run(s, 1600);
      expect(s.state.bomb).toBeNull();
      expect(s.state.units.length < n).toBe(how === 'wait');
    }
  });
  test('Schätze gibt es nur beim Graben und jeden nur einmal', () => {
    let found = 0;
    for (let seed = 1; seed < 12; seed++) {
      const s = tower(3, seed);
      block(s);
      expect(s.state.finds.length).toBe(0);
      for (let f = -1; f > -4; f--) for (const x of [6, 18, 30]) s.build('parking', f, x);
      const n = s.state.finds.length;
      expect(new Set(s.state.finds).size).toBe(n);
      const lot = s.state.units.find((u) => u.type === 'parking')!;
      for (let i = 0; i < 30; i++) { s.demolish(s.state.units.find((u) => u.type === 'parking')!.id); s.build('parking', lot.f, lot.x); }
      expect(s.state.finds.length).toBe(n);
      found += n;
    }
    expect(found).toBeGreaterThan(10);
  });
  test('Finale: 100. Stock mit Express und Umsteigen, dann kommt die Eröffnung', () => {
    const s = tower(5);
    s.state.stars = 5;
    const lift = (t: BuildType, f: number, x: number, hi: number) => {
      const id = s.build(t, f, x)!;
      while (s.shaft(id)!.hi < hi && s.extendMany(id, 10));
      while (s.shaft(id)!.hi > hi && s.shrink(id, 1));
      for (let i = 0; i < 5; i++) s.addCar(id);
      return id;
    };
    const a = s.build('elevator', 0, 10)!;
    for (let f = 1; f <= 30; f++) s.build('condo', f, 13);
    while (s.shaft(a)!.hi < 30 && s.extendMany(a, 10));
    // schmaler Turm: Etagen über Schächte anlegen
    s.state.floors = Array.from({ length: 100 }, () => ({ l: 6, r: 42 }));
    expect(s.build('skylobby', 34, 24)).not.toBeNull();
    expect(s.build('skylobby', 70, 24)).not.toBeNull();
    lift('express', 0, 33, 70);
    lift('elevator', 70, 37, 100);
    expect(s.check('observatory', 99, 24).ok).toBe(false);
    const o = s.build('observatory', 100, 24);
    expect(s.check('observatory', 100, 24).ok ? '' : 'gebaut').toBe('gebaut');
    expect(o).not.toBeNull();
    expect(s.reachable(100)).toBe(true);
    run(s, TICKS_PER_DAY * 3 + 10);
    expect(s.state.finale).toBe(3);
  });
  test('Zwischenfälle kommen ab 3 Sternen von selbst, davor nie', () => {
    for (const stars of [1, 3]) {
      const s = tower(stars);
      if (stars === 3) s.state.danger = { fire: 2, bomb: 4 };
      block(s);
      const seen = new Set<string>();
      for (let i = 0; i < TICKS_PER_DAY * 6; i++) { s.tick(); for (const e of s.events) seen.add(e.k); s.events = []; s.state.stars = stars; }
      expect(seen.has('fire')).toBe(stars === 3);
      expect(seen.has('bomb')).toBe(stars === 3);
    }
  });
  test('der Ratgeber nennt das passende Problem', () => {
    const s = tower(1);
    expect(advise(s)[0].text).toContain('Büros');
    const id = s.build('office', 1, 10)!;
    expect(advise(s)[0]).toMatchObject({ unit: id });
    s.demolish(id);
    block(s);
    run(s, TICKS_PER_DAY + 600);
    expect(advise(s).some((a) => a.shaft && a.text.includes('Kabinen'))).toBe(true);
  });
  test('Spielstände aus Etappe 3 laufen weiter, mit den leichteren Zielen', () => {
    const s = new Sim(undefined, 7);
    s.build('stairs', 0, 20);
    s.build('office', 1, 10);
    run(s, 900);
    const old = JSON.parse(JSON.stringify(s.state));
    for (const k of ['danger', 'fire', 'bomb', 'finds', 'finale']) delete old[k];
    old.mission = { step: 10, key: 'pop', goal: 300, base: 0, reward: 300_000 };
    const n = new Sim(old);
    expect(n.upgraded).toBe(3);
    expect(n.state.mission.goal).toBe(200);
    run(n, TICKS_PER_DAY * 3);
    expect(Number.isFinite(n.state.cash)).toBe(true);
  });
});
