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
  parking: { title: () => 'Baue ein Parkhaus', hint: 'Unter „Bauen“ bei „Dienste“. Es liegt unter der Lobby. Verlängere danach einen Aufzug nach unten oder baue eine Treppe.', value: (s) => s.count('parking') },
  clinic: { title: () => 'Baue eine Klinik', hint: 'Ab 3 Sternen wird manchmal jemand krank. Ohne Klinik gibt das viel Stress.', value: (s) => s.count('clinic') },
  recycling: { title: () => 'Baue ein Recycling', hint: 'Bei „Dienste“, unter der Erde. Liegt Müll herum, kommen weniger Mieter.', value: (s) => s.count('recycling') },
  skylobby: { title: () => 'Baue eine Umsteige-Lobby', hint: 'Bei „Verkehr“, ab Etage 10. Hier hält der Expressaufzug, und das Warten stört nur halb so sehr.', value: (s) => s.count('skylobby') },
  express: { title: () => 'Baue einen Expressaufzug', hint: 'Er hält nur in der Lobby, in Umsteige-Lobbys und unter der Erde, ist dafür aber viel schneller.', value: (s) => s.state.shafts.filter((e) => e.express).length },
  cinema: { title: () => 'Eröffne ein Kino', hint: 'Es ist zwei Etagen hoch und laut. Ein neuer Film lockt mehr Gäste an.', value: (s) => s.count('cinema') },
  vip: { title: () => 'Stelle einen VIP zufrieden', hint: 'Er braucht ein sauberes, ruhiges Hotelzimmer und kurze Wege. Er kündigt sich morgens an.', value: (s) => (s.state.vip.ok ? 1 : 0) },
  party: { title: () => 'Eröffne einen Partysaal', hint: 'Mittags kommen 40 Gäste auf einmal. Halte genug Kabinen bereit.', value: (s) => s.count('party') },
  metro: { title: () => 'Baue eine U-Bahn-Station', hint: 'Bei „Verkehr“. Sie liegt ganz unten in UG 3 und braucht eine Verbindung nach oben.', value: (s) => s.count('metro') },
  height: { title: (n) => `Baue bis Etage ${n}`, hint: 'Ein schmaler Turm reicht. Der Rohbau zieht 10 Etagen auf einmal hoch, zu finden unter Verkehr.', value: (s) => s.state.floors.length - 1 },
  observatory: { title: () => 'Baue die Sternwarte', hint: 'Fahre mit dem Express bis zu einer Umsteige-Lobby um Etage 70, von dort mit einem Aufzug in den 100. Stock.', value: (s) => s.count('observatory') },
  finale: { title: () => 'Feiere die große Eröffnung', hint: 'Am Wochenende kommen 60 Ehrengäste. 40 müssen bis zum Abend oben sein.', value: (s) => (s.state.finale ? 1 : 0) },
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
  ['pop', 200, 300_000],
  // Etappe 2, ab 2 Sternen
  ['hotel', 4, 60_000],
  ['cleaning', 1, 60_000],
  ['nights', 8, 80_000],
  ['shops', 1, 80_000],
  ['security', 1, 100_000],
  ['restaurant', 1, 100_000],
  ['pop', 300, 200_000],
  ['customers', 80, 120_000],
  ['calm', 30, 150_000],
  ['pop', 400, 400_000],
];
/** Aufträge ab 3 Sternen: Schlüssel, Ziel, Belohnung, nötige Sterne */
const ADVANCED: [key: string, goal: number, reward: number, stars: number][] = [
  ['parking', 1, 80_000, 3],
  ['recycling', 1, 120_000, 3],
  ['clinic', 1, 100_000, 3],
  ['skylobby', 1, 100_000, 3],
  ['express', 1, 250_000, 3],
  ['cinema', 1, 200_000, 3],
  ['vip', 1, 200_000, 3],
  ['pop', 700, 400_000, 3],
  ['party', 1, 200_000, 4],
  ['metro', 1, 500_000, 4],
  ['calm', 50, 300_000, 4],
  ['pop', 1100, 1_000_000, 4],
  ['height', 70, 500_000, 5],
  ['observatory', 1, 500_000, 5],
  ['finale', 1, 500_000, 5],
];
/** Erster Auftrag nach dem 2. Stern */
export const STAGE2 = 11;
/** Ab hier folgen die Aufträge für 3 Sterne */
export const STAGE3 = INTRO.length;

const make = (s: Sim, step: number, key: string, goal: number, reward: number): MissionState => ({
  step, key, goal, reward, base: MISSIONS[key].relative ? MISSIONS[key].value(s) : 0,
});

export function missionFor(s: Sim, step: number): MissionState {
  if (step < INTRO.length) return make(s, step, ...INTRO[step]);
  const next = ADVANCED[s.state.adv];
  if (next && s.state.stars >= next[3]) {
    s.state.adv++;
    return make(s, step, next[0], next[1], next[2]);
  }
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
