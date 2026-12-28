import * as C from './config';
import type { BuildType, RoomType } from './config';
import { dayOf, floorName, isWeekend, tod } from './clock';
import { enqueue, removeFromShaft, tickShaft, waitingAt } from './elevator';
import { MISSIONS, missionFor, STAGE2, STAGE3 } from './missions';
import { Routes, stopsAt } from './routing';
import type { Stairs, Cause, GameState, Goal, Ledger, LedgerKey, Person, Shaft, SimEvent, Unit } from './types';

const emptyLedger = (): Ledger => ({ rent: 0, sales: 0, food: 0, hotel: 0, shops: 0, fun: 0, rewards: 0, build: 0, upkeep: 0, loss: 0 });
const OUTSIDE = 7;
/** Räume mit Gästen, die Plätze belegen */
const isVenue = (t: RoomType) => C.DEFS[t].seats !== undefined;
const isHome = (t: RoomType) => t === 'office' || t === 'condo';
/** Räume, die Leute über ein negatives Ziel suchen */
const VENUES: Record<number, RoomType> = { [-1]: 'food', [-2]: 'restaurant', [-3]: 'shop', [-4]: 'cinema', [-5]: 'clinic' };
const STAY: Partial<Record<RoomType, number>> = { shop: 200, clinic: 180, cinema: 330 };
export const heightOf = (t: BuildType) => C.DEFS[t].h ?? 1;
export const isLiftType = (t: BuildType) => t === 'elevator' || t === 'service' || t === 'express';
const isQuiet = (t: BuildType) => t === 'condo' || t === 'hotel';

/** Ergänzt Spielstände aus älteren Etappen. Gibt die Etappe zurück, aus der sie stammen, sonst 0. */
function upgrade(s: GameState): number {
  const from = !s.history ? 1 : !s.under ? 2 : !s.finds ? 3 : 0;
  if (from === 1) {
    s.history = [];
    s.totals = { ...{ nights: 0, customers: 0 }, ...s.totals };
    for (const u of s.units) { u.dirty ??= false; u.score ??= 0; }
    for (const e of s.shafts) e.service ??= false;
    for (const t of s.stairs) t.esc ??= false;
  }
  if (from) {
    s.danger = { fire: dayOf(s.tick) + 3, bomb: dayOf(s.tick) + 6 };
    s.fire = null;
    s.bomb = null;
    s.finds = [];
    s.finale = 0;
    // Die Ziele für die ersten Sterne sind leichter geworden.
    const goals: Record<number, number> = { 300: 200, 400: 300, 500: 400, 750: 700 };
    if (s.mission.key === 'pop' && s.mission.step < STAGE3 + 12) s.mission.goal = goals[s.mission.goal] ?? s.mission.goal;
  }
  if (from === 1 || from === 2) {
    s.under = [];
    s.adv = 0;
    s.trash = 0;
    s.vip = { day: dayOf(s.tick) + 3, ok: false, worst: 0, last: '' };
    s.ledger = { ...emptyLedger(), ...s.ledger };
    if (s.lastLedger) s.lastLedger = { ...emptyLedger(), ...s.lastLedger };
    for (const e of s.shafts) { e.express = false; e.plan = [1, 0, 0]; }
    for (const p of s.people) p.gate = 0;
  }
  return from;
}

export interface Placement { ok: boolean; reason?: string; warn?: string; cost: number; lo: number; hi: number }

export class Sim {
  state: GameState;
  events: SimEvent[] = [];
  /** erhöht sich bei jedem Umbau, damit die Darstellung weiß, wann sie neu zeichnen muss */
  version = 0;
  /** Etappe, aus der ein älterer Spielstand stammt, sonst 0 */
  upgraded = 0;
  /** Etagen mit Umsteige-Lobby */
  sky = new Set<number>();
  /** Büro → Parkhaus */
  private parking = new Map<number, Unit>();
  private stops = new Map<number, number[]>();
  private routes!: Routes;
  private staffRoutes!: Routes;
  private people = new Map<number, Person>();
  private units = new Map<number, Unit>();
  private lastAlert = -9999;

  constructor(state?: GameState, seed = 1) {
    this.state = state ?? {
      v: 1, seed, tick: 0, cash: C.START_CASH, stars: 1, nextId: 1, nextShaft: 1,
      floors: [{ l: 6, r: 42 }], under: [], units: [], shafts: [], stairs: [], people: [],
      ledger: emptyLedger(), lastLedger: null, totals: { sold: 0, guests: 0, best: 0, nights: 0, customers: 0 }, history: [],
      mission: { step: 0, key: 'office', goal: 3, base: 0, reward: 20_000 },
      adv: 0, trash: 0, danger: { fire: 0, bomb: 0 }, fire: null, bomb: null, finds: [], finale: 0, vip: { day: 0, ok: false, worst: 0, last: '' },
    };
    this.upgraded = upgrade(this.state);
    this.rebuild();
    if (this.upgraded === 1 && this.state.stars === 2) this.state.mission = missionFor(this, STAGE2);
    else if (this.upgraded && this.upgraded < 3 && this.state.stars > 2) this.state.mission = missionFor(this, Math.max(this.state.mission.step, STAGE3));
  }

  // ───────────── Hilfen

