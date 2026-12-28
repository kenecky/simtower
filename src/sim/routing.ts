import { MAX_STAIRS } from './config';
import type { GameState } from './types';

export interface Hop { k: 'stairs' | 'elevator'; to: number }

/**
 * Kürzeste Wege zwischen allen Etagen. Zustand ist (Etage, bereits gelaufene
 * Treppen am Stück), damit niemand mehr als MAX_STAIRS Etagen läuft.
 */
export class Routes {
  private table: (Hop | null)[][] = [];

  constructor(s: GameState) {
    const n = s.floors.length;
    const stairs = new Set(s.stairs.map((t) => t.f));
    const K = MAX_STAIRS + 1;
    for (let from = 0; from < n; from++) {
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
            first[v] = first[u] ?? { k, to };
          }
        };
        if (walked < MAX_STAIRS) {
          if (stairs.has(f) && f + 1 < n) relax(f + 1, walked + 1, 60, 'stairs');
          if (stairs.has(f - 1)) relax(f - 1, walked + 1, 60, 'stairs');
        }
        for (const e of s.shafts) {
          if (f < e.lo || f > e.hi) continue;
          for (let to = e.lo; to <= e.hi; to++) if (to !== f) relax(to, 0, 80 + 6 * Math.abs(to - f), 'elevator');
        }
      }
      this.table[from] = Array.from({ length: n }, (_, to) => {
        let best = -1;
        for (let w = 0; w < K; w++) {
          const i = to * K + w;
          if (dist[i] < Infinity && (best < 0 || dist[i] < dist[best])) best = i;
        }
        return best < 0 ? null : first[best];
      });
    }
  }

  next(from: number, to: number): Hop | null {
    return this.table[from]?.[to] ?? null;
  }
  reachable(from: number, to: number): boolean {
    return from === to || this.next(from, to) !== null;
  }
}
