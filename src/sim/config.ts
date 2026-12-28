/** Alle Stellschrauben des Spiels. Geld in Dollar, Breiten in Kacheln, Zeit in Ticks. */

export const TICKS_PER_DAY = 2600;
export const DAYS_PER_QUARTER = 3;
export const PLOT = 48;
export const MAX_FLOOR = 29;
export const START_CASH = 1_000_000;
export const FLOOR_TILE_COST = 500;

export type RoomType = 'office' | 'condo' | 'food';
export type BuildType = RoomType | 'stairs' | 'elevator' | 'lobby';

export interface BuildDef {
  name: string;
  w: number;
  cost: number;
  /** Miete pro Quartal (Büro) bzw. Kaufpreis (Wohnung), günstig bis teuer. */
  prices?: number[];
  people?: number;
  info: string;
}

export const DEFS: Record<BuildType, BuildDef> = {
  office: { name: 'Büro', w: 6, cost: 40_000, prices: [2_000, 5_000, 10_000, 15_000], people: 6, info: 'Bringt jedes Quartal Miete' },
  condo: { name: 'Wohnung', w: 8, cost: 80_000, prices: [60_000, 90_000, 120_000, 160_000], people: 3, info: 'Wird einmalig verkauft' },
  food: { name: 'Imbiss', w: 8, cost: 100_000, info: 'Verdient an hungrigen Gästen' },
  stairs: { name: 'Treppe', w: 4, cost: 5_000, info: 'Verbindet zwei Etagen' },
  elevator: { name: 'Aufzug', w: 3, cost: 200_000, info: 'Verbindet viele Etagen' },
  lobby: { name: 'Lobby', w: 4, cost: 20_000, info: 'Macht den Turm breiter' },
};

export const DEFAULT_TIER = 2;
/** Aufschlag auf den Stress je Preisstufe. Stufe 0 macht Mieter immer zufrieden. */
export const TIER_STRESS = [-1000, -30, 0, 30];
export const TIER_DEMAND = [1, 0.7, 0.4, 0.15];

export const STRESS_TENSE = 80;
export const STRESS_HIGH = 120;
/** Ab hier gilt eine Einheit am Tagesende als unzufrieden. */
export const STRESS_LEAVE = 150;
export const STRESS_CAP = 300;
export const BAD_DAYS_TO_LEAVE = 2;
/** Höchstens dieser Anteil der Mieter zieht an einem Tag aus, die gestresstesten zuerst. */
export const MAX_LEAVE_SHARE = 0.15;

export const WALK_SPEED = 0.25;
export const STAIR_TICKS = 24;
export const STAIR_STRESS = 35;
/** So viele Etagen am Stück laufen Leute höchstens. */
export const MAX_STAIRS = 4;

export const CAR_SPEED = 0.25;
export const CAR_CAPACITY = 12;
export const CAR_COST = 80_000;
export const MAX_CARS = 6;
export const DOOR_TICKS = 12;

export const UPKEEP = { car: 10_000 };
/** Anteil des Kaufpreises, den man beim Auszug zurückzahlt. */
export const REFUND = 0.5;
export const FOOD_SEATS = 14;
export const FOOD_BASE = -3_000;
export const FOOD_PER_GUEST = 220;
export const FOOD_MAX = 6_000;

export const STAR2_POPULATION = 300;
