/** Alle Stellschrauben des Spiels. Geld in Dollar, Breiten in Kacheln, Zeit in Ticks. */

export const TICKS_PER_DAY = 2600;
export const DAYS_PER_QUARTER = 3;
/** Bauplatz in Kacheln. Mit dem 2. Stern wächst er zu beiden Seiten. */
export const plotOf = (stars: number) => (stars >= 3 ? { l: -26, r: 74 } : stars === 2 ? { l: -14, r: 62 } : { l: -2, r: 50 });
/** Höchste Etage je nach Sternen */
export const maxFloorOf = (stars: number) => (stars >= 4 ? 59 : stars === 3 ? 44 : 29);
export const START_CASH = 1_000_000;
export const FLOOR_TILE_COST = 500;

export type RoomType = 'office' | 'condo' | 'food' | 'hotel' | 'shop' | 'restaurant' | 'cleaning' | 'security';
export type BuildType = RoomType | 'stairs' | 'escalator' | 'elevator' | 'service' | 'lobby';

export interface BuildDef {
  name: string;
  w: number;
  cost: number;
  /** Miete pro Quartal (Büro) bzw. Kaufpreis (Wohnung), günstig bis teuer. */
  prices?: number[];
  people?: number;
  /** Plätze für Gäste */
  seats?: number;
  /** ab so vielen Sternen baubar */
  star?: number;
  /** Lärm für ruhige Räume daneben */
  noise?: number;
  /** Unterhalt pro Quartal */
  upkeep?: number;
  info: string;
}

export const DEFS: Record<BuildType, BuildDef> = {
  office: { name: 'Büro', w: 6, cost: 40_000, prices: [2_000, 5_000, 10_000, 15_000], people: 6, noise: 12, info: 'Bringt jedes Quartal Miete' },
  condo: { name: 'Wohnung', w: 8, cost: 80_000, prices: [60_000, 90_000, 120_000, 160_000], people: 3, info: 'Wird einmalig verkauft' },
  food: { name: 'Imbiss', w: 8, cost: 100_000, seats: 14, noise: 25, info: 'Verdient an hungrigen Gästen' },
  hotel: { name: 'Hotelzimmer', w: 4, cost: 50_000, prices: [2_000, 4_000, 7_000, 10_000], people: 2, star: 2, info: 'Zahlt pro Nacht, braucht Reinigung' },
  shop: { name: 'Laden', w: 8, cost: 120_000, prices: [8_000, 16_000, 26_000, 38_000], seats: 12, star: 2, noise: 15, info: 'Hohe Miete, braucht Kunden' },
  restaurant: { name: 'Restaurant', w: 10, cost: 200_000, seats: 22, star: 2, noise: 30, info: 'Verdient am Abend' },
  cleaning: { name: 'Reinigung', w: 6, cost: 60_000, star: 2, upkeep: 8_000, info: 'Macht Hotelzimmer sauber' },
  security: { name: 'Sicherheit', w: 6, cost: 100_000, star: 2, upkeep: 15_000, info: 'Schützt vor Dieben' },
  stairs: { name: 'Treppe', w: 4, cost: 5_000, info: 'Verbindet zwei Etagen' },
  escalator: { name: 'Rolltreppe', w: 4, cost: 25_000, star: 2, upkeep: 2_000, info: 'Schneller und bequemer als Treppen' },
  elevator: { name: 'Aufzug', w: 3, cost: 200_000, info: 'Verbindet viele Etagen' },
  service: { name: 'Personallift', w: 3, cost: 120_000, star: 2, info: 'Nur für die Reinigung' },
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
export const ESC_TICKS = 14;
export const ESC_STRESS = 10;
/** So viele Etagen am Stück laufen Leute höchstens. */
export const MAX_STAIRS = 4;

export const CAR_SPEED = 0.25;
export const CAR_CAPACITY = 12;
export const CAR_COST = 80_000;
export const MAX_CARS = 6;
export const DOOR_TICKS = 12;

export const UPKEEP = { car: 10_000, serviceCar: 5_000 };
/** Anteil des Kaufpreises, den man beim Auszug zurückzahlt. */
export const REFUND = 0.5;
export const FOOD_BASE = -3_000;
export const FOOD_PER_GUEST = 220;
export const FOOD_MAX = 6_000;

export const DINER_BASE = -8_000;
export const DINER_PER_GUEST = 450;
export const DINER_MAX = 16_000;
/** So viele Kunden am Tag erwartet ein Laden je Preisstufe. */
export const SHOP_MIN = [0, 8, 14, 24];
export const CLEANERS = 3;
export const CLEAN_TICKS = 70;
/** So viele Etagen darüber und darunter schützt ein Sicherheitsdienst. */
export const GUARD_RANGE = 10;
export const THEFT_CHANCE = 0.3;
/** Lärm wirkt bis zu dieser Entfernung in Kacheln auf derselben Etage. */
export const NOISE_RANGE = 3;

export const STAR2_POPULATION = 300;
export const STAR3_POPULATION = 500;
