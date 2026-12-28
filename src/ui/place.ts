import { DEFS, PLOT, type BuildType } from '../sim/config';
import type { Sim } from '../sim/sim';
import type { Ghost } from '../render/view';

/** Passt eine Fingerposition an das Raster an. x ist die Mitte des Bauteils. */
export function ghostAt(sim: Sim, type: BuildType, f: number, cx: number): Ghost {
  const w = DEFS[type].w;
  let x = Math.max(0, Math.min(PLOT - w, Math.round(cx - w / 2)));
  const fl = sim.state.floors;
  if (type === 'elevator') f = 0;
  else if (type === 'lobby') {
    f = 0;
    const left = fl[0].l - w;
    x = (cx < (fl[0].l + fl[0].r) / 2 && left >= 0) || fl[0].r + w > PLOT ? left : fl[0].r;
  } else f = Math.max(type === 'stairs' ? 0 : 1, Math.min(fl.length, f));
  return { type, f, x, check: sim.check(type, f, x) };
}

/** Sucht den nächsten freien Platz rund um eine Stelle, zuerst auf derselben Etage. */
export function nearestSpot(sim: Sim, type: BuildType, f: number, cx: number): Ghost {
  let best: Ghost | null = null;
  let cost = Infinity;
  if (type !== 'lobby') {
    const w = DEFS[type].w;
    const top = type === 'elevator' ? 0 : sim.state.floors.length;
    for (let y = 0; y <= top; y++) for (let x = 0; x <= PLOT - w; x++) {
      const c = Math.abs(y - f) * 30 + Math.abs(x + w / 2 - cx) + (type === 'stairs' && sim.state.stairs.some((t) => t.f === y) ? 80 : 0);
      if (c >= cost) continue;
      const check = sim.check(type, y, x);
      if (check.ok) { best = { type, f: y, x, check }; cost = c; }
    }
  }
  return best ?? ghostAt(sim, type, f, cx);
}
