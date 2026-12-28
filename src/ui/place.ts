import { DEFS, type BuildType } from '../sim/config';
import type { Sim } from '../sim/sim';
import type { Ghost } from '../render/view';

/** Passt eine Fingerposition an das Raster an. x ist die Mitte des Bauteils. */
export function ghostAt(sim: Sim, type: BuildType, f: number, cx: number, side?: 'l' | 'r'): Ghost {
  const w = DEFS[type].w;
  let x = Math.max(sim.plot.l, Math.min(sim.plot.r - w, Math.round(cx - w / 2)));
  const fl = sim.state.floors;
  if (type === 'elevator' || type === 'service') f = 0;
  else if (type === 'lobby') {
    f = 0;
    const left = fl[0].l - w;
    x = side ? (side === 'l' ? left : fl[0].r) : (cx < (fl[0].l + fl[0].r) / 2 && left >= sim.plot.l) || fl[0].r + w > sim.plot.r ? left : fl[0].r;
  } else f = Math.max(type === 'stairs' || type === 'escalator' ? 0 : 1, Math.min(fl.length, f));
  return { type, f, x, check: sim.check(type, f, x) };
}

/** Sucht den nächsten freien Platz rund um eine Stelle, zuerst auf derselben Etage. */
export function nearestSpot(sim: Sim, type: BuildType, f: number, cx: number): Ghost {
  let best: Ghost | null = null;
  let cost = Infinity;
  if (type !== 'lobby') {
    const w = DEFS[type].w;
    const steps = type === 'stairs' || type === 'escalator';
    const top = type === 'elevator' || type === 'service' ? 0 : sim.state.floors.length;
    for (let y = 0; y <= top; y++) for (let x = sim.plot.l; x <= sim.plot.r - w; x++) {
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
