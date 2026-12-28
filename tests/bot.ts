import { Sim } from '../src/sim/sim';
import { DEFS, PLOT, TICKS_PER_DAY, type BuildType } from '../src/sim/config';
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
    for (let x = 0; x < PLOT; x++) {
      // Platz für den zweiten Schacht freihalten
      if (x < SHAFT2 + 3 && x + DEFS[t].w > SHAFT2) continue;
      const id = s.check(t, f, x).ok ? s.build(t, f, x) : null;
      if (id) return id;
    }
  }
  return null;
}

const SHAFT2 = 26;

export interface BotOptions {
  /** Bewohner je Kabine, bevor der Test-Spieler nachrüstet */
  perCar: number;
  elevators: boolean;
}

/** Einfacher automatischer Spieler für Balance-Tests. */
export function play(s: Sim, days: number, opt: BotOptions) {
  const log: string[] = [];
  let twoStars = 0;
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
    if (shafts.length && pop > cars * opt.perCar && s.state.cash > 90_000) {
      const e = shafts.reduce((a, b) => (b.cars.length < a.cars.length ? b : a));
      s.addCar(e.id);
    }
    if (s.state.cash > 300_000) {
      const { l, r } = s.state.floors[0];
      if (!s.build('lobby', 0, l - 4)) s.build('lobby', 0, r);
    }
    if (s.count('food') * 45 < pop && s.state.cash > 130_000) place(s, 'food');
    for (let i = 0; i < 3 && s.state.cash > 150_000; i++) {
      const vacant = s.state.units.filter((u) => !u.rented).length;
      if (vacant < 6) place(s, s.count('office') * 0.8 < s.count('condo') ? 'office' : 'condo');
    }
    run(s, TICKS_PER_DAY / 10);
    if (s.state.stars === 2 && !twoStars) twoStars = dayOf(s.state.tick);
    if (d % 30 === 29) {
      const st = s.state.units.filter((u) => u.rented && u.type !== 'food').map((u) => s.unitStress(u));
      const avg = st.reduce((a, b) => a + b, 0) / (st.length || 1);
      log.push(
        `Tag ${dayOf(s.state.tick)} | ${Math.round(s.state.cash / 1000)}k | ${s.population} Bew. | ` +
          `${s.count('office')}B ${s.count('condo')}W ${s.count('food')}I | ${cars} Kab. | Et. ${top} | ` +
          `Stress ${avg.toFixed(0)} max ${Math.max(0, ...st)} | Auftrag ${s.state.mission.step}`,
      );
    }
  }
  return { log, twoStars, population: s.population };
}
