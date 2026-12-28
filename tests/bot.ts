import { Sim } from '../src/sim/sim';
import { DEFS, TICKS_PER_DAY, type BuildType } from '../src/sim/config';
import { dayOf } from '../src/sim/clock';

export function run(s: Sim, ticks: number) {
  for (let i = 0; i < ticks; i++) {
    s.tick();
    s.events = [];
  }
}

/** Setzt einen Raum an die erste freie Stelle, möglichst weit unten. */
export function place(s: Sim, t: BuildType, from = 1, to = Math.min(s.maxFloor, 40), loud = false): number | null {
  for (let f = from; f <= to; f++) {
    for (let x = s.plot.l; x < s.plot.r; x++) {
      // Platz für weitere Schächte freihalten
      if (SHAFTS.some((c) => x < c + 3 && x + DEFS[t].w > c)) continue;
      const c = s.check(t, f, x);
      const id = c.ok && (!c.warn || loud) ? s.build(t, f, x) : null;
      if (id) return id;
    }
  }
  return null;
}

const SHAFT2 = 26;
const SHAFTS = [SHAFT2, 43, 3, 0, 58, -12, 70, -24];

export interface BotOptions {
  /** Bewohner je Kabine, bevor der Test-Spieler nachrüstet */
  perCar: number;
  elevators: boolean;
}

