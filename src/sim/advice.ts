import { CAR_COST, DEFS, MAX_CARS, STRESS_LEAVE, STRESS_TENSE } from './config';
import type { Sim } from './sim';

export interface Advice { text: string; unit?: number; shaft?: number; heat?: boolean }

/** Nennt die wichtigsten Bremsen des Turms, die dringendste zuerst. */
export function advise(s: Sim): Advice[] {
  const { units, shafts, cash, stars } = s.state;
  const out: Advice[] = [];
  if (!units.length) return [{ text: 'Baue als Erstes ein paar Büros über der Lobby.' }];
  const homes = units.filter((u) => u.type === 'office' || u.type === 'condo');
  const empty = homes.filter((u) => !u.rented);
  const cut = units.filter((u) => u.f !== 0 && !s.reachable(u.f));
  if (cut.length) out.push({ text: `${cut.length === 1 ? 'Ein Raum ist' : `${cut.length} Räume sind`} nicht erreichbar. Verlängere einen Aufzug oder baue eine Treppe.`, unit: cut[0].id });
  if (cash < 0) out.push({ text: 'Du bist im Minus. Warte auf die nächste Miete und baue erst dann weiter.' });

  const lifts = shafts.filter((e) => !e.service);
  const cars = lifts.reduce((a, e) => a + e.cars.length, 0);
  const pop = s.population;
  const worst = [...lifts].sort((a, b) => s.shaftWait(b) / b.cars.length - s.shaftWait(a) / a.cars.length);
  const stress = s.avgStress;
  const need = Math.ceil(pop / 36);
  if (!lifts.length && Math.max(...units.map((u) => u.f)) > 2) out.push({ text: 'Baue einen Aufzug. Viele Treppen machen müde.' });
  else if (lifts.length && (cars < need || stress > STRESS_TENSE + 10)) {
    const open = worst.find((e) => e.cars.length < MAX_CARS);
    if (open && cars < need + 3) out.push({ text: `Zu wenig Kabinen: Du hast ${cars}, gut wären etwa ${Math.max(need, cars + 1)}. ${cash >= CAR_COST ? `Gib Aufzug ${open.no} eine dazu.` : 'Spare auf die nächste.'}`, shaft: open.id });
    else out.push({ text: stars > 2 ? 'Die Wege sind zu lang. Baue einen weiteren Aufzug oder einen Express mit Umsteige-Lobby.' : 'Die Wege sind zu lang. Baue einen weiteren Aufzug und lieber breiter als höher.' });
  }
  if (lifts.length === 1 && pop > 90) out.push({ text: 'Ein Schacht reicht nicht mehr. Baue einen zweiten Aufzug daneben.' });

  const tense = homes.filter((u) => u.rented && s.unitStress(u) >= STRESS_LEAVE).sort((a, b) => s.unitStress(b) - s.unitStress(a));
  const cheap = tense.find((u) => u.type === 'office' && u.tier > 0);
  if (cheap) out.push({ text: `${tense.length === 1 ? 'Ein Mieter will' : `${tense.length} Mieter wollen`} ausziehen. Senke dort die Miete, das hilft sofort.`, unit: cheap.id });
  const pricey = empty.find((u) => u.tier === 3);
  if (pricey) out.push({ text: `${DEFS[pricey.type].name} auf Etage ${pricey.f} ist zu teuer und bleibt leer. Senke den Preis.`, unit: pricey.id });
  if (s.count('food') * 50 < pop) out.push({ text: 'Mittags fehlen Imbisse. Baue einen dazu, sonst laufen alle nach draußen.' });
  if (s.count('hotel') && !s.count('cleaning')) out.push({ text: 'Ohne Reinigung bleiben benutzte Hotelzimmer leer.' });
  if (stars > 2 && pop > s.trashCapacity) out.push({ text: 'Der Müll stapelt sich. Baue mehr Recycling unter der Lobby.' });
  if (empty.length > 5 && s.reputation < 0.6) out.push({ text: `${empty.length} Räume stehen leer, weil sich der Stress herumspricht. Baue erst weiter, wenn es ruhiger ist.`, heat: true });
  if (!out.length) out.push(empty.length > 2
    ? { text: `Alles läuft. ${empty.length} Räume sind noch frei, Mieter kommen tagsüber.` }
    : { text: 'Alles läuft, fast alles ist belegt. Baue mehr Büros, sie bringen je 6 Bewohner.' });
  return out.slice(0, 3);
}
