/** Alle Stellschrauben des Spiels. Geld in Dollar, Breiten in Kacheln, Zeit in Ticks. */

export const TICKS_PER_DAY = 2600;
export const DAYS_PER_QUARTER = 3;
/** Bauplatz in Kacheln. Mit dem 2. Stern wächst er zu beiden Seiten. */
export const plotOf = (stars: number) => (stars >= 3 ? { l: -26, r: 74 } : stars === 2 ? { l: -14, r: 62 } : { l: -2, r: 50 });
/** Höchste Etage je nach Sternen */
export const maxFloorOf = (stars: number) => (stars >= 5 ? 101 : stars === 4 ? 59 : stars === 3 ? 44 : 29);
export const START_CASH = 1_000_000;
export const FLOOR_TILE_COST = 500;

export type RoomType = 'office' | 'condo' | 'food' | 'hotel' | 'shop' | 'restaurant' | 'cleaning' | 'security'
  | 'cinema' | 'party' | 'clinic' | 'parking' | 'recycling' | 'metro' | 'skylobby' | 'observatory';
export type BuildType = RoomType | 'stairs' | 'escalator' | 'elevator' | 'service' | 'express' | 'lobby' | 'frame';

export interface BuildDef {
  name: string;
  w: number;
  /** Höhe in Etagen, sonst 1 */
  h?: number;
  /** gehört unter die Erde */
  under?: boolean;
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
  clinic: { name: 'Klinik', w: 8, cost: 150_000, seats: 12, star: 3, upkeep: 12_000, info: 'Hilft, wenn jemand krank wird' },
  cinema: { name: 'Kino', w: 14, h: 2, cost: 400_000, seats: 40, star: 3, noise: 30, info: 'Braucht ab und zu einen neuen Film' },
  party: { name: 'Partysaal', w: 12, h: 2, cost: 350_000, seats: 40, star: 4, noise: 40, info: 'Viele Gäste auf einmal' },
  parking: { name: 'Parkhaus', w: 12, under: true, cost: 100_000, star: 3, upkeep: 3_000, info: 'Büros zahlen mehr Miete' },
  recycling: { name: 'Recycling', w: 10, under: true, cost: 200_000, star: 3, upkeep: 12_000, info: 'Für je 500 Bewohner' },
  metro: { name: 'U-Bahn', w: 16, under: true, cost: 1_000_000, star: 4, upkeep: 30_000, info: 'Bringt viele Gäste' },
  skylobby: { name: 'Umsteige-Lobby', w: 8, cost: 100_000, star: 3, info: 'Halt für Expressaufzüge' },
  observatory: { name: 'Sternwarte', w: 12, h: 2, cost: 3_000_000, seats: 60, star: 5, info: 'Das große Finale im 100. Stock' },
  stairs: { name: 'Treppe', w: 4, cost: 5_000, info: 'Verbindet zwei Etagen' },
  escalator: { name: 'Rolltreppe', w: 4, cost: 25_000, star: 2, upkeep: 2_000, info: 'Schneller und bequemer als Treppen' },
  elevator: { name: 'Aufzug', w: 3, cost: 200_000, info: 'Verbindet viele Etagen' },
  service: { name: 'Personallift', w: 3, cost: 120_000, star: 2, info: 'Nur für die Reinigung' },
  express: { name: 'Express', w: 3, cost: 400_000, star: 3, info: 'Hält nur in Lobbys und unten' },
  frame: { name: 'Rohbau', w: 16, cost: 100_000, star: 5, info: '10 leere Etagen auf einmal' },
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
/** So viele Kunden am Tag erwartet ein Laden je Preisstufe. */
export const SHOP_MIN = [0, 8, 14, 24];
export const CLEANERS = 3;
export const CLEAN_TICKS = 70;
/** So viele Etagen darüber und darunter schützt ein Sicherheitsdienst. */
export const GUARD_RANGE = 10;
export const THEFT_CHANCE = 0.3;
/** Lärm wirkt bis zu dieser Entfernung in Kacheln auf derselben Etage. */
export const NOISE_RANGE = 3;

/** Bewohner, die man für den jeweiligen Stern braucht */
export const STAR_POPULATION: Record<number, number> = { 2: 200, 3: 400, 4: 700, 5: 1100 };
/** Am Anfang sind Mieter geduldiger: Abzug vom Stress je nach Sternen. */
export const PATIENCE: Record<number, number> = { 1: 30, 2: 15 };

// ───────────── Ab 3 Sternen
export const DEPTH = 3;
/** Normale Schächte dürfen höchstens so viele Etagen überspannen, Expressschächte beliebig viele. */
export const MAX_SPAN = 33;
/** Ab 3 Sternen fahren normale Kabinen schneller. */
export const FAST_CAR = 0.32;
export const EXPRESS_SPEED = 0.6;
export const EXPRESS_CAPACITY = 20;
/** Unterste Etage und Mindestabstand für Umsteige-Lobbys */
export const SKY_MIN = 10;
/** Tageskasse: Fixkosten, Einnahme je Gast, Obergrenze */
export const EARN: Partial<Record<RoomType, { base: number; per: number; max: number }>> = {
  food: { base: -3_000, per: 220, max: 6_000 },
  restaurant: { base: -8_000, per: 450, max: 16_000 },
  cinema: { base: -7_000, per: 550, max: 30_000 },
  observatory: { base: -5_000, per: 700, max: 40_000 },
  party: { base: -4_000, per: 650, max: 24_000 },
};
export const FILM_COST = { classic: 15_000, hit: 40_000 };
/** So viele Büros versorgt ein Parkhaus. */
export const PARKING_OFFICES = 4;
export const PARKING_BONUS = 0.25;
/** So viele Leute kommen ohne Recycling aus, dazu je Anlage weitere. */
export const TRASH_FREE = 300;
export const TRASH_PER_PLANT = 500;
export const SICK_CHANCE = 0.03;
/** Ab so vielen Wartenden unten kommen Leute lieber durch die Lobby. */
export const GATE_QUEUE = 24;
export const METRO_BOOST = 1.6;
/** Höchste Reisezeit eines Weges, mit der ein VIP noch zufrieden ist */
export const VIP_LIMIT = 150;
export const VIP_REWARD = 60_000;

// ───────────── Etappe 4: Überraschungen und Finale
export const FIRE_COST = 80_000;
/** Ticks, bis die Feuerwehr da ist, bis die Sicherheit einen Raum löscht und bis er abbrennt */
export const FIRE_HELP = 60;
export const FIRE_GUARD = 200;
export const FIRE_BURN = 600;
export const FIRE_SPREAD = 0.25;
/** Mehr Räume erwischt ein Feuer nie. */
export const FIRE_MAX = 6;
export const BOMB_TIME = 1500;
export const BOMB_REWARD = 60_000;
/** Chance je neu ausgehobener Kachel, etwas zu finden */
export const FIND_CHANCE = 0.03;
export const FINDS: [name: string, worth: number][] = [
  ['Alte Münztruhe', 120_000], ['Dinosaurierknochen', 200_000], ['Römische Vase', 90_000], ['Verlorener Ehering', 40_000], ['Goldader', 300_000],
  ['Ritterhelm', 80_000], ['Meteorit', 250_000], ['Schatzkarte', 60_000], ['Uralte Taschenuhr', 70_000], ['Versteinertes Ei', 150_000],
];
export const TOP = 100;
/** So viele Etagen zieht ein Rohbau hoch. */
export const FRAME_FLOORS = 10;
/** So viele der 60 Ehrengäste müssen bei der Eröffnung pünktlich oben sein. */
export const GALA_NEED = 40;
export const GALA_REWARD = 2_000_000;
