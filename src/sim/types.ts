import type { RoomType } from './config';

export type CauseKind = 'noise' | 'elevator' | 'stairs' | 'noroute';
export interface Cause { kind: CauseKind; shaft?: number }

export interface Unit {
  id: number;
  type: RoomType;
  f: number;
  x: number;
  w: number;
  tier: number;
  /** vermietet, verkauft bzw. geöffnet */
  rented: boolean;
  /** Tage in Folge mit zu viel Stress */
  bad: number;
  /** gab es seit der letzten Bewertung neue Wege? */
  fresh: boolean;
  /** frühestens ab diesem Tick wieder vermietbar */
  coolUntil: number;
  paid: number;
  /** Wohnung wurde schon einmal verkauft und bringt nur noch die Hälfte */
  used: boolean;
  guests: number;
  guestsYesterday: number;
  seats: number;
  /** Hotelzimmer muss gereinigt werden */
  dirty: boolean;
  /** Hotel: Zufriedenheit der letzten Gäste als Stresswert */
  score: number;
}

export type Goal = number; // Einheit-ID, 0 = nach draußen, -1 = Imbiss, -2 = Restaurant, -3 = Laden

export type Leg =
  | { k: 'final' }
  | { k: 'stairs'; id: number; to: number }
  | { k: 'elevator'; id: number; to: number };

export interface Person {
  id: number;
  kind: 'worker' | 'resident' | 'guest' | 'hotel' | 'staff';
  /** Zuhause bzw. Arbeitsplatz; 0 bei Gästen */
  unit: number;
  seat: number;
  f: number;
  x: number;
  st: 'out' | 'in' | 'walk' | 'wait' | 'ride' | 'stairs';
  /** Einheit, in der die Person gerade ist (0 = keine) */
  at: number;
  goal: Goal;
  plan: { t: number; g: Goal }[];
  leg: Leg | null;
  legX: number;
  timer: number;
  t0: number;
  /** Reisezeit des laufenden Weges */
  el: number;
  /** gleitender Durchschnitt aller Wege */
  avg: number;
  trips: number;
  cause: Cause | null;
}

export interface Car {
  p: number;
  d: -1 | 0 | 1;
  door: number;
  r: number[];
}

export interface Call { f: number; d: -1 | 1; car: number }

export interface Shaft {
  id: number;
  no: number;
  x: number;
  lo: number;
  hi: number;
  cars: Car[];
  q: Record<string, number[]>;
  calls: Call[];
  wait: number;
  /** nur für Personal */
  service: boolean;
}

export interface Stairs { id: number; x: number; f: number; esc: boolean }

export type LedgerKey = 'rent' | 'sales' | 'food' | 'hotel' | 'shops' | 'rewards' | 'build' | 'upkeep' | 'loss';
export type Ledger = Record<LedgerKey, number>;

export interface MissionState {
  /** Schritt der Einführung; danach laufende Nummer */
  step: number;
  key: string;
  goal: number;
  base: number;
  reward: number;
}

export interface GameState {
  v: 1;
  seed: number;
  tick: number;
  cash: number;
  stars: number;
  nextId: number;
  nextShaft: number;
  floors: { l: number; r: number }[];
  units: Unit[];
  shafts: Shaft[];
  stairs: Stairs[];
  people: Person[];
  ledger: Ledger;
  lastLedger: Ledger | null;
  /** Abgeschlossene Quartale, neueste zuerst */
  history: { q: number; run: number; build: number }[];
  totals: { sold: number; guests: number; best: number; nights: number; customers: number };
  mission: MissionState;
}

export type SimEvent =
  | { k: 'money'; amount: number; f: number; x: number }
  | { k: 'alert'; text: string; f?: number; x?: number; shaft?: number; unit?: number; tone: 'bad' | 'good' | 'info' }
  | { k: 'movein' }
  | { k: 'quarter'; ledger: Ledger }
  | { k: 'mission'; text: string; reward: number }
  | { k: 'star'; stars: number };
