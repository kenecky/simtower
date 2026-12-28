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
export function place(s: Sim, t: BuildType, from = 1, to = 29): number | null {
  for (let f = from; f <= to; f++) {
    for (let x = s.plot.l; x < s.plot.r; x++) {
      // Platz für weitere Schächte freihalten
      if (SHAFTS.some((c) => x < c + 3 && x + DEFS[t].w > c)) continue;
      const c = s.check(t, f, x);
      const id = c.ok && !c.warn ? s.build(t, f, x) : null;
      if (id) return id;
    }
  }
  return null;
}

const SHAFT2 = 26;
const SHAFTS = [SHAFT2, 43, 3, 0];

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
  if (opt.elevators) s.build('elevator', 0, 23);
  s.build('stairs', 0, 12);
  for (let d = 0; d < days * 10; d++) {
    const pop = s.population;
    const shafts = s.state.shafts;
    const cars = shafts.reduce((a, e) => a + e.cars.length, 0);
    const top = Math.max(1, ...s.state.units.map((u) => u.f));
    for (const e of shafts) {
      while (e.hi < top + 1 && s.extend(e.id, 1));
    }
    if (shafts.length === 1 && pop > 110 && s.state.cash > 260_000) s.build('elevator', 0, SHAFT2);
    if (s.state.stars >= 2 && s.state.cash > 330_000) {
      const { l, r } = s.state.floors[0];
      const pub = shafts.filter((e) => !e.service).length;
      const full = s.avgStress > 85;
      if (pub === 2 && full && r >= 46) s.build('elevator', 0, 43);
      if (pub === 3 && full && l <= 3) s.build('elevator', 0, 3);
      if (pub === 4 && full && l <= 0) s.build('elevator', 0, 0);
      if (!s.count('security') && s.state.mission.step > 14) place(s, 'security', 8);
      if (!s.count('cleaning')) place(s, 'cleaning', 6);
      if (s.count('hotel') < 24) for (let i = 0; i < 3; i++) place(s, 'hotel', 6);
      if (s.count('shop') < 3) place(s, 'shop');
      if (!s.count('restaurant')) place(s, 'restaurant');
    }
    if (shafts.length && (pop > cars * opt.perCar || (s.state.stars > 1 && s.avgStress > 100 && d % 5 === 0)) && s.state.cash > 90_000) {
      const e = shafts.filter((e) => !e.service).reduce((a, b) => (b.cars.length < a.cars.length ? b : a));
      s.addCar(e.id);
    }
    if (s.state.cash > 300_000) {
      const { l, r } = s.state.floors[0];
      if (!s.build('lobby', 0, l - 4)) s.build('lobby', 0, r);
    }
    // Mit genug Geld senkt er die Miete dort, wo der Stress hoch ist.
    if (s.state.stars > 1 && s.state.cash > 800_000) for (const u of s.state.units) if (u.type === 'office' && u.rented && s.unitStress(u) > 130) s.setTier(u.id, 1);
    if (s.count('food') * 45 < pop && s.state.cash > 130_000) place(s, 'food');
    for (let i = 0; i < 3 && s.state.cash > 150_000; i++) {
      const vacant = s.state.units.filter((u) => !u.rented && u.type !== 'hotel' && u.type !== 'shop').length;
      if (vacant < 6) place(s, s.count('office') * 0.8 < s.count('condo') ? 'office' : 'condo');
    }
    run(s, TICKS_PER_DAY / 10);
    if (s.state.stars >= 2 && !twoStars) twoStars = dayOf(s.state.tick);
    if (s.state.stars === 3 && !threeStars) threeStars = dayOf(s.state.tick);
    if (d % 30 === 29) {
      const st = s.state.units.filter((u) => u.rented && s.hasStress(u)).map((u) => s.unitStress(u));
      const avg = st.reduce((a, b) => a + b, 0) / (st.length || 1);
      log.push(
        `Tag ${dayOf(s.state.tick)} | ${Math.round(s.state.cash / 1000)}k | ${s.population} Bew. | ` +
          `${s.count('office')}B ${s.count('condo')}W ${s.count('food')}I ${s.count('hotel')}H(${s.state.units.filter((u) => u.dirty).length}) ${s.count('shop', true)}L | ${cars} Kab. | Et. ${top} | ` +
          `Stress ${avg.toFixed(0)} max ${Math.max(0, ...st)} | Auftrag ${s.state.mission.step}`,
      );
    }
  }
  return { log, twoStars, threeStars, population: s.population };
}