/** Einfacher automatischer Spieler für Balance-Tests. */
export function play(s: Sim, days: number, opt: BotOptions) {
  const log: string[] = [];
  let twoStars = 0;
  let threeStars = 0;
  const stars: number[] = [];
  /** Schächte, die nur die unteren Etagen bedienen */
  const zoned = new Set<number>();
  if (opt.elevators) s.build('elevator', 0, 23);
  s.build('stairs', 0, 12);
  for (let d = 0; d < days * 10; d++) {
    const pop = s.population;
    const shafts = s.state.shafts;
    const cars = shafts.reduce((a, e) => a + e.cars.length, 0);
    const top = Math.max(1, ...s.state.units.map((u) => u.f));
    for (const e of shafts) {
      while (!e.express && e.hi < Math.min(top + 1, e.lo + 30, zoned.has(e.id) ? 14 : s.sky.size && e.lo <= 0 ? [...s.sky][0] - 1 : 99) && s.extend(e.id, 1));
    }
    if (shafts.length === 1 && pop > 110 && s.state.cash > 260_000) s.build('elevator', 0, SHAFT2);
    if (s.state.stars >= 2 && s.state.cash > 330_000) {
      const { l, r } = s.state.floors[0];
      const pub = shafts.filter((e) => !e.service).length;
      const full = s.avgStress > 85;
      if (pub === 2 && full && r >= 46) s.build('elevator', 0, 43);
      if (pub === 3 && full && l <= 3) s.build('elevator', 0, 3);
      if (pub === 4 && full && l <= 0) s.build('elevator', 0, 0);
      if (!s.count('security') && (s.state.mission.step > 14 || pop > 400)) place(s, 'security', 8);
      if (!s.count('cleaning')) place(s, 'cleaning', 6);
      if (s.count('hotel') < 24) for (let i = 0; i < 3; i++) place(s, 'hotel', 6);
      if (s.count('shop') < 3) place(s, 'shop');
      if (!s.count('restaurant')) place(s, 'restaurant');
    }
    if (shafts.length && (pop > cars * opt.perCar || (s.state.stars > 1 && s.avgStress > 100 && d % 5 === 0)) && s.state.cash > 90_000) {
      const e = shafts.filter((e) => !e.service).reduce((a, b) => (b.cars.length < a.cars.length ? b : a));
      s.addCar(e.id);
    }
    if (s.state.stars >= 3) {
      const spare = (n: number) => s.state.cash > n;
      const lift = shafts[0];
      for (const e of shafts.slice(0, 3)) if (!e.service && e.lo <= 0 && e.lo > -s.state.under.length) s.extend(e.id, -1);
      if (spare(300_000) && s.trashCapacity < s.population) for (let f = -1; f > -3; f--) for (let x = s.plot.l; x < s.plot.r; x++) if (!SHAFTS.some((c) => x < c + 3 && x + 10 > c) && s.build('recycling', f, x)) { x = 99; f = -9; }
      if (spare(300_000) && s.count('parking') * 4 < Math.min(24, s.count('office', true))) for (let f = -1; f > -3; f--) for (let x = s.plot.l; x < s.plot.r; x++) if (s.count('parking') < 6 && !SHAFTS.some((c) => x < c + 3 && x + 12 > c) && s.build('parking', f, x)) { x = 99; f = -9; }
      if (spare(350_000) && !s.count('clinic')) place(s, 'clinic', 8);
      if (spare(700_000) && !s.count('cinema')) place(s, 'cinema', 4);
      for (const u of s.state.units) if (u.type === 'cinema' && u.film! > 7 && spare(250_000)) s.setFilm(u.id, true);
      // Weitere Schächte dort, wo der Turm breiter wird
      const pub = shafts.filter((e) => !e.service).length;
      const { l, r } = s.state.floors[0];
      if (spare(420_000) && s.avgStress > 75) for (const x of [58, -12, -24]) if (x >= l && x + 3 <= r && pub < 12 && !shafts.some((e) => e.x === x)) { if (s.build('elevator', 0, x)) break; }
      // Jeder zweite Schacht bedient nur noch unten, dafür hält er seltener.
      const locals = shafts.filter((e) => !e.service && !e.express && e.lo <= 0);
      if (locals.length > 4) locals.forEach((e, i) => { if (i % 2 && !zoned.has(e.id)) { zoned.add(e.id); while (e.hi > 14 && s.shrink(e.id, 1)); } });
      // Oben weiter: Umsteige-Lobby, Express dorthin und von dort neue Aufzüge
      const sky = [...s.sky][0];
      if (top >= 28 && spare(700_000) && sky === undefined) place(s, 'skylobby', 26, 31);
      if (sky !== undefined) {
        if (!shafts.some((e) => e.express)) {
          const col = [70, -24, 58, -12].find((x) => !shafts.some((e) => e.x === x) && x >= l && x + 3 <= r);
          if (col !== undefined && spare(500_000)) s.build('express', 0, col);
        } else for (const x of [SHAFT2, 43, 3]) {
          if (!spare(500_000) || shafts.some((e) => e.x === x && e.lo > 0)) continue;
          const below = shafts.find((e) => e.x === x);
          while (below && below.hi >= sky && s.shrink(below.id, 1));
          s.build('elevator', sky, x);
          break;
        }
      }
      if (s.state.stars >= 4) {
        if (spare(900_000) && !s.count('party')) place(s, 'party', 3);
        if (spare(1_300_000) && !s.count('metro')) for (let x = s.plot.l; x < s.plot.r; x++) if (!SHAFTS.some((c) => x < c + 3 && x + 16 > c) && s.build('metro', -3, x)) break;
        if (s.count('metro')) while (lift.lo > -3 && s.extend(lift.id, -1));
      }
    }
    if (s.state.cash > 300_000) {
      const { l, r } = s.state.floors[0];
      if (!s.build('lobby', 0, l - 4)) s.build('lobby', 0, r);
    }
    // Mit genug Geld senkt er die Miete dort, wo der Stress hoch ist.
    if (s.state.stars > 1 && s.state.cash > 800_000) for (const u of s.state.units) if (u.type === 'office' && u.rented && s.unitStress(u) > 130) s.setTier(u.id, 1);
    if (s.state.cash > 1_000_000) for (const u of s.state.units) if (!u.rented && (u.type === 'office' || u.type === 'condo')) s.setTier(u.id, 1);
    if (s.count('food') * 45 < pop && s.state.cash > 130_000) place(s, 'food');
    for (let i = 0; i < 3 && s.state.cash > 150_000; i++) {
      const vacant = s.state.units.filter((u) => !u.rented && u.type !== 'hotel' && u.type !== 'shop').length;
      const rich = s.state.cash > 700_000;
      const t = s.count('office') * 0.8 < s.count('condo') ? 'office' : 'condo';
      // Mit viel Geld nimmt er auch Plätze neben lauten Nachbarn.
      if (vacant < (rich ? 14 : 6)) place(s, t) ?? (rich && (place(s, t, 1, 40, true) ?? place(s, 'office', 1, 40, true)));
    }
    run(s, TICKS_PER_DAY / 10);
    if (s.state.stars >= 2 && !twoStars) twoStars = dayOf(s.state.tick);
    if (s.state.stars >= 3 && !threeStars) threeStars = dayOf(s.state.tick);
    if (s.state.stars > (stars.length || 1)) { while (stars.length < s.state.stars) stars.push(dayOf(s.state.tick)); }
    if (d % 50 === 49) {
      const st = s.state.units.filter((u) => u.rented && s.hasStress(u)).map((u) => s.unitStress(u));
      const avg = st.reduce((a, b) => a + b, 0) / (st.length || 1);
      log.push(
        `Tag ${dayOf(s.state.tick)} | ${Math.round(s.state.cash / 1000)}k | ${s.population} Bew. | ` +
          `${s.count('office')}B ${s.count('condo')}W ${s.count('food')}I ${s.count('hotel')}H(${s.state.units.filter((u) => u.dirty).length}) ${s.count('shop', true)}L | ${cars} Kab. | Et. ${top} | ` +
          `Stress ${avg.toFixed(0)} max ${Math.max(0, ...st)} | Auftrag ${s.state.mission.step} ${s.state.mission.key} | ★${s.state.stars} Müll ${s.state.trash} VIP ${s.state.vip.ok} ${s.state.vip.last} | ${shafts.length} Schächte ${s.state.people.length} Pers.`,
      );
    }
  }
  return { log, stars, twoStars, threeStars, population: s.population };
}
