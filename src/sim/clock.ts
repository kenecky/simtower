import { DAYS_PER_QUARTER, TICKS_PER_DAY } from './config';

export const tod = (tick: number) => tick % TICKS_PER_DAY;
export const dayOf = (tick: number) => Math.floor(tick / TICKS_PER_DAY) + 1;
/** Zwei Werktage, dann ein Wochenendtag. */
export const isWeekend = (tick: number) => (dayOf(tick) - 1) % DAYS_PER_QUARTER === DAYS_PER_QUARTER - 1;
export const quarterOf = (tick: number) => Math.floor((dayOf(tick) - 1) / DAYS_PER_QUARTER) + 1;

/**
 * Die Uhr läuft ungleichmäßig, wie im Original: Morgen und Mittag bekommen mehr
 * Spielzeit als die Nacht. Der Tag beginnt um 7 Uhr.
 */
const MARKS: [tick: number, hour: number][] = [
  [0, 7], [400, 12], [1200, 13], [1600, 17], [2000, 21], [2400, 25], [2600, 31],
];
export function hourOf(tick: number): number {
  const t = tod(tick);
  for (let i = 1; i < MARKS.length; i++) {
    const [t1, h1] = MARKS[i];
    const [t0, h0] = MARKS[i - 1];
    if (t < t1) return (h0 + ((t - t0) / (t1 - t0)) * (h1 - h0)) % 24;
  }
  return 7;
}
export function clockText(tick: number): string {
  const h = hourOf(tick);
  const m = Math.floor((h % 1) * 60);
  return `${Math.floor(h)}:${String(m).padStart(2, '0')}`;
}
/** Name einer Etage für Texte, auch unter der Erde */
export const floorName = (f: number) => (f === 0 ? 'Lobby' : f < 0 ? `UG ${-f}` : `Etage ${f}`);
