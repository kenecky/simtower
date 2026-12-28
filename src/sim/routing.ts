import { MAX_STAIRS } from './config';
import type { GameState, Shaft } from './types';

export interface Hop { k: 'stairs' | 'elevator'; to: number }

/** Hält der Schacht auf dieser Etage? Expressaufzüge halten nur in Lobbys und unter der Erde. */
export const stopsAt = (e: Shaft, f: number, sky: Set<number>) => f >= e.lo && f <= e.hi && (!e.express || f <= 0 || sky.has(f));

const K = MAX_STAIRS + 1;

/**
 * Kürzeste Wege zwischen allen Etagen. Zustand ist (Etage, bereits gelaufene
 * Treppen am Stück), damit niemand mehr als MAX_STAIRS Etagen läuft.
 * Jede Startetage wird erst berechnet, wenn jemand sie braucht.
 */
export class Routes {
  private table: (Hop | null)[][] = [];
  private stairs = new Map<number, number>();
  /** je Etage: erreichbare Etagen mit Kosten */
  private lifts: { to: number; cost: number }[][] = [];
  private base: number;
  private n: number;

  /** staff: Personal darf auch den Personallift nutzen. */
  constructor(s: GameState, sky: Set<number>, staff = false) {
    this.base = s.under.length;
    this.n = s.floors.length + this.base;
    for (const t of s.stairs) this.stairs.set(t.f + this.base, Math.min(this.stairs.get(t.f + this.base) ?? 99, t.esc ? 35 : 60));
    this.lifts = Array.from({ length: this.n }, () => []);
    for (const e of s.shafts) {
      if (e.service && !staff) continue;
      const stops: number[] = [];
      for (let f = e.lo; f <= e.hi; f++) if (stopsAt(e, f, sky)) stops.push(f + this.base);
      for (const a of stops) for (const b of stops) if (a !== b) this.lifts[a].push({ to: b, cost: 80 + (e.express ? 2 : 6) * Math.abs(a - b) });
    }
  }

  private row(from: number): (Hop | null)[] {
    const { n, stairs } = this;
    const dist = new Array(n * K).fill(Infinity);
    const first: (Hop | null)[] = new Array(n * K).fill(null);
    const done = new Array(n * K).fill(false);
    dist[from * K] = 0;
    for (;;) {
      let u = -1;
      for (let i = 0; i < dist.length; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0) break;
      done[u] = true;
      const f = Math.floor(u / K);
      const walked = u % K;
      const relax = (to: number, w: number, cost: number, k: Hop['k']) => {
        const v = to * K + w;
        if (dist[u] + cost < dist[v]) {
          dist[v] = dist[u] + cost;
          first[v] = first[u] ?? { k, to: to - this.base };
        }
      };
      if (walked < MAX_STAIRS) {
        if (stairs.has(f) && f + 1 < n) relax(f + 1, walked + 1, stairs.get(f)!, 'stairs');
        if (stairs.has(f - 1)) relax(f - 1, walked + 1, stairs.get(f - 1)!, 'stairs');
      }
      for (const l of this.lifts[f]) relax(l.to, 0, l.cost, 'elevator');
    }
    return Array.from({ length: n }, (_, to) => {
      let best = -1;
      for (let w = 0; w < K; w++) {
        const i = to * K + w;
        if (dist[i] < Infinity && (best < 0 || dist[i] < dist[best])) best = i;
      }
      return best < 0 ? null : first[best];
    });
  }

  next(from: number, to: number): Hop | null {
    const a = from + this.base;
    const b = to + this.base;
    if (a < 0 || a >= this.n || b < 0 || b >= this.n) return null;
    return (this.table[a] ??= this.row(a))[b];
  }
  reachable(from: number, to: number): boolean {
    return from === to || this.next(from, to) !== null;
  }
}
