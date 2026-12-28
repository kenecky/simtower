import type { RoomType } from './config';

export type CauseKind = 'noise' | 'elevator' | 'stairs' | 'noroute' | 'sick';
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
  /** Kino: Alter des Films in Tagen und ob es ein großer Film ist */
  film?: number;
  hit?: boolean;
}

export type Goal = number; // Einheit-ID, 0 = nach draußen, -1 = Imbiss, -2 = Restaurant, -3 = Laden, -4 = Kino, -5 = Klinik

export type Leg =
  | { k: 'final' }
  | { k: 'stairs'; id: number; to: number }
  | { k: 'elevator'; id: number; to: number };

export interface Person {
  id: number;
  kind: 'worker' | 'resident' | 'guest' | 'hotel' | 'staff' | 'vip';
  /** Zuhause bzw. Arbeitsplatz; 0 bei Gästen */
  unit: number;
  seat: number;
  /** Parkhaus oder U-Bahn, durch die die Person kommt und geht; 0 = Straße */
  gate: number;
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
  /** hält nur in Lobbys und unter der Erde */
  express: boolean;
  /** Wo leere Kabinen morgens, mittags und abends warten: 0 egal, 1 unten, 2 verteilt, 3 oben */
  plan: [number, number, number];
}

export interface Stairs { id: number; x: number; f: number; esc: boolean }

export type LedgerKey = 'rent' | 'sales' | 'food' | 'hotel' | 'shops' | 'fun' | 'rewards' | 'build' | 'upkeep' | 'loss';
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
  /** Untergeschosse, das oberste zuerst */
  under: { l: number; r: number }[];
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
  /** nächster Auftrag aus der Liste ab 3 Sternen */
  adv: number;
  /** Tage, an denen Müll liegen blieb (0 bis 10) */
  trash: number;
  /** Tage der nächsten Zwischenfälle */
  danger: { fire: number; bomb: number };
  fire: { units: { id: number; t: number }[]; help: number; lost: number } | null;
  bomb: { unit: number; until: number; lo: number; hi: number } | null;
  /** Nummern der gefundenen Schätze */
  finds: number[];
  /** Tag der gelungenen Eröffnung der Sternwarte, sonst 0 */
  finale: number;
  vip: { day: number; ok: boolean; worst: number; last: string };
}

export type SimEvent =
  | { k: 'money'; amount: number; f: number; x: number }
  | { k: 'alert'; text: string; f?: number; x?: number; shaft?: number; unit?: number; vip?: boolean; tone: 'bad' | 'good' | 'info' }
  | { k: 'movein' }
  | { k: 'quarter'; ledger: Ledger }
  | { k: 'mission'; text: string; reward: number }
  | { k: 'star'; stars: number }
  | { k: 'fire'; unit: number; guarded: boolean }
  | { k: 'bomb'; price: number; lo: number; hi: number }
  | { k: 'boom'; lost: number }
  | { k: 'find'; name: string; worth: number }
  | { k: 'finale' };
