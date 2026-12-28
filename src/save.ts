import { Sim } from './sim/sim';
import type { GameState } from './sim/types';

const KEY = 'mein-turm-1';

/** Prüft einen fremden Spielstand, bevor er geladen wird. */
export function parseSave(text: string): GameState | null {
  try {
    const s = JSON.parse(text) as GameState;
    if (s?.v !== 1 || ![s.floors, s.units, s.shafts, s.stairs, s.people].every(Array.isArray) || !s.floors.length) return null;
    if (![s.tick, s.cash, s.seed, s.stars, s.nextId].every(Number.isFinite)) return null;
    const probe = new Sim(structuredClone(s));
    for (let i = 0; i < 50; i++) probe.tick();
    return s;
  } catch {
    return null;
  }
}

/** Speichert im Browser. Ist das gesperrt, läuft das Spiel ohne Speichern weiter. */
export function save(sim: Sim): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(sim.state));
    return true;
  } catch {
    return false;
  }
}
export function load(): GameState | null {
  try {
    const t = localStorage.getItem(KEY);
    return t ? parseSave(t) : null;
  } catch {
    return null;
  }
}
