import { DEFS, DEPTH, type BuildType } from '../sim/config';
import { isLiftType, type Sim } from '../sim/sim';
import type { Ghost } from '../render/view';

/** Passt eine Fingerposition an das Raster an. x ist die Mitte des Bauteils. */
export function ghostAt(sim: Sim, type: BuildType, f: number, cx: number, side?: 'l' | 'r'): Ghost {
  const w = DEFS[type].w;
  let x = Math.max(sim.plot.l, Math.min(sim.plot.r - w, Math.round(cx - w / 2)));
  const fl = sim.state.floors;
  if (isLiftType(type)) f = sim.state.stars < 3 ? 0 : Math.max(0, Math.min(fl.length - 1, f));
  else if (type === 'lobby') {
    f = 0;
    const left = fl[0].l - w;
    x = side ? (side === 'l' ? left : fl[0].r) : (cx < (fl[0].l + fl[0].r) / 2 && left >= sim.plot.l) || fl[0].r + w > sim.plot.r ? left : fl[0].r;
  } else if (DEFS[type].under) f = type === 'metro' ? -DEPTH : Math.max(-DEPTH, Math.min(-1, f));
  else f = Math.max(type === 'stairs' || type === 'escalator' ? -sim.state.under.length : 1, Math.min(fl.length, f));
  return { type, f, x, check: sim.check(type, f, x) };
}

/** Sucht den nächsten freien Platz rund um eine Stelle, zuerst auf derselben Etage. */
export function nearestSpot(sim: Sim, type: BuildType, f: number, cx: number): Ghost {
  let best: Ghost | null = null;
  let cost = Infinity;
  if (type !== 'lobby') {
    const w = DEFS[type].w;
    const steps = type === 'stairs' || type === 'escalator';
    // Aufzüge starten in einer Lobby, Unterirdisches liegt unten.
    const rows = isLiftType(type) ? [0, ...sim.sky] : DEFS[type].under ? (type === 'metro' ? [-DEPTH] : [-1, -2, -3])
      : Array.from({ length: sim.state.floors.length + 1 + (steps ? sim.state.under.length : 0) }, (_, i) => i - (steps ? sim.state.under.length : 0));
    for (const y of rows) for (let x = sim.plot.l; x <= sim.plot.r - w; x++) {
      const c = Math.abs(y - f) * 30 + Math.abs(x + w / 2 - cx) + (steps && sim.state.stairs.some((t) => t.f === y) ? 80 : 0);
      if (c >= cost) continue;
      const check = sim.check(type, y, x);
      // Lieber etwas weiter weg als neben lauten Nachbarn
      if (check.ok && check.warn && c + 40 >= cost) continue;
      if (check.ok) { best = { type, f: y, x, check }; cost = c + (check.warn ? 40 : 0); }
    }
  }
  return best ?? ghostAt(sim, type, f, cx);
}
