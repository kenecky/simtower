import type { Sim } from './sim';
import type { MissionState } from './types';

interface MissionDef {
  title: (goal: number) => string;
  hint: string;
  value: (s: Sim) => number;
  /** zählt erst ab Annahme des Auftrags */
  relative?: boolean;
}

export const MISSIONS: Record<string, MissionDef> = {
  office: { title: (n) => (n === 1 ? 'Baue ein Büro' : `Baue ${n} Büros`), hint: 'Tippe auf „Bauen“ und wähle „Büro“.', value: (s) => s.count('office') },
  stairs: { title: () => 'Baue eine Treppe in die Lobby', hint: 'Unter „Bauen“ bei „Verkehr“. Ohne Weg nach oben zieht niemand ein.', value: (s) => s.state.stairs.filter((t) => t.f === 0).length + s.state.shafts.length },
  rented: { title: (n) => `${n} vermietete Büros`, hint: 'Mieter kommen tagsüber von selbst, wenn das Büro erreichbar ist.', value: (s) => s.count('office', true) },
  food: { title: () => 'Eröffne einen Imbiss', hint: 'Mittags haben alle Hunger.', value: (s) => s.count('food') },
  elevator: { title: () => 'Baue einen Aufzug', hint: 'Unter „Bauen“ bei „Verkehr“. Treppen machen auf Dauer müde.', value: (s) => s.state.shafts.length },
  sold: { title: (n) => `Verkaufe ${n} Wohnungen`, hint: 'Wohnungen bringen sofort Geld, sobald sie erreichbar sind.', value: (s) => s.state.totals.sold, relative: true },
  pop: { title: (n) => `${n} Bewohner im Turm`, hint: 'Büros zählen 6 Leute, Wohnungen 3.', value: (s) => s.population },
  cars: { title: (n) => `${n} Kabinen im Einsatz`, hint: 'Tippe auf einen Aufzug und füge eine Kabine hinzu.', value: (s) => s.state.shafts.reduce((a, e) => a + e.cars.length, 0) },
  guests: { title: (n) => `${n} Gäste im Imbiss`, hint: 'Mehr Leute und mehr Imbisse bringen mehr Gäste.', value: (s) => s.state.totals.guests, relative: true },
  hotel: { title: (n) => `Baue ${n} Hotelzimmer`, hint: 'Gäste kommen am Nachmittag und zahlen am nächsten Morgen.', value: (s) => s.count('hotel') },
  cleaning: { title: () => 'Baue eine Reinigung', hint: 'Unter „Bauen“ bei „Dienste“. Ohne sie bleiben benutzte Zimmer schmutzig und leer.', value: (s) => s.count('cleaning') },
  nights: { title: (n) => `${n} Übernachtungen im Hotel`, hint: 'Ruhige, saubere Zimmer mit kurzen Wegen sind beliebt.', value: (s) => s.state.totals.nights, relative: true },
  shops: { title: (n) => (n === 1 ? 'Vermiete einen Laden' : `${n} vermietete Läden`), hint: 'Weiter unten im Turm kommen mehr Kunden vorbei.', value: (s) => s.count('shop', true) },
  security: { title: () => 'Hole den Sicherheitsdienst', hint: 'Er schützt 10 Etagen darüber und darunter vor Dieben. Für den 3. Stern brauchst du ihn.', value: (s) => s.count('security') },
  restaurant: { title: () => 'Eröffne ein Restaurant', hint: 'Abends essen hier Hotelgäste, Bewohner und Leute aus der Stadt. Es ist laut, also weg von Wohnungen.', value: (s) => s.count('restaurant') },
  customers: { title: (n) => `${n} Kunden in den Läden`, hint: 'Am Wochenende ist am meisten los.', value: (s) => s.state.totals.customers, relative: true },
  calm: { title: (n) => `${n} entspannte Mieter`, hint: 'Ein Büro oder eine Wohnung mit Stress unter 80 zählt als entspannt.', value: (s) => s.calmUnits },
};

const INTRO: [key: string, goal: number, reward: number][] = [
  ['office', 3, 20_000],
  ['stairs', 1, 20_000],
  ['rented', 3, 40_000],
  ['food', 1, 40_000],
  ['elevator', 1, 100_000],
  ['sold', 4, 60_000],
  ['pop', 80, 100_000],
  ['cars', 3, 80_000],
  ['pop', 150, 150_000],
  ['calm', 20, 100_000],
  ['pop', 300, 300_000],
  // Etappe 2, ab 2 Sternen
  ['hotel', 4, 60_000],
  ['cleaning', 1, 60_000],
  ['nights', 8, 80_000],
  ['shops', 1, 80_000],
  ['security', 1, 100_000],
  ['restaurant', 1, 100_000],
  ['pop', 450, 200_000],
  ['customers', 80, 120_000],
  ['calm', 40, 150_000],
  ['pop', 600, 400_000],
];
/** Erster Auftrag nach dem 2. Stern */
export const STAGE2 = 11;

const make = (s: Sim, step: number, key: string, goal: number, reward: number): MissionState => ({
  step, key, goal, reward, base: MISSIONS[key].relative ? MISSIONS[key].value(s) : 0,
});

export function missionFor(s: Sim, step: number): MissionState {
  if (step < INTRO.length) return make(s, step, ...INTRO[step]);
  const round = step - INTRO.length;
  const up = (n: number, by: number) => Math.ceil((n + by) / 10) * 10;
  switch (round % 6) {
    case 4: return make(s, step, 'nights', 40 + round * 5, 120_000);
    case 5: return make(s, step, 'customers', 200 + round * 20, 120_000);
    case 0: return make(s, step, 'guests', 200 + round * 50, 80_000);
    case 1: return make(s, step, 'pop', up(s.population, 60), 150_000);
    case 2: return make(s, step, 'sold', 6, 100_000);
    default: return make(s, step, 'calm', up(s.calmUnits, 10), 120_000);
  }
}

export function missionView(s: Sim) {
  const m = s.state.mission;
  const def = MISSIONS[m.key];
  const value = Math.max(0, Math.min(m.goal, def.value(s) - m.base));
  return { title: def.title(m.goal), hint: def.hint, value, goal: m.goal, reward: m.reward, no: m.step + 1 };
}