  private rnd(): number {
    let t = (this.state.seed = (this.state.seed + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private rebuild() {
    this.people = new Map(this.state.people.map((p) => [p.id, p]));
    this.units = new Map(this.state.units.map((u) => [u.id, u]));
    this.changed();
  }
  private changed() {
    this.sky = new Set(this.state.units.filter((u) => u.type === 'skylobby').map((u) => u.f));
    this.stops.clear();
    this.routes = new Routes(this.state, this.sky);
    this.staffRoutes = this.state.shafts.some((e) => e.service) ? new Routes(this.state, this.sky, true) : this.routes;
    this.assignParking();
    this.noise.clear();
    this.version++;
  }

  floorAt = (f: number) => (f < 0 ? this.state.under[-f - 1] : this.state.floors[f]);
  /** Etagen, auf denen der Aufzug hält */
  stopsOf(e: Shaft): number[] {
    let v = this.stops.get(e.id);
    if (!v) {
      v = [];
      for (let f = e.lo; f <= e.hi; f++) if (stopsAt(e, f, this.sky)) v.push(f);
      this.stops.set(e.id, v);
    }
    return v;
  }
  /** Verteilt Parkplätze auf vermietete Büros, die ältesten zuerst. */
  private assignParking() {
    this.parking.clear();
    const lots = this.state.units.filter((u) => u.type === 'parking' && this.reachable(u.f));
    if (!lots.length) return;
    const offices = this.state.units.filter((u) => u.type === 'office' && u.rented);
    offices.slice(0, lots.length * C.PARKING_OFFICES).forEach((o, i) => this.parking.set(o.id, lots[Math.floor(i / C.PARKING_OFFICES)]));
  }
  parkingOf = (u: Unit) => this.parking.get(u.id);
  parkingUsed = (lot: Unit) => [...this.parking.values()].filter((l) => l === lot).length;
  rentOf = (u: Unit) => Math.round(C.DEFS[u.type].prices![u.tier] * (this.parking.has(u.id) ? 1 + C.PARKING_BONUS : 1));
  /** So viele Leute verträgt der Turm, ohne dass Müll liegen bleibt. */
  get trashCapacity() { return C.TRASH_FREE + this.state.units.filter((u) => u.type === 'recycling' && this.reachable(u.f)).length * C.TRASH_PER_PLANT; }
  /** Parkhaus oder U-Bahn, die die Person benutzt */
  private gateOf(p: Person): Unit | undefined {
    const g = p.gate ? this.unit(p.gate) : undefined;
    return g && this.reachable(g.f) ? g : undefined;
  }
  private queueAt = (f: number) => this.state.shafts.reduce((a, e) => a + (f >= e.lo && f <= e.hi ? waitingAt(e, f).length : 0), 0);
  private metroGate(share: number): number {
    const m = this.state.units.find((u) => u.type === 'metro');
    return m && this.rnd() < share ? m.id : 0;
  }

  unit = (id: number) => this.units.get(id);
  person = (id: number) => this.people.get(id)!;
  shaft = (id: number) => this.state.shafts.find((s) => s.id === id);
  count = (t: RoomType, rented = false) => this.state.units.filter((u) => u.type === t && (!rented || u.rented)).length;
  reachable = (f: number) => this.routes.reachable(0, f) && this.routes.reachable(f, 0);

  /** Findet die Reinigung hierher? */
  staffReachable = (f: number) => this.state.units.some((u) => u.type === 'cleaning' && this.staffRoutes.reachable(u.f, f));
  private routesOf = (p: Person) => (p.kind === 'staff' ? this.staffRoutes : this.routes);
  get plot() { return C.plotOf(this.state.stars); }
  get maxFloor() { return C.maxFloorOf(this.state.stars); }
  /** Untergeschosse, die es ab 3 Sternen gibt */
  get depth() { return this.state.stars >= 3 ? C.DEPTH : 0; }

  get population(): number {
    return this.state.units.reduce((a, u) => a + (u.rented ? C.DEFS[u.type].people ?? 0 : 0), 0);
  }
  get calmUnits(): number {
    return this.state.units.filter((u) => u.rented && this.hasStress(u) && this.unitStress(u) < C.STRESS_TENSE).length;
  }

  private book(key: LedgerKey, amount: number) {
    this.state.cash += amount;
    this.state.ledger[key] += amount;
  }

  // ───────────── Bauen

  private isFree(f: number, x: number, w: number): boolean {
    const s = this.state;
    const hit = (ox: number, ow: number) => x < ox + ow && ox < x + w;
    return !s.units.some((u) => f >= u.f && f < u.f + heightOf(u.type) && hit(u.x, u.w))
      && !s.shafts.some((e) => f >= e.lo && f <= e.hi && hit(e.x, C.DEFS.elevator.w))
      && !s.stairs.some((t) => (f === t.f || f === t.f + 1) && hit(t.x, C.DEFS.stairs.w));
  }

  /** Breite, die auf Etage f neu gebaut werden müsste; null = kein Halt darunter. */
  private newTiles(f: number, x: number, w: number, belowComesToo = false): number | null {
    if (x < this.plot.l || x + w > this.plot.r || f < -this.depth || f > this.maxFloor) return null;
    const cur = this.floorAt(f);
    if (cur && x >= cur.l && x + w <= cur.r) return 0;
    // Unter der Erde hängt alles an der Etage darüber.
    const below = this.floorAt(f < 0 ? f + 1 : f - 1);
    if (f === 0 || (!belowComesToo && (!below || x < below.l || x + w > below.r))) return null;
    if (!cur) return w;
    return Math.max(cur.r, x + w) - Math.min(cur.l, x) - (cur.r - cur.l);
  }

  check(type: BuildType, f: number, x: number): Placement {
    const s = this.state;
    const def = C.DEFS[type];
    const res: Placement = { ok: false, cost: def.cost, lo: f, hi: f };
    const fail = (reason: string) => ({ ...res, reason });
    if ((def.star ?? 1) > s.stars) return fail(`Gibt es ab ${def.star} Sternen`);
    if (type === 'lobby') {
      const { l, r } = s.floors[0];
      if (f !== 0) return fail('Die Lobby liegt im Erdgeschoss');
      if (l - def.w < this.plot.l && r + def.w > this.plot.r) return fail(s.stars < 3 ? `Bauplatz voll. Mit dem ${s.stars + 1}. Stern wird er breiter` : 'Der Bauplatz ist voll ausgebaut');
      if (x !== l - def.w && x !== r) return fail('Setze sie an den Rand der Lobby');
      if (x < this.plot.l || x + def.w > this.plot.r) return fail('Hier endet das Grundstück');
    } else if (type === 'frame') {
      if (f < 1) return fail('Setze ihn oben auf den Turm');
      const t0 = this.newTiles(f, x, def.w);
      if (t0 === null) return fail(f > this.maxFloor ? 'Höher geht es nicht' : 'Darunter fehlt eine Etage');
      if (!t0) return fail('Hier gibt es die Etage schon');
      res.hi = Math.min(this.maxFloor, f + C.FRAME_FLOORS - 1);
    } else if (isLiftType(type)) {
      if (s.stars < 3 || f < 0) f = 0;
      res.lo = f;
      res.hi = f;
      const t0 = this.newTiles(f, x, def.w);
      if (t0 === null) return fail(f ? 'Hier fehlt eine Etage' : 'Der Aufzug muss in der Lobby stehen');
      if (!this.isFree(f, x, def.w)) return fail(f ? 'Hier steht schon etwas' : 'In der Lobby ist kein Platz');
      res.cost += t0 * C.FLOOR_TILE_COST;
      const span = type === 'express' ? C.maxFloorOf(5) : C.MAX_SPAN;
      let hi = f;
      while (hi + 1 < Math.max(2, s.floors.length) && hi + 1 - f <= span && this.canExtend(x, hi + 1)) hi++;
      res.hi = hi;
      if (hi <= f) return fail('Darüber steht etwas im Weg');
      for (let i = f + 1; i <= hi; i++) res.cost += (this.newTiles(i, x, def.w, true) ?? 0) * C.FLOOR_TILE_COST;
      if (type === 'express') {
        if (!this.sky.size) return fail('Baue zuerst eine Umsteige-Lobby');
        if (f !== 0 && !this.sky.has(f)) return fail('Der Express startet in einer Lobby');
        if (![...this.sky].some((k) => k > f && k <= hi)) return fail('Er erreicht hier keine Umsteige-Lobby');
      }
    } else {
      const steps = type === 'stairs' || type === 'escalator';
      if (def.under && f >= 0) return fail('Gehört unter die Erde');
      if (!def.under && !steps && f < 0) return fail('Hier unten geht das nicht');
      if (!steps && f === 0) return fail('Die Lobby bleibt frei');
      if (type === 'metro') {
        if (this.count('metro')) return fail('Es gibt schon eine U-Bahn');
        if (f !== -C.DEPTH) return fail(`Die U-Bahn fährt in UG ${C.DEPTH}`);
      }
      if (type === 'observatory') {
        if (this.count('observatory')) return fail('Es gibt schon eine Sternwarte');
        if (f !== C.TOP) return fail(`Nur im ${C.TOP}. Stock`);
      }
      if (type === 'skylobby') {
        if (f < C.SKY_MIN) return fail(`Erst ab Etage ${C.SKY_MIN}`);
        if (s.units.some((u) => u.type === 'skylobby' && u.f !== f && Math.abs(u.f - f) < C.SKY_MIN)) return fail(`Mindestens ${C.SKY_MIN} Etagen Abstand zur nächsten`);
      }
      const tiles = this.newTiles(f, x, def.w, f < 0);
      if (tiles === null) return fail(f > this.maxFloor ? 'Höher geht es nicht' : 'Darunter fehlt eine Etage');
      if (!this.isFree(f, x, def.w)) return fail('Hier steht schon etwas');
      res.cost += tiles * C.FLOOR_TILE_COST;
      if (f < 0) {
        // Fehlende Untergeschosse darüber werden gleich mit ausgehoben.
        const { l, r } = s.floors[0];
        if (x < l || x + def.w > r) return fail('Darüber fehlt die Lobby');
        for (let i = f + 1; i < 0; i++) res.cost += (this.newTiles(i, x, def.w, true) ?? 0) * C.FLOOR_TILE_COST;
      }
      if (steps || heightOf(type) > 1) {
        res.hi = f + 1;
        const up = this.newTiles(f + 1, x, def.w, true);
        if (up === null) return fail('Höher geht es nicht');
        if (!this.isFree(f + 1, x, def.w)) return fail('Darüber steht etwas im Weg');
        res.cost += up * C.FLOOR_TILE_COST;
      }
    }
    if (res.cost > s.cash) return fail('Dafür fehlt Geld');
    return { ...res, ok: true, warn: this.noiseWarning(type, f, x) };
  }

  /** Etagen, die es an dieser Stelle noch nicht gibt, entstehen beim Verlängern gleich mit. */
  private canExtend(x: number, f: number): boolean {
    const w = C.DEFS.elevator.w;
    return this.newTiles(f, x, w, f > 1) !== null && this.isFree(f, x, w);
  }

  private grow(f: number, x: number, w: number) {
    const cur = this.floorAt(f);
    if (cur) { cur.l = Math.min(cur.l, x); cur.r = Math.max(cur.r, x + w); }
    else if (f < 0) this.state.under[-f - 1] = { l: x, r: x + w };
    else this.state.floors[f] = { l: x, r: x + w };
  }

  build(type: BuildType, f: number, x: number): number | null {
    const s = this.state;
    const p = this.check(type, f, x);
    if (!p.ok) return null;
    const def = C.DEFS[type];
    this.book('build', -p.cost);
    const id = s.nextId++;
    const dug = this.dugTiles();
    for (let i = -1; i > p.lo; i--) this.grow(i, x, def.w);
    for (let i = p.lo; i <= p.hi; i++) this.grow(i, x, def.w);
    this.dig(this.dugTiles() - dug);
    if (type === 'stairs' || type === 'escalator') s.stairs.push({ id, x, f, esc: type === 'escalator' });
    else if (type === 'elevator' || type === 'service' || type === 'express') {
      s.shafts.push({ id, no: s.nextShaft++, x, lo: p.lo, hi: p.hi, cars: [{ p: p.lo, d: 0, door: 0, r: [] }], q: {}, calls: [], wait: 0, service: type === 'service', express: type === 'express', plan: [1, 0, 0] });
    } else if (type !== 'lobby' && type !== 'frame') {
      const u: Unit = {
        id, type, f, x, w: def.w, tier: C.DEFAULT_TIER, rented: !def.prices, bad: 0, fresh: false,
        coolUntil: 0, paid: 0, used: false, guests: 0, guestsYesterday: 0, seats: 0, dirty: false, score: 0,
      };
      if (type === 'cinema') { u.film = 0; u.hit = false; }
      s.units.push(u);
      this.units.set(id, u);
      if (type === 'cleaning') for (let i = 0; i < C.CLEANERS; i++) {
        const p = this.addPerson('staff', id, i);
        if (tod(s.tick) < 1500) this.planDay(p);
      }
    }
    this.changed();
    // Gäste kommen noch am selben Tag, wenn es nicht zu spät ist.
    const u = this.unit(id);
    if (u && tod(s.tick) < ({ food: 1400, restaurant: 1700, cinema: 1500, party: 1100 } as Record<string, number>)[u.type]) this.planGuests(u);
    return id;
  }

  private dugTiles = () => this.state.under.reduce((a, u) => a + u.r - u.l, 0);
  /** Beim Graben taucht manchmal ein Schatz auf. */
  private dig(tiles: number) {
    if (tiles <= 0) return;
    const left = C.FINDS.map((_, i) => i).filter((i) => !this.state.finds.includes(i));
    if (!left.length || this.rnd() > Math.min(0.6, tiles * C.FIND_CHANCE)) return;
    const i = left[Math.floor(this.rnd() * left.length)];
    const [name, worth] = C.FINDS[i];
    this.state.finds.push(i);
    this.book('rewards', worth);
    this.events.push({ k: 'find', name, worth });
  }

  extendCost(id: number, dir: 1 | -1): { ok: boolean; cost: number; reason?: string } {
    const e = this.shaft(id);
    if (!e) return { ok: false, cost: 0 };
    const f = dir > 0 ? e.hi + 1 : e.lo - 1;
    if (f > this.maxFloor || f < -this.depth) return { ok: false, cost: 0, reason: 'Hier ist Schluss' };
    if (!e.express && e.hi - e.lo >= C.MAX_SPAN) return { ok: false, cost: 0, reason: `Höchstens ${C.MAX_SPAN} Etagen` };
    if (!this.canExtend(e.x, f)) return { ok: false, cost: 0, reason: dir > 0 ? 'Oben ist kein Platz' : 'Unten ist kein Platz' };
    const cost = (this.newTiles(f, e.x, C.DEFS.elevator.w, true) ?? 0) * C.FLOOR_TILE_COST;
    return { ok: cost <= this.state.cash, cost, reason: cost <= this.state.cash ? undefined : 'Dafür fehlt Geld' };
  }
  /** Verlängert um bis zu n Etagen nach oben, so weit Platz und Geld reichen. */
  extendMany(id: number, n: number): number {
    let k = 0;
    while (k < n && this.extend(id, 1, k + 1 < n)) k++;
    this.changed();
    return k;
  }
  /** quiet: Wege noch nicht neu berechnen, weil gleich weitergebaut wird */
  extend(id: number, dir: 1 | -1, quiet = false): boolean {
    const r = this.extendCost(id, dir);
    const e = this.shaft(id);
    if (!r.ok || !e) return false;
    this.book('build', -r.cost);
    if (dir > 0) e.hi++; else e.lo--;
    const dug = this.dugTiles();
    this.grow(dir > 0 ? e.hi : e.lo, e.x, C.DEFS.elevator.w);
    this.dig(this.dugTiles() - dug);
    if (!quiet) this.changed();
    return true;
  }
  /** Kürzt den Schacht oben (1) oder unten (-1) um eine Etage. */
  shrink(id: number, end: 1 | -1): boolean {
    const e = this.shaft(id);
    if (!e || e.hi - e.lo < 2) return false;
    const riders = this.unload(e);
    if (end > 0) e.hi--; else e.lo++;
    for (const c of e.cars) c.p = Math.max(e.lo, Math.min(e.hi, Math.round(c.p)));
    this.changed();
    this.fixLegs(id);
    for (const p of riders) this.nextLeg(p);
    return true;
  }
  /** Lässt alle auf der nächsten Etage aussteigen und löst die Schlangen auf. */
  private unload(e: Shaft): Person[] {
    const out: Person[] = [];
    for (const c of e.cars) {
      for (const id of c.r) { const p = this.person(id); p.f = Math.round(c.p); p.x = e.x + 1; p.st = 'walk'; p.leg = null; out.push(p); }
      c.r = []; c.d = 0; c.door = 0;
    }
    e.q = {};
    e.calls = [];
    return out;
  }
  setPlan(id: number, part: number, mode: number) {
    const e = this.shaft(id);
    if (!e || part < 0 || part > 2 || mode < 0 || mode > 3) return;
    e.plan[part] = mode;
    this.version++;
  }
  setFilm(id: number, hit: boolean): boolean {
    const u = this.unit(id);
    const cost = hit ? C.FILM_COST.hit : C.FILM_COST.classic;
    if (u?.type !== 'cinema' || this.state.cash < cost) return false;
    this.book('fun', -cost);
    u.film = 0;
    u.hit = hit;
    // Die Werbung wirkt sofort: Ist es noch früh genug, kommen heute zusätzliche Gäste.
    if (tod(this.state.tick) < 1300) this.planGuests(u, 0.5);
    this.version++;
    return true;
  }
  addCar(id: number): boolean {
    const e = this.shaft(id);
    if (!e || e.cars.length >= C.MAX_CARS || this.state.cash < C.CAR_COST) return false;
    this.book('build', -C.CAR_COST);
    e.cars.push({ p: e.lo, d: 0, door: 0, r: [] });
    this.version++;
    return true;
  }
  setTier(id: number, tier: number) {
    const u = this.unit(id);
    if (!u || !C.DEFS[u.type].prices || (u.type === 'condo' && u.rented)) return;
    u.tier = tier;
    this.version++;
  }

  demolish(id: number, burnt = false) {
    const s = this.state;
    const u = this.unit(id);
    if (u) {
      if (!burnt && u.type === 'condo' && u.rented) this.book('sales', -this.refund(u));
      this.vacate(u);
      s.units = s.units.filter((x) => x !== u);
      this.units.delete(id);
      this.changed();
      // Ohne Umsteige-Lobby hält der Express hier nicht mehr.
      if (u.type === 'skylobby') for (const e of s.shafts) if (e.express) { const riders = this.unload(e); this.fixLegs(e.id); for (const p of riders) this.nextLeg(p); }
      for (const p of [...s.people]) if (p.gate === id) { p.gate = 0; if (p.goal === 0 && p.st !== 'out' && p.st !== 'in') this.reroute(p, 0); }
      for (const p of [...s.people]) {
        if (p.at === id) { p.at = 0; this.startTrip(p, p.unit && this.unit(p.unit) ? p.unit : 0); }
        else if (p.goal === id && p.st !== 'out') this.reroute(p, p.unit);
        p.plan = p.plan.filter((e) => e.g !== id);
      }
      return;
    }
    const e = this.shaft(id);
    if (e) {
      const riders = this.unload(e);
      s.shafts = s.shafts.filter((x) => x !== e);
      this.changed();
      this.fixLegs(id);
      for (const p of riders) this.nextLeg(p);
      return;
    }
    if (s.stairs.some((t) => t.id === id)) {
      s.stairs = s.stairs.filter((t) => t.id !== id);
      this.changed();
      this.fixLegs(id);
    }
  }
  private fixLegs(id: number) {
    for (const p of [...this.state.people]) if (p.leg && p.leg.k !== 'final' && p.leg.id === id) this.nextLeg(p);
  }

  // ───────────── Zwischenfälle

  private canBurn = (u: Unit) => u.f > 0 && !['skylobby', 'observatory', 'security', 'clinic'].includes(u.type);
  /** Der Raum ist zerstört. Die Versicherung zahlt den halben Neupreis. */
  private wreck(u: Unit) {
    this.book('loss', C.DEFS[u.type].cost / 2);
    this.demolish(u.id, true);
  }
  isBurning = (id: number) => !!this.state.fire?.units.some((b) => b.id === id);
  startFire(u: Unit) {
    this.state.fire = { units: [{ id: u.id, t: this.state.tick }], help: 0, lost: 0 };
    this.flee(u);
    this.events.push({ k: 'fire', unit: u.id, guarded: this.guarded(u.f) });
  }
  private flee(u: Unit) {
    for (const p of [...this.state.people]) if (p.at === u.id && p.st === 'in') {
      p.plan = p.plan.filter((e) => e.t - this.state.tick > 400);
      this.startTrip(p, 0);
    }
  }
  callBrigade(): boolean {
    const { fire, cash, tick } = this.state;
    if (!fire || fire.help || cash < C.FIRE_COST) return false;
    this.book('loss', -C.FIRE_COST);
    fire.help = tick + C.FIRE_HELP;
    return true;
  }
  private tickFire() {
    const s = this.state;
    const fire = s.fire!;
    if (fire.help && s.tick >= fire.help) fire.units = [];
    for (const b of [...fire.units]) {
      const u = this.unit(b.id);
      const age = s.tick - b.t;
      if (!u || (this.guarded(u.f) && age >= C.FIRE_GUARD)) { fire.units = fire.units.filter((x) => x !== b); continue; }
      if (age >= C.FIRE_BURN) {
        fire.units = fire.units.filter((x) => x !== b);
        fire.lost++;
        this.wreck(u);
        continue;
      }
      if (age % 100 === 0 && age > 0 && fire.units.length + fire.lost < C.FIRE_MAX && this.rnd() < C.FIRE_SPREAD) {
        const near = s.units.filter((o) => o !== u && this.canBurn(o) && !this.isBurning(o.id)
          && ((o.f === u.f && o.x < u.x + u.w + 2 && o.x + o.w > u.x - 2) || (Math.abs(o.f - u.f) === 1 && o.x < u.x + u.w && o.x + o.w > u.x)));
        const next = near[Math.floor(this.rnd() * near.length)];
        if (next) { fire.units.push({ id: next.id, t: s.tick }); this.flee(next); }
      }
    }
    if (fire.units.length) return;
    s.fire = null;
    this.events.push({ k: 'alert', tone: fire.lost ? 'bad' : 'good', text: fire.lost ? `Feuer aus. ${fire.lost === 1 ? 'Ein Raum ist' : `${fire.lost} Räume sind`} abgebrannt, die Versicherung zahlt die Hälfte` : 'Feuer gelöscht, nichts ist abgebrannt' });
  }

  get ransom() { return Math.round(Math.max(100_000, Math.min(400_000, this.state.cash * 0.15)) / 10_000) * 10_000; }
  startBomb(u: Unit) {
    // Je mehr Sicherheitsdienste, desto kleiner das Suchgebiet
    const span = Math.max(2, 9 - 2 * this.count('security'));
    const lo = Math.max(1, u.f - Math.floor(this.rnd() * (span + 1)));
    const hi = Math.min(this.state.floors.length - 1, lo + span);
    this.state.bomb = { unit: u.id, until: this.state.tick + C.BOMB_TIME, lo, hi };
    this.events.push({ k: 'bomb', price: this.ransom, lo, hi });
  }
  payRansom(): boolean {
    if (!this.state.bomb || this.state.cash < this.ransom) return false;
    this.book('loss', -this.ransom);
    this.state.bomb = null;
    return true;
  }
  /** Der Spieler tippt einen Raum an. true, wenn der Koffer dort stand. */
  searchRoom(id: number): boolean {
    if (this.state.bomb?.unit !== id) return false;
    this.state.bomb = null;
    this.book('rewards', C.BOMB_REWARD);
    this.events.push({ k: 'alert', tone: 'good', text: `Koffer gefunden und entschärft! +${C.BOMB_REWARD / 1000}k` });
    return true;
  }
  private tickBomb() {
    const s = this.state;
    const b = s.bomb!;
    const u = this.unit(b.unit);
    if (!u) { s.bomb = null; return; }
    if (s.tick < b.until) return;
    s.bomb = null;
    if (this.guarded(u.f) && this.rnd() < 0.5) {
      this.events.push({ k: 'alert', tone: 'good', f: u.f, x: u.x, unit: u.id, text: 'Die Sicherheit hat den Koffer in letzter Sekunde entschärft' });
      return;
    }
    const hit = s.units.filter((o) => o !== u && this.canBurn(o) && Math.abs(o.f - u.f) <= 1 && o.x < u.x + u.w && o.x + o.w > u.x).slice(0, 2);
    for (const o of [u, ...hit]) this.wreck(o);
    this.events.push({ k: 'boom', lost: hit.length + 1 });
  }
  /** Feuer und Drohungen gibt es ab 3 Sternen, nie beides zugleich. */
  private incidents(now: number) {
    const s = this.state;
    const day = dayOf(s.tick);
    if (s.fire || s.bomb) return;
    const pick = (list: Unit[]) => list[Math.floor(this.rnd() * list.length)];
    if (now === 700 && day >= s.danger.fire) {
      const u = pick(s.units.filter((u) => this.canBurn(u) && u.rented));
      s.danger.fire = day + 8 + Math.floor(this.rnd() * 6);
      if (u) this.startFire(u);
    } else if (now === 250 && day >= s.danger.bomb) {
      const u = pick(s.units.filter((u) => this.canBurn(u) && heightOf(u.type) === 1));
      s.danger.bomb = day + 11 + Math.floor(this.rnd() * 7);
      if (u) this.startBomb(u);
    }
  }

  // ───────────── Finale

  get observatory() { return this.state.units.find((u) => u.type === 'observatory'); }
  /** Findet heute die große Eröffnung statt? */
  get galaToday() { const o = this.observatory; return !!o && !this.state.finale && isWeekend(this.state.tick) && this.reachable(o.f); }
  private judgeGala() {
    const o = this.observatory;
    if (!o || !this.galaToday) return;
    if (o.guests >= C.GALA_NEED) {
      this.state.finale = dayOf(this.state.tick);
      this.book('rewards', C.GALA_REWARD);
      this.events.push({ k: 'finale' });
    } else if (o.guests) this.events.push({ k: 'alert', tone: 'bad', f: o.f, x: o.x, unit: o.id, text: `Eröffnung verschoben: Nur ${o.guests} von ${C.GALA_NEED} Gästen waren pünktlich oben. Nächster Versuch am Wochenende` });
  }

  // ───────────── Mieter

  /** Rückzahlung beim Auszug: höchstens der halbe Neupreis, damit Wiederverkauf kein Gewinn ist. */
  refund = (u: Unit) => Math.min(u.paid, C.DEFS.condo.prices![u.tier] * C.REFUND);

  /** Lärm von Nachbarn auf derselben Etage. Zählt ab 2 Sternen, dann sind die Leute anspruchsvoller. */
  private noise = new Map<number, { v: number; from: Unit | null }>();
  unitNoise(u: Unit): { v: number; from: Unit | null } {
    const none = { v: 0, from: null };
    if (this.state.stars < 2 || !isQuiet(u.type)) return none;
    let r = this.noise.get(u.id);
    if (!r) {
      r = none;
      for (const o of this.neighbours(u.f, u.x, u.w)) {
        const n = C.DEFS[o.type].noise ?? 0;
        if (n > r.v) r = { v: n, from: o };
      }
      this.noise.set(u.id, r);
    }
    return r;
  }
  private neighbours = (f: number, x: number, w: number) =>
    this.state.units.filter((o) => f >= o.f && f < o.f + heightOf(o.type) && o.x !== x && o.x < x + w + C.NOISE_RANGE && o.x + o.w > x - C.NOISE_RANGE);
  private noiseWarning(type: BuildType, f: number, x: number): string | undefined {
    if (this.state.stars < 2) return;
    const near = this.neighbours(f, x, C.DEFS[type].w);
    if (isQuiet(type)) {
      const o = near.filter((o) => C.DEFS[o.type].noise).sort((a, b) => C.DEFS[b.type].noise! - C.DEFS[a.type].noise!)[0];
      return o && `Laut hier: ${C.DEFS[o.type].name} nebenan`;
    }
    if (C.DEFS[type].noise) {
      const o = near.find((o) => isQuiet(o.type));
      return o && `Stört nebenan: ${C.DEFS[o.type].name}`;
    }
  }
  /** Räume, deren Mieter Stress haben können */
  hasStress = (u: Unit) => isHome(u.type) || u.type === 'hotel';

  unitPeople = (u: Unit) => this.state.people.filter((p) => p.unit === u.id);

  liveStress(p: Person): number {
    const now = p.el + (p.st === 'wait' || p.st === 'ride' ? this.state.tick - p.t0 : 0);
    return Math.min(C.STRESS_CAP, Math.max(p.avg, now));
  }
  /** Bewertung wie im Original: Schnitt der Leute plus Preisaufschlag. */
  unitStress(u: Unit): number {
    if (u.tier === 0 || !this.hasStress(u)) return 0;
    const extra = C.TIER_STRESS[u.tier] + this.unitNoise(u).v - (C.PATIENCE[this.state.stars] ?? 0);
    if (u.type === 'hotel') return Math.max(0, Math.min(C.STRESS_CAP, Math.round(u.score + extra)));
    let sum = 0;
    let n = 0;
    for (const p of this.byUnit.get(u.id) ?? []) if (p.trips) { sum += p.avg; n++; }
    return n ? Math.max(0, Math.min(C.STRESS_CAP, Math.round(sum / n + extra))) : 0;
  }
  private byUnitCache: { n: number; last: number; map: Map<number, Person[]> } | null = null;
  private get byUnit(): Map<number, Person[]> {
    const ps = this.state.people;
    const last = ps.length ? ps[ps.length - 1].id : 0;
    if (!this.byUnitCache || this.byUnitCache.n !== ps.length || this.byUnitCache.last !== last) {
      const map = new Map<number, Person[]>();
      for (const p of ps) if (p.unit) map.get(p.unit)?.push(p) ?? map.set(p.unit, [p]);
      this.byUnitCache = { n: ps.length, last, map };
    }
    return this.byUnitCache.map;
  }

  /** Häufigster Grund für den Stress in dieser Einheit. */
  unitCause(u: Unit): Cause | null {
    const noise = this.unitNoise(u).v;
    if (noise && (u.type === 'hotel' ? u.score : (this.byUnit.get(u.id) ?? []).reduce((a, p) => a + p.avg, 0) / (this.byUnit.get(u.id)?.length || 1)) < noise * 2) return { kind: 'noise' };
    const ps = (this.byUnit.get(u.id) ?? []).filter((p) => p.cause && p.avg >= 40);
    if (!ps.length) return null;
    return ps.reduce((a, b) => (b.avg > a.avg ? b : a)).cause;
  }

  private addPerson(kind: Person['kind'], unit: number, seat: number): Person {
    const p: Person = {
      id: this.state.nextId++, kind, unit, seat, gate: 0, f: 0, x: this.outsideX(), st: 'out', at: 0, goal: 0, plan: [],
      leg: null, legX: 0, timer: 0, t0: 0, el: 0, avg: 0, trips: 0, cause: null,
    };
    this.state.people.push(p);
    this.people.set(p.id, p);
    return p;
  }
  private removePerson(p: Person) {
    if (p.leg?.k === 'elevator') { const e = this.shaft(p.leg.id); if (e) removeFromShaft(e, p.id); }
    const u = this.unit(p.at) ?? (p.goal > 0 ? this.unit(p.goal) : undefined);
    if (u && isVenue(u.type)) u.seats = Math.max(0, u.seats - 1);
    this.state.people = this.state.people.filter((q) => q !== p);
    this.people.delete(p.id);
    if (p.kind === 'vip') this.judgeVip(p);
    const room = p.kind === 'hotel' || p.kind === 'vip' ? this.unit(p.unit) : undefined;
    if (room?.rented && !this.state.people.some((q) => q.unit === room.id)) this.checkOut(room);
  }
  private outsideX() {
    const { l, r } = this.state.floors[0];
    return this.rnd() < 0.5 ? l - OUTSIDE : r + OUTSIDE;
  }

  // ───────────── Hotel und Reinigung

  private bookRooms() {
    const s = this.state;
    const rep = this.reputation;
    for (const u of s.units) {
      if (u.type !== 'hotel' || u.rented || u.dirty || !this.reachable(u.f)) continue;
      const v = this.unitStress(u);
      const like = v < C.STRESS_TENSE ? 1 : v < C.STRESS_HIGH ? 0.6 : v < C.STRESS_LEAVE ? 0.3 : 0.1;
      if (this.rnd() > C.TIER_DEMAND[u.tier] * 0.32 * like * rep * (isWeekend(s.tick) ? 1.4 : 1)) continue;
      u.rented = true;
      u.guests = 0;
      u.paid = C.DEFS.hotel.prices![u.tier];
      const come = s.tick + 5 + Math.floor(this.rnd() * 60);
      const dinner = this.rnd() < 0.5;
      for (let i = 0; i < 2; i++) {
        const p = this.addPerson('hotel', u.id, i);
        p.plan = [{ t: come + i * 4, g: u.id }];
        if (dinner && tod(s.tick) < 1850) p.plan.push({ t: come + 170 + i * 4, g: -2 });
      }
    }
  }
  /** Der letzte Gast ist weg: Er zahlt, das Zimmer muss gereinigt werden. */
  private checkOut(u: Unit) {
    u.rented = false;
    if (!u.guests) { u.score = u.score * 0.6 + C.STRESS_CAP * 0.4; return; }
    u.dirty = true;
    u.guests = 0;
    this.state.totals.nights++;
    this.book('hotel', u.paid);
    this.events.push({ k: 'money', amount: u.paid, f: u.f, x: u.x + u.w / 2 });
  }
  private nextRoom(p: Person): Unit | null {
    const staff = this.state.people.filter((q) => q.kind === 'staff' && q !== p && q.st !== 'out');
    let best: Unit | null = null;
    let cost = Infinity;
    for (const u of this.state.units) {
      if (!u.dirty || !this.staffRoutes.reachable(p.f, u.f) || staff.some((q) => q.goal === u.id)) continue;
      const c = Math.abs(u.f - p.f) * 20 + Math.abs(u.x - p.x);
      if (c < cost) { cost = c; best = u; }
    }
    return best;
  }
  private tickCleaner(p: Person) {
    const now = tod(this.state.tick);
    const room = this.unit(p.at);
    if (room?.dirty && p.timer > 0 && --p.timer === 0) room.dirty = false;
    if (p.timer > 0 || (this.state.tick + p.id) % 10 || now > 1550) return;
    const next = this.nextRoom(p);
    if (next) this.startTrip(p, next.id);
    else if (p.at !== p.unit) this.startTrip(p, p.unit);
  }

  /** Sucht mittags das beste Zimmer für den VIP aus. */
  private inviteVip() {
    const s = this.state;
    const rooms = s.units.filter((u) => u.type === 'hotel' && !u.rented && !u.dirty && this.reachable(u.f));
    rooms.sort((a, b) => this.unitNoise(a).v - this.unitNoise(b).v || a.f - b.f);
    const u = rooms[0];
    s.vip.worst = 0;
    if (!u) { this.vipResult('Kein sauberes Hotelzimmer war frei.'); return; }
    u.rented = true;
    u.guests = 0;
    u.paid = C.DEFS.hotel.prices![3];
    const p = this.addPerson('vip', u.id, 0);
    p.plan = [{ t: s.tick + 60, g: u.id }, { t: s.tick + 420, g: -2 }];
    this.events.push({ k: 'alert', tone: 'info', vip: true, f: u.f, x: u.x, unit: u.id, text: `Der VIP ist da und wohnt auf Etage ${u.f}` });
  }
  private judgeVip(p: Person) {
    const u = this.unit(p.unit);
    const { worst } = this.state.vip;
    const from = u && this.unitNoise(u).from;
    this.vipResult(!u?.guests ? 'Er kam nicht bis in sein Zimmer.' : from ? `Zu laut: ${C.DEFS[from.type].name} neben seinem Zimmer.` : worst > C.VIP_LIMIT ? 'Die Wege waren ihm zu lang. Mehr Kabinen oder ein Expressaufzug helfen.' : '', u);
  }
  private vipResult(problem: string, u?: Unit) {
    const { vip, tick } = this.state;
    vip.last = problem || 'Er war sehr zufrieden.';
    vip.day = dayOf(tick) + (problem ? 3 : 6);
    if (!problem) { vip.ok = true; this.book('rewards', C.VIP_REWARD); }
    this.events.push({ k: 'alert', vip: true, tone: problem ? 'bad' : 'good', f: u?.f, x: u?.x, text: problem ? `VIP unzufrieden: ${problem}` : `Der VIP war begeistert! +${C.VIP_REWARD / 1000}k` });
  }

  private moveIn(u: Unit) {
    const s = this.state;
    const def = C.DEFS[u.type];
    u.rented = true;
    this.events.push({ k: 'movein' });
    u.bad = 0;
    u.fresh = false;
    if (u.type === 'office') this.assignParking();
    // Der erste angebrochene Tag zählt für Läden noch nicht.
    if (u.type === 'shop') { u.bad = -1; u.guests = 0; if (tod(s.tick) < 1200) this.planGuests(u); return; }
    if (u.type === 'condo') {
      u.paid = def.prices![u.tier] * (u.used ? C.REFUND : 1);
      u.used = true;
      this.book('sales', u.paid);
      s.totals.sold++;
      this.events.push({ k: 'money', amount: u.paid, f: u.f, x: u.x + u.w / 2 });
    }
    const now = tod(s.tick);
    for (let i = 0; i < (def.people ?? 0); i++) {
      const p = this.addPerson(u.type === 'office' ? 'worker' : 'resident', u.id, i);
      if (u.type === 'condo') p.plan = [{ t: s.tick + 10 + Math.floor(this.rnd() * 150), g: u.id }];
      else if (now < 900 && !isWeekend(s.tick)) {
        p.plan = [{ t: s.tick + 10 + Math.floor(this.rnd() * 150), g: u.id }, { t: s.tick - now + 1600 + Math.floor(this.rnd() * 320), g: 0 }];
      }
    }
  }
  private vacate(u: Unit) {
    u.rented = false;
    for (const p of this.unitPeople(u)) this.removePerson(p);
    this.assignParking();
  }

  private planDay(p: Person) {
    const s = this.state;
    const t = (a: number, b: number) => s.tick + a + Math.floor(this.rnd() * (b - a));
    const we = isWeekend(s.tick);
    p.gate = p.kind === 'worker' ? this.parking.get(p.unit)?.id ?? this.metroGate(0.5) : p.kind === 'resident' ? this.metroGate(0.5) : 0;
    if (p.kind === 'hotel' || p.kind === 'vip') p.plan = [{ t: t(20, 430), g: 0 }];
    else if (p.kind === 'staff') {
      const from = Math.max(20, tod(s.tick) + 10);
      const start = s.tick - tod(s.tick);
      p.plan = [{ t: start + from + Math.floor(this.rnd() * 100), g: p.unit }, { t: start + 1650 + Math.floor(this.rnd() * 120), g: 0 }];
    } else if (p.kind === 'worker') {
      if (we) { p.plan = p.at ? [{ t: t(0, 60), g: 0 }] : []; return; }
      const come = t(20, 180) + Math.floor(this.rnd() * 160);
      const lunch = t(430, 950);
      p.plan = [{ t: come, g: p.unit }, ...(s.stars > 2 && this.rnd() < C.SICK_CHANCE ? [{ t: come + 60, g: -5 }] : []), { t: lunch, g: -1 }, { t: t(1600, 1920), g: 0 }];
    } else if (p.kind === 'resident') {
      p.plan = [];
      if (we) {
        if (this.rnd() < 0.7) p.plan.push({ t: t(300, 1000), g: s.stars > 1 && this.rnd() < 0.5 ? (s.stars > 2 && this.rnd() < 0.4 ? -4 : -3) : -1 });
        if (this.rnd() < 0.4) p.plan.push({ t: t(1500, 1700), g: 0 }, { t: t(1950, 2250), g: p.unit });
      } else if (p.seat < 2) {
        p.plan.push({ t: t(10, 280), g: 0 }, { t: t(1580, 2050), g: p.unit });
        if (s.stars > 1 && this.rnd() < 0.3) p.plan.push({ t: s.tick + 2060, g: -2 });
      } else {
        if (this.rnd() < 0.5) p.plan.push({ t: t(500, 1100), g: -1 });
      }
      if (p.at !== p.unit) p.plan.unshift({ t: s.tick, g: p.unit });
    }
  }
  /** Zieht der Film noch? Der Reiz sinkt mit jedem Tag. */
  filmAppeal = (u: Unit) => Math.max(0.2, 1 - (u.film ?? 0) * (u.hit ? 0.08 : 0.11));
  private planGuests(u: Unit, share = 1) {
    const s = this.state;
    if (u.type === 'clinic' || !this.reachable(u.f)) return;
    const we = isWeekend(s.tick);
    // Laufkundschaft schaut lieber in die unteren Etagen. Umsteige-Lobbys wirken wie ein zweites Erdgeschoss.
    const near = Math.min(u.f, ...[...this.sky].map((f) => Math.abs(u.f - f)));
    const low = near <= 3 ? 1.5 : near <= 8 ? 1 : 0.6;
    const metro = s.units.some((m) => m.type === 'metro' && this.reachable(m.f));
    let base = 0;
    let open = 0;
    let close = 0;
    switch (u.type) {
      case 'shop': [base, open, close] = [(we ? 22 : 13) * low, 300, 1700]; break;
      case 'restaurant': [base, open, close] = [(we ? 24 : 15) * Math.max(1, low), 1450, 2050]; break;
      case 'cinema': [base, open, close] = [(we ? 50 : 34) * (u.hit ? 1.4 : 1) * this.filmAppeal(u) * Math.max(0.8, Math.min(1.2, low)), 900, 1900]; break;
      case 'observatory': [base, open, close] = this.galaToday ? [60, 300, 800] : [25, 900, 1800]; break;
      case 'party': [base, open, close] = [we || this.rnd() < 0.75 ? 40 : 0, 1130, 1260]; break;
      default: [base, open, close] = [we ? 14 : 6, 200, 2000];
    }
    const party = u.type === 'party' || (u.type === 'observatory' && this.galaToday);
    if (party && !base) return;
    const n = Math.floor((base * (metro && !party ? C.METRO_BOOST : 1) + (party ? 0 : this.rnd() * 6)) * share);
    const from = Math.max(open, tod(s.tick) + 20);
    if (from >= close) return;
    for (let i = 0; i < n; i++) {
      const p = this.addPerson('guest', 0, i);
      p.gate = this.metroGate(0.6);
      p.plan = [{ t: s.tick - tod(s.tick) + from + Math.floor(this.rnd() * (close - from)), g: u.id }];
    }
  }

  // ───────────── Wege

  private pickVenue(p: Person, type: RoomType): Unit | null {
    let best: Unit | null = null;
    let cost = Infinity;
    for (const u of this.state.units) {
      if (u.type !== type || !u.rented || u.seats >= C.DEFS[type].seats! || !this.routes.reachable(p.f, u.f)) continue;
      const c = Math.abs(u.f - p.f) * 20 + Math.abs(u.x - p.x) + u.seats * 3;
      if (c < cost) { cost = c; best = u; }
    }
    return best;
  }

  private startTrip(p: Person, g: Goal) {
    let gate = p.st === 'out' ? this.gateOf(p) : undefined;
    // Ist die Schlange unten lang, nehmen Neue lieber den Eingang oben.
    if (gate && this.queueAt(gate.f) >= C.GATE_QUEUE) gate = undefined;
    if (p.st === 'out') p.f = gate ? gate.f : 0;
    if (g < 0) {
      const back = p.unit;
      const u = this.pickVenue(p, VENUES[g]);
      if (!u && g === -5) this.sample(p, 220, { kind: 'sick' });
      if (!u && g !== -1) return;
      p.plan.unshift({ t: this.state.tick + (STAY[VENUES[g]] ?? 260) + Math.floor(this.rnd() * 60), g: back });
      if (u) { u.seats++; g = u.id; } else g = 0;
    } else if (g > 0) {
      const u = this.unit(g);
      if (!u) { if (p.kind === 'guest') this.removePerson(p); return; }
      if (isVenue(u.type)) {
        if (!u.rented || u.seats >= C.DEFS[u.type].seats! || !this.routes.reachable(p.f, u.f)) { if (p.kind === 'guest') this.removePerson(p); return; }
        u.seats++;
      }
    }
    if ((g === 0 && p.st === 'out') || (g > 0 && p.at === g)) return;
    const from = this.unit(p.at);
    if (from && isVenue(from.type) && p.st === 'in') from.seats = Math.max(0, from.seats - 1);
    p.at = 0;
    p.goal = g;
    p.el = 0;
    if (p.st === 'out') p.x = gate ? gate.x + 2 + this.rnd() * (gate.w - 4) : this.outsideX();
    this.nextLeg(p);
  }
  /** Ziel unterwegs ändern, z. B. weil der Raum abgerissen wurde. */
  private reroute(p: Person, g: Goal) {
    if (p.st === 'ride') { p.goal = g; return; }
    if (p.st === 'wait' && p.leg?.k === 'elevator') { const e = this.shaft(p.leg.id); if (e) removeFromShaft(e, p.id); }
    p.goal = g;
    this.nextLeg(p);
  }

  private nextLeg(p: Person) {
    const s = this.state;
    const goal = p.goal > 0 ? this.unit(p.goal) : undefined;
    const exit = goal ? undefined : this.gateOf(p);
    const tf = goal ? goal.f : exit ? exit.f : 0;
    p.st = 'walk';
    if (p.f === tf) {
      p.leg = { k: 'final' };
      const { l, r } = s.floors[0];
      p.legX = goal ? goal.x + 1 + ((p.seat * 2.3 + (p.kind === 'worker' ? 0.6 : 1.2)) % (goal.w - 2)) : exit ? exit.x + 2 + ((p.id * 2.3) % (exit.w - 4)) : p.x < (l + r) / 2 ? l - OUTSIDE : r + OUTSIDE;
      return;
    }
    const hop = this.routesOf(p).next(p.f, tf);
    if (!hop) { this.noRoute(p); return; }
    if (hop.k === 'stairs') {
      const base = Math.min(p.f, hop.to);
      const far = (t: Stairs) => Math.abs(t.x - p.x) + (t.esc ? 0 : 14);
      const st = s.stairs.filter((t) => t.f === base).reduce((a, b) => (far(b) < far(a) ? b : a));
      p.leg = { k: 'stairs', id: st.id, to: hop.to };
      p.legX = hop.to > p.f ? st.x + 0.5 : st.x + 3;
    } else {
      let best: Shaft | null = null;
      let cost = Infinity;
      for (const e of s.shafts) {
        if (!stopsAt(e, p.f, this.sky) || !stopsAt(e, hop.to, this.sky) || (e.service && p.kind !== 'staff')) continue;
        const c = (waitingAt(e, p.f).length * 12 + e.wait * 0.5) / e.cars.length + Math.abs(e.x - p.x) * 1.5 - (e.service ? 500 : 0) - (e.express ? Math.abs(hop.to - p.f) * 2 : 0);
        if (c < cost) { cost = c; best = e; }
      }
      p.leg = { k: 'elevator', id: best!.id, to: hop.to };
      const taken = (x: number) => s.shafts.some((e) => e !== best && p.f >= e.lo && p.f <= e.hi && x > e.x - 1 && x < e.x + C.DEFS.elevator.w);
      let side = p.x < best!.x ? -1 : 1;
      // Nicht im Nachbarschacht anstehen, wenn die andere Seite frei ist
      if (taken(side < 0 ? best!.x - 0.6 : best!.x + 3.1) && !taken(side < 0 ? best!.x + 3.1 : best!.x - 0.6)) side = -side;
      const n = waitingAt(best!, p.f).length % 12;
      p.legX = side < 0 ? best!.x - 0.6 - n * 0.5 : best!.x + 3.1 + n * 0.5;
      const fl = this.floorAt(p.f)!;
      p.legX = Math.max(fl.l, Math.min(fl.r - 0.6, p.legX));
    }
  }
  private noRoute(p: Person) {
    this.sample(p, C.STRESS_CAP, { kind: 'noroute' });
    if (p.kind === 'guest' || p.goal === 0 || p.f === 0) {
      // Findet niemand einen Weg, verlässt die Person den Turm über den Notausgang.
      const to = p.goal > 0 ? this.unit(p.goal) : undefined;
      if (to && isVenue(to.type)) to.seats--;
      p.goal = 0;
      this.leaveTower(p);
    } else {
      const to = p.goal > 0 ? this.unit(p.goal) : undefined;
      if (to && isVenue(to.type)) to.seats--;
      p.goal = 0;
      this.leaveTower(p);
    }
  }
  private leaveTower(p: Person) {
    if (p.kind === 'guest' || p.kind === 'hotel' || p.kind === 'vip') { this.removePerson(p); return; }
    p.st = 'out'; p.at = 0; p.f = 0; p.leg = null; p.el = 0; p.x = this.outsideX();
  }

  private sample(p: Person, v: number, cause: Cause | null) {
    v = Math.min(C.STRESS_CAP, v);
    p.avg = p.trips ? p.avg * 0.7 + v * 0.3 : v;
    p.trips++;
    if (p.kind === 'vip') this.state.vip.worst = Math.max(this.state.vip.worst, v);
    if (cause && v >= 40) p.cause = cause;
    const u = this.unit(p.unit);
    if (u) u.fresh = true;
    if (u?.type === 'hotel') u.score = u.score * 0.8 + v * 0.2;
  }

  private finish(p: Person) {
    if (p.el > 0) this.sample(p, p.el, p.cause);
    p.el = 0;
    p.leg = null;
    const u = p.goal > 0 ? this.unit(p.goal) : undefined;
    if (!u) { this.leaveTower(p); return; }
    p.st = 'in';
    p.at = u.id;
    if (p.kind === 'staff') { p.timer = u.dirty ? C.CLEAN_TICKS : 0; return; }
    if (u.type === 'hotel') u.guests++;
    if (isVenue(u.type)) {
      u.guests++;
      if (u.type === 'food') this.state.totals.guests++;
      if (u.type === 'shop') this.state.totals.customers++;
      if (p.kind === 'guest') {
        const now = this.state.tick;
        // Eine Feier endet für alle gleichzeitig.
        const stay = u.type === 'party' ? Math.max(60, 1620 - tod(now)) : u.type === 'observatory' && this.galaToday ? Math.max(60, 1900 - tod(now)) : u.type === 'cinema' ? 300 : 110;
        p.plan.push({ t: now + stay + Math.floor(this.rnd() * 60), g: 0 });
      }
    }
  }

  isEsc = (id: number) => this.state.stairs.some((t) => t.id === id && t.esc);

  private tickPerson(p: Person) {
    const s = this.state;
    switch (p.st) {
      case 'in':
      case 'out':
        if (p.plan.length && s.tick >= p.plan[0].t) this.startTrip(p, p.plan.shift()!.g);
        else if (p.kind === 'staff') { if (p.st === 'in') this.tickCleaner(p); }
        else if (p.kind === 'guest' && p.st === 'out' && !p.plan.length) this.removePerson(p);
        return;
      case 'walk': {
        const d = p.legX - p.x;
        if (Math.abs(d) > C.WALK_SPEED) { p.x += Math.sign(d) * C.WALK_SPEED; return; }
        p.x = p.legX;
        if (!p.leg || p.leg.k === 'final') this.finish(p);
        else if (p.leg.k === 'stairs') { p.st = 'stairs'; p.timer = this.isEsc(p.leg.id) ? C.ESC_TICKS : C.STAIR_TICKS; }
        else { p.st = 'wait'; p.t0 = s.tick; enqueue(this.shaft(p.leg.id)!, p); }
        return;
      }
      case 'stairs':
        if (--p.timer > 0) return;
        if (p.leg?.k === 'stairs') {
          p.x = p.leg.to > p.f ? p.legX + 2.5 : p.legX - 2.5;
          p.f = p.leg.to;
          p.el += this.isEsc(p.leg.id) ? C.ESC_STRESS : C.STAIR_STRESS;
          if (p.cause?.kind !== 'elevator' || p.el > 100) p.cause = { kind: 'stairs' };
        }
        this.nextLeg(p);
        return;
    }
  }

  // ───────────── Takt

  tick() {
    const s = this.state;
    s.tick++;
    const now = tod(s.tick);
    if (now === 0) this.newDay();
    for (const p of [...s.people]) this.tickPerson(p);
    const hooks = {
      person: this.person,
      boarded: (p: Person, e: Shaft) => {
        p.st = 'ride';
        e.wait = e.wait * 0.92 + (s.tick - p.t0) * 0.08;
        // In der Umsteige-Lobby wartet es sich angenehmer.
        if (this.sky.has(p.f)) p.t0 += Math.floor((s.tick - p.t0) / 2);
      },
      arrived: (p: Person, e: Shaft, f: number) => {
        const t = s.tick - p.t0;
        p.el += t;
        if (t >= 40) p.cause = { kind: 'elevator', shaft: e.id };
        p.f = f;
        p.x = e.x + 1.2;
        this.nextLeg(p);
      },
      fast: s.stars > 2,
      park: (e: Shaft, i: number) => this.parkAt(e, i, now),
    };
    for (const e of s.shafts) {
      tickShaft(e, hooks);
      if (!e.calls.length) e.wait *= 0.998;
    }
    if (s.tick % 30 === 0 && now < 1700) this.tryMoveIns();
    if (s.tick % 30 === 0 && s.stars > 1 && now > 1450 && now < 2050) this.bookRooms();
    if (now === 1400 && s.stars > 2 && s.vip.day === dayOf(s.tick)) this.inviteVip();
    if (s.fire) this.tickFire();
    if (s.bomb) this.tickBomb();
    if (s.stars > 2) this.incidents(now);
    if (now === 1700 && s.stars > 4) this.judgeGala();
    if (s.tick % 100 === 0) this.watchQueues();
    if (s.tick % 10 === 0) this.checkGoals();
  }

  /** Zeitplan: Wo wartet eine leere Kabine gerade? */
  private parkAt(e: Shaft, i: number, now: number): number | null {
    const mode = e.plan[now < 400 ? 0 : now < 1550 ? 1 : 2];
    if (!mode) return null;
    const v = this.stopsOf(e);
    if (!v.length) return null;
    if (mode === 1) return v.includes(0) ? 0 : v[0];
    if (mode === 3) return v[v.length - 1];
    return v[Math.round(((i + 0.5) / e.cars.length) * (v.length - 1))];
  }

  /** Stress im ganzen Turm, im Schnitt über alle Mieter. */
  get avgStress(): number {
    const v = this.state.units.filter((u) => u.rented && this.hasStress(u)).map((u) => this.unitStress(u));
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
  }
  /** Der Ruf des Turms (0 bis 1): Gestresste Mieter schrecken neue ab. */
  get reputation(): number {
    return Math.max(0.03, Math.min(1, (C.STRESS_LEAVE - this.avgStress) / (C.STRESS_LEAVE - C.STRESS_TENSE)) * (1 - this.state.trash * 0.06));
  }

  private tryMoveIns() {
    const rep = this.reputation;
    for (const u of this.state.units) {
      if (u.rented || u.type === 'hotel' || this.state.tick < u.coolUntil || !this.reachable(u.f)) continue;
      if (this.rnd() < C.TIER_DEMAND[u.tier] * 0.35 * rep) this.moveIn(u);
    }
  }

  /** Wartezeit aus den letzten Fahrten und der längsten aktuellen Schlange. */
  shaftWait(e: Shaft): number {
    const oldest = Math.max(0, ...Object.values(e.q).map((q) => (q.length ? this.state.tick - this.person(q[0]).t0 : 0)));
    return Math.max(e.wait, oldest);
  }

  private watchQueues() {
    const s = this.state;
    if (s.tick - this.lastAlert < 1200) return;
    for (const e of s.shafts) if (!e.service) for (const q of Object.values(e.q)) {
      const p = q.length ? this.person(q[0]) : null;
      if (p && s.tick - p.t0 > 180) {
        this.lastAlert = s.tick;
        this.events.push({ k: 'alert', tone: 'bad', f: p.f, x: e.x, shaft: e.id, text: `${floorName(p.f)}: lange Wartezeit an Aufzug ${e.no}` });
        return;
      }
    }
  }

  private checkGoals() {
    const s = this.state;
    s.totals.best = Math.max(s.totals.best, this.population);
    const m = s.mission;
    if (MISSIONS[m.key].value(this) - m.base >= m.goal) {
      this.book('rewards', m.reward);
      this.events.push({ k: 'mission', text: MISSIONS[m.key].title(m.goal), reward: m.reward });
      s.mission = missionFor(this, m.step + 1);
    }
    if (s.stars < 5 && this.starGoals().every((g) => g.ok)) {
      s.stars++;
      if (s.stars === 3) { s.vip.day = dayOf(s.tick) + 3; s.danger = { fire: dayOf(s.tick) + 5, bomb: dayOf(s.tick) + 9 }; }
      this.changed();
      this.events.push({ k: 'star', stars: s.stars });
    }
  }
  /** Was für den nächsten Stern nötig ist */
  starGoals(): { name: string; ok: boolean; state: string }[] {
    const next = this.state.stars + 1;
    const need = C.STAR_POPULATION[next];
    if (!need) return [];
    const pop = this.population;
    const room = (t: RoomType, name = C.DEFS[t].name) => ({ name, ok: this.count(t) > 0, state: this.count(t) ? 'vorhanden' : 'fehlt noch' });
    const goals = [{ name: `${need} Bewohner`, ok: pop >= need, state: `${pop} bisher` }];
    if (next === 3) goals.push(room('security', 'Sicherheitsdienst'));
    if (next === 4) goals.push(room('clinic'), room('recycling'), { name: 'Zufriedener VIP', ok: this.state.vip.ok, state: 'fehlt noch' });
    if (next === 5) goals.push(room('cinema'), room('metro'));
    return goals;
  }

  private newDay() {
    const s = this.state;
    const leaving: Unit[] = [];
    for (const u of s.units) {
      if (u.type === 'clinic') { u.guestsYesterday = u.guests; u.guests = 0; continue; }
      if (C.EARN[u.type]) {
        const fun = u.type !== 'food' && u.type !== 'restaurant';
        // Ohne Feier kostet der Partysaal nichts.
        const pay = u.type === 'party' && !u.guests ? 0 : this.takings(u.type, u.guests);
        this.book(fun ? 'fun' : 'food', pay);
        if (u.type === 'cinema' && (u.film = (u.film ?? 0) + 1) === 7) this.events.push({ k: 'alert', tone: 'info', f: u.f, x: u.x, unit: u.id, text: 'Der Film im Kino zieht kaum noch. Zeit für einen neuen' });
        if (pay) this.events.push({ k: 'money', amount: pay, f: u.f, x: u.x + u.w / 2 });
        u.guestsYesterday = u.guests;
        u.guests = 0;
        continue;
      }
      if (u.type === 'shop') {
        u.guestsYesterday = u.guests;
        u.guests = 0;
        if (!u.rented) continue;
        u.bad = u.guestsYesterday >= C.SHOP_MIN[u.tier] ? Math.min(0, u.bad + 1) : u.bad + 1;
        if (u.bad >= C.BAD_DAYS_TO_LEAVE) {
          u.rented = false;
          u.coolUntil = s.tick + 500;
          this.events.push({ k: 'alert', tone: 'bad', f: u.f, x: u.x, unit: u.id, text: `Laden auf Etage ${u.f} gibt auf: zu wenig Kunden` });
        }
        continue;
      }
      if (!u.rented || !u.fresh || !isHome(u.type)) continue;
      u.fresh = false;
      if (this.unitStress(u) < C.STRESS_LEAVE) { u.bad = 0; continue; }
      u.bad++;
      const name = `${C.DEFS[u.type].name} auf Etage ${u.f}`;
      if (u.bad >= C.BAD_DAYS_TO_LEAVE) leaving.push(u);
      else this.events.push({ k: 'alert', tone: 'bad', f: u.f, x: u.x, unit: u.id, text: `${name}: Mieter droht auszuziehen` });
    }
    const limit = Math.max(1, Math.round(s.units.filter((u) => u.rented && isHome(u.type)).length * C.MAX_LEAVE_SHARE));
    leaving.sort((a, b) => this.unitStress(b) - this.unitStress(a));
    for (const u of leaving.slice(0, limit)) {
      if (u.type === 'condo') this.book('sales', -this.refund(u));
      this.vacate(u);
      u.coolUntil = s.tick + 500;
      this.events.push({ k: 'alert', tone: 'bad', f: u.f, x: u.x, unit: u.id, text: `${C.DEFS[u.type].name} auf Etage ${u.f}: Mieter ausgezogen` });
    }
    if ((dayOf(s.tick) - 1) % C.DAYS_PER_QUARTER === 0) this.newQuarter();
    for (const p of s.people) if (p.kind !== 'guest') this.planDay(p);
    for (const u of s.units) if (isVenue(u.type) && u.rented) this.planGuests(u);
    if (s.stars > 1) this.night();
    if (s.stars > 2) {
      const before = s.trash;
      s.trash = Math.max(0, Math.min(10, s.trash + (this.population > this.trashCapacity ? 1 : -3)));
      if (s.trash > before && (s.trash === 1 || s.trash === 5)) this.events.push({ k: 'alert', tone: 'bad', text: this.count('recycling') ? 'Der Müll stapelt sich: Du brauchst mehr Recycling' : 'Der Müll stapelt sich: Baue ein Recycling' });
      if (s.vip.day <= dayOf(s.tick) && s.vip.day > 0 && !s.people.some((p) => p.kind === 'vip')) {
        s.vip.day = dayOf(s.tick);
        this.events.push({ k: 'alert', vip: true, tone: 'info', text: 'Heute Nachmittag kommt ein VIP. Halte ein sauberes, ruhiges Hotelzimmer frei' });
      }
    }
  }

  /** Tagesergebnis von Imbiss, Restaurant, Kino oder Partysaal */
  takings(t: RoomType, guests: number): number {
    const e = C.EARN[t];
    return e ? Math.min(e.max, e.base + guests * e.per) : 0;
  }
  guarded = (f: number) => this.state.units.some((u) => u.type === 'security' && Math.abs(u.f - f) <= C.GUARD_RANGE);

  /** Nachts kommen manchmal Diebe. */
  private night() {
    const s = this.state;
    if (this.rnd() > C.THEFT_CHANCE) return;
    const rich = s.units.filter((u) => u.rented && ['shop', 'restaurant', 'hotel', 'office', 'cinema'].includes(u.type));
    if (!rich.length) return;
    const u = rich[Math.floor(this.rnd() * rich.length)];
    const where = `${C.DEFS[u.type].name} auf Etage ${u.f}`;
    if (this.guarded(u.f)) { this.events.push({ k: 'alert', tone: 'good', f: u.f, x: u.x, unit: u.id, text: `${where}: Sicherheit hat einen Dieb gestellt` }); return; }
    const loss = Math.round(Math.max(5_000, Math.min(40_000, s.cash * 0.04)) / 1000) * 1000;
    this.book('loss', -loss);
    this.events.push({ k: 'alert', tone: 'bad', f: u.f, x: u.x, unit: u.id, text: `${where}: Diebstahl! ${loss / 1000}k sind weg` });
  }

  private newQuarter() {
    const s = this.state;
    for (const u of s.units) if ((u.type === 'office' || u.type === 'shop') && u.rented) {
      const rent = this.rentOf(u);
      this.book(u.type === 'shop' ? 'shops' : 'rent', rent);
      this.events.push({ k: 'money', amount: rent, f: u.f, x: u.x + u.w / 2 });
    }
    this.book('upkeep', -this.upkeep);
    const total = Object.values(s.ledger).reduce((a, b) => a + b, 0);
    s.history = [{ q: Math.floor((dayOf(s.tick) - 1) / C.DAYS_PER_QUARTER), run: total - s.ledger.build, build: s.ledger.build }, ...s.history].slice(0, 6);
    s.lastLedger = s.ledger;
    s.ledger = emptyLedger();
    this.events.push({ k: 'quarter', ledger: s.lastLedger });
  }
  get upkeep(): number {
    const s = this.state;
    return s.shafts.reduce((a, e) => a + e.cars.length * (e.service ? C.UPKEEP.serviceCar : C.UPKEEP.car), 0)
      + s.units.reduce((a, u) => a + (C.DEFS[u.type].upkeep ?? 0), 0)
      + s.stairs.filter((t) => t.esc).length * C.DEFS.escalator.upkeep!;
  }
  get expectedRent(): number {
    return this.state.units.reduce((a, u) => a + ((u.type === 'office' || u.type === 'shop') && u.rented ? this.rentOf(u) : 0), 0);
  }
}
