import * as C from './config';
import type { BuildType, RoomType } from './config';
import { dayOf, isWeekend, tod } from './clock';
import { enqueue, removeFromShaft, tickShaft, waitingAt } from './elevator';
import { MISSIONS, missionFor } from './missions';
import { Routes } from './routing';
import type { Cause, GameState, Goal, Ledger, LedgerKey, Person, Shaft, SimEvent, Unit } from './types';

const emptyLedger = (): Ledger => ({ rent: 0, sales: 0, food: 0, rewards: 0, build: 0, upkeep: 0 });
const OUTSIDE = 7;

export interface Placement { ok: boolean; reason?: string; cost: number; lo: number; hi: number }

export class Sim {
  state: GameState;
  events: SimEvent[] = [];
  /** erhöht sich bei jedem Umbau, damit die Darstellung weiß, wann sie neu zeichnen muss */
  version = 0;
  private routes!: Routes;
  private people = new Map<number, Person>();
  private units = new Map<number, Unit>();
  private lastAlert = -9999;

  constructor(state?: GameState, seed = 1) {
    this.state = state ?? {
      v: 1, seed, tick: 0, cash: C.START_CASH, stars: 1, nextId: 1, nextShaft: 1,
      floors: [{ l: 6, r: 42 }], units: [], shafts: [], stairs: [], people: [],
      ledger: emptyLedger(), lastLedger: null, totals: { sold: 0, guests: 0, best: 0 },
      mission: { step: 0, key: 'office', goal: 3, base: 0, reward: 20_000 },
    };
    this.rebuild();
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
    this.routes = new Routes(this.state);
    this.version++;
  }

  unit = (id: number) => this.units.get(id);
  person = (id: number) => this.people.get(id)!;
  shaft = (id: number) => this.state.shafts.find((s) => s.id === id);
  count = (t: RoomType, rented = false) => this.state.units.filter((u) => u.type === t && (!rented || u.rented)).length;
  reachable = (f: number) => this.routes.reachable(0, f) && this.routes.reachable(f, 0);

  get population(): number {
    return this.state.units.reduce((a, u) => a + (u.rented ? C.DEFS[u.type].people ?? 0 : 0), 0);
  }
  get calmUnits(): number {
    return this.state.units.filter((u) => u.rented && u.type !== 'food' && this.unitStress(u) < C.STRESS_TENSE).length;
  }

  private book(key: LedgerKey, amount: number) {
    this.state.cash += amount;
    this.state.ledger[key] += amount;
  }

  // ───────────── Bauen

  private isFree(f: number, x: number, w: number): boolean {
    const s = this.state;
    const hit = (ox: number, ow: number) => x < ox + ow && ox < x + w;
    return !s.units.some((u) => u.f === f && hit(u.x, u.w))
      && !s.shafts.some((e) => f >= e.lo && f <= e.hi && hit(e.x, C.DEFS.elevator.w))
      && !s.stairs.some((t) => (f === t.f || f === t.f + 1) && hit(t.x, C.DEFS.stairs.w));
  }

  /** Breite, die auf Etage f neu gebaut werden müsste; null = kein Halt darunter. */
  private newTiles(f: number, x: number, w: number, belowComesToo = false): number | null {
    const fl = this.state.floors;
    if (x < 0 || x + w > C.PLOT || f < 0 || f > C.MAX_FLOOR) return null;
    const cur = fl[f];
    if (cur && x >= cur.l && x + w <= cur.r) return 0;
    const below = fl[f - 1];
    if (f === 0 || (!belowComesToo && (!below || x < below.l || x + w > below.r))) return null;
    if (!cur) return w;
    return Math.max(cur.r, x + w) - Math.min(cur.l, x) - (cur.r - cur.l);
  }

  check(type: BuildType, f: number, x: number): Placement {
    const s = this.state;
    const def = C.DEFS[type];
    const res: Placement = { ok: false, cost: def.cost, lo: f, hi: f };
    const fail = (reason: string) => ({ ...res, reason });
    if (type === 'lobby') {
      const { l, r } = s.floors[0];
      if (f !== 0) return fail('Die Lobby liegt im Erdgeschoss');
      if (x !== l - def.w && x !== r) return fail('Setze sie an den Rand der Lobby');
      if (x < 0 || x + def.w > C.PLOT) return fail('Hier endet das Grundstück');
    } else if (type === 'elevator') {
      res.lo = 0;
      const t0 = this.newTiles(0, x, def.w);
      if (t0 === null) return fail('Der Aufzug muss in der Lobby stehen');
      if (!this.isFree(0, x, def.w)) return fail('In der Lobby ist kein Platz');
      let hi = 0;
      while (hi + 1 < Math.max(2, s.floors.length) && this.canExtend(x, hi + 1)) hi++;
      res.hi = hi;
      if (hi < 1) return fail('Darüber steht etwas im Weg');
      for (let i = 1; i <= hi; i++) res.cost += (this.newTiles(i, x, def.w, i > 1) ?? 0) * C.FLOOR_TILE_COST;
    } else {
      if (type !== 'stairs' && f < 1) return fail('Die Lobby bleibt frei');
      const tiles = this.newTiles(f, x, def.w);
      if (tiles === null) return fail(f > C.MAX_FLOOR ? 'Höher geht es nicht' : 'Darunter fehlt eine Etage');
      if (!this.isFree(f, x, def.w)) return fail('Hier steht schon etwas');
      res.cost += tiles * C.FLOOR_TILE_COST;
      if (type === 'stairs') {
        res.hi = f + 1;
        const up = this.newTiles(f + 1, x, def.w, true);
        if (up === null) return fail('Höher geht es nicht');
        if (!this.isFree(f + 1, x, def.w)) return fail('Darüber steht etwas im Weg');
        res.cost += up * C.FLOOR_TILE_COST;
      }
    }
    if (res.cost > s.cash) return fail('Dafür fehlt Geld');
    return { ...res, ok: true };
  }

  /** Etagen, die es an dieser Stelle noch nicht gibt, entstehen beim Verlängern gleich mit. */
  private canExtend(x: number, f: number): boolean {
    const w = C.DEFS.elevator.w;
    return this.newTiles(f, x, w, f > 1) !== null && this.isFree(f, x, w);
  }

  private grow(f: number, x: number, w: number) {
    const cur = this.state.floors[f];
    if (cur) { cur.l = Math.min(cur.l, x); cur.r = Math.max(cur.r, x + w); } else this.state.floors[f] = { l: x, r: x + w };
  }

  build(type: BuildType, f: number, x: number): number | null {
    const s = this.state;
    const p = this.check(type, f, x);
    if (!p.ok) return null;
    const def = C.DEFS[type];
    this.book('build', -p.cost);
    const id = s.nextId++;
    for (let i = p.lo; i <= p.hi; i++) this.grow(i, x, def.w);
    if (type === 'stairs') s.stairs.push({ id, x, f });
    else if (type === 'elevator') {
      s.shafts.push({ id, no: s.nextShaft++, x, lo: 0, hi: p.hi, cars: [{ p: 0, d: 0, door: 0, r: [] }], q: {}, calls: [], wait: 0 });
    } else if (type !== 'lobby') {
      const u: Unit = {
        id, type, f, x, w: def.w, tier: C.DEFAULT_TIER, rented: type === 'food', bad: 0, fresh: false,
        coolUntil: 0, paid: 0, used: false, guests: 0, guestsYesterday: 0, seats: 0,
      };
      s.units.push(u);
      this.units.set(id, u);
      if (type === 'food' && tod(s.tick) < 1400) this.planGuests(u);
    }
    this.changed();
    return id;
  }

  extendCost(id: number, dir: 1 | -1): { ok: boolean; cost: number; reason?: string } {
    const e = this.shaft(id);
    if (!e) return { ok: false, cost: 0 };
    const f = dir > 0 ? e.hi + 1 : e.lo - 1;
    if (f > C.MAX_FLOOR || f < 0) return { ok: false, cost: 0, reason: 'Hier ist Schluss' };
    if (!this.canExtend(e.x, f)) return { ok: false, cost: 0, reason: 'Kein Platz über dem Schacht' };
    const cost = (this.newTiles(f, e.x, C.DEFS.elevator.w, true) ?? 0) * C.FLOOR_TILE_COST;
    return { ok: cost <= this.state.cash, cost, reason: cost <= this.state.cash ? undefined : 'Dafür fehlt Geld' };
  }
  extend(id: number, dir: 1 | -1): boolean {
    const r = this.extendCost(id, dir);
    const e = this.shaft(id);
    if (!r.ok || !e) return false;
    this.book('build', -r.cost);
    if (dir > 0) e.hi++; else e.lo--;
    this.grow(dir > 0 ? e.hi : e.lo, e.x, C.DEFS.elevator.w);
    this.changed();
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
    if (!u || u.type === 'food' || (u.type === 'condo' && u.rented)) return;
    u.tier = tier;
    this.version++;
  }

  demolish(id: number) {
    const s = this.state;
    const u = this.unit(id);
    if (u) {
      if (u.type === 'condo' && u.rented) this.book('sales', -this.refund(u));
      this.vacate(u);
      s.units = s.units.filter((x) => x !== u);
      this.units.delete(id);
      this.changed();
      for (const p of [...s.people]) {
        if (p.at === id) { p.at = 0; this.startTrip(p, p.unit && this.unit(p.unit) ? p.unit : 0); }
        else if (p.goal === id && p.st !== 'out') this.reroute(p, p.unit);
        p.plan = p.plan.filter((e) => e.g !== id);
      }
      return;
    }
    const e = this.shaft(id);
    if (e) {
      const riders = e.cars.flatMap((c) => c.r.map((r) => ({ r, f: Math.round(c.p) })));
      s.shafts = s.shafts.filter((x) => x !== e);
      this.changed();
      for (const { r, f } of riders) { const p = this.person(r); p.f = f; p.x = e.x + 1; }
      this.fixLegs(id);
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

  // ───────────── Mieter

  /** Rückzahlung beim Auszug: höchstens der halbe Neupreis, damit Wiederverkauf kein Gewinn ist. */
  refund = (u: Unit) => Math.min(u.paid, C.DEFS.condo.prices![u.tier] * C.REFUND);

  unitPeople = (u: Unit) => this.state.people.filter((p) => p.unit === u.id);

  liveStress(p: Person): number {
    const now = p.el + (p.st === 'wait' || p.st === 'ride' ? this.state.tick - p.t0 : 0);
    return Math.min(C.STRESS_CAP, Math.max(p.avg, now));
  }
  /** Bewertung wie im Original: Schnitt der Leute plus Preisaufschlag. */
  unitStress(u: Unit): number {
    if (u.tier === 0) return 0;
    let sum = 0;
    let n = 0;
    for (const p of this.byUnit.get(u.id) ?? []) if (p.trips) { sum += p.avg; n++; }
    return n ? Math.max(0, Math.min(C.STRESS_CAP, Math.round(sum / n + C.TIER_STRESS[u.tier]))) : 0;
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
    const ps = (this.byUnit.get(u.id) ?? []).filter((p) => p.cause && p.avg >= 40);
    if (!ps.length) return null;
    return ps.reduce((a, b) => (b.avg > a.avg ? b : a)).cause;
  }

  private addPerson(kind: Person['kind'], unit: number, seat: number): Person {
    const p: Person = {
      id: this.state.nextId++, kind, unit, seat, f: 0, x: this.outsideX(), st: 'out', at: 0, goal: 0, plan: [],
      leg: null, legX: 0, timer: 0, t0: 0, el: 0, avg: 0, trips: 0, cause: null,
    };
    this.state.people.push(p);
    this.people.set(p.id, p);
    return p;
  }
  private removePerson(p: Person) {
    if (p.leg?.k === 'elevator') { const e = this.shaft(p.leg.id); if (e) removeFromShaft(e, p.id); }
    const u = this.unit(p.at) ?? (p.goal > 0 ? this.unit(p.goal) : undefined);
    if (u?.type === 'food') u.seats = Math.max(0, u.seats - 1);
    this.state.people = this.state.people.filter((q) => q !== p);
    this.people.delete(p.id);
  }
  private outsideX() {
    const { l, r } = this.state.floors[0];
    return this.rnd() < 0.5 ? l - OUTSIDE : r + OUTSIDE;
  }

  private moveIn(u: Unit) {
    const s = this.state;
    const def = C.DEFS[u.type];
    u.rented = true;
    this.events.push({ k: 'movein' });
    u.bad = 0;
    u.fresh = false;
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
    this.version++;
  }
  private vacate(u: Unit) {
    for (const p of this.unitPeople(u)) this.removePerson(p);
    u.rented = false;
    this.version++;
  }

  private planDay(p: Person) {
    const s = this.state;
    const t = (a: number, b: number) => s.tick + a + Math.floor(this.rnd() * (b - a));
    const we = isWeekend(s.tick);
    if (p.kind === 'worker') {
      if (we) { p.plan = p.at ? [{ t: t(0, 60), g: 0 }] : []; return; }
      const come = t(20, 180) + Math.floor(this.rnd() * 160);
      const lunch = t(430, 950);
      p.plan = [{ t: come, g: p.unit }, { t: lunch, g: -1 }, { t: t(1600, 1920), g: 0 }];
    } else if (p.kind === 'resident') {
      p.plan = [];
      if (we) {
        if (this.rnd() < 0.7) p.plan.push({ t: t(300, 1300), g: -1 });
        if (this.rnd() < 0.4) p.plan.push({ t: t(1500, 1700), g: 0 }, { t: t(1950, 2250), g: p.unit });
      } else if (p.seat < 2) {
        p.plan.push({ t: t(10, 280), g: 0 }, { t: t(1580, 2050), g: p.unit });
      } else {
        if (this.rnd() < 0.5) p.plan.push({ t: t(500, 1100), g: -1 });
      }
      if (p.at !== p.unit) p.plan.unshift({ t: s.tick, g: p.unit });
    }
  }
  private planGuests(u: Unit) {
    const s = this.state;
    if (!this.reachable(u.f)) return;
    const n = Math.floor((isWeekend(s.tick) ? 14 : 6) + this.rnd() * 6);
    const from = Math.max(200, tod(s.tick) + 20);
    for (let i = 0; i < n; i++) {
      const p = this.addPerson('guest', 0, i);
      p.plan = [{ t: s.tick - tod(s.tick) + from + Math.floor(this.rnd() * (2000 - from)), g: u.id }];
    }
  }

  // ───────────── Wege

  private pickFood(p: Person): Unit | null {
    let best: Unit | null = null;
    let cost = Infinity;
    for (const u of this.state.units) {
      if (u.type !== 'food' || u.seats >= C.FOOD_SEATS || !this.routes.reachable(p.f, u.f)) continue;
      const c = Math.abs(u.f - p.f) * 20 + Math.abs(u.x - p.x) + u.seats * 3;
      if (c < cost) { cost = c; best = u; }
    }
    return best;
  }

  private startTrip(p: Person, g: Goal) {
    if (g === -1) {
      const back = p.unit;
      const u = this.pickFood(p);
      p.plan.unshift({ t: this.state.tick + 260 + Math.floor(this.rnd() * 60), g: back });
      if (u) { u.seats++; g = u.id; } else g = 0;
    } else if (g > 0) {
      const u = this.unit(g);
      if (!u) { if (p.kind === 'guest') this.removePerson(p); return; }
      if (u.type === 'food') {
        if (u.seats >= C.FOOD_SEATS || !this.routes.reachable(p.f, u.f)) { if (p.kind === 'guest') this.removePerson(p); return; }
        u.seats++;
      }
    }
    if ((g === 0 && p.st === 'out') || (g > 0 && p.at === g)) return;
    const from = this.unit(p.at);
    if (from?.type === 'food' && p.st === 'in') from.seats = Math.max(0, from.seats - 1);
    p.at = 0;
    p.goal = g;
    p.el = 0;
    if (p.st === 'out') p.x = this.outsideX();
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
    const tf = goal ? goal.f : 0;
    p.st = 'walk';
    if (p.f === tf) {
      p.leg = { k: 'final' };
      const { l, r } = s.floors[0];
      p.legX = goal ? goal.x + 1 + ((p.seat * 2.3 + (p.kind === 'worker' ? 0.6 : 1.2)) % (goal.w - 2)) : p.x < (l + r) / 2 ? l - OUTSIDE : r + OUTSIDE;
      return;
    }
    const hop = this.routes.next(p.f, tf);
    if (!hop) { this.noRoute(p); return; }
    if (hop.k === 'stairs') {
      const base = Math.min(p.f, hop.to);
      const st = s.stairs.filter((t) => t.f === base).reduce((a, b) => (Math.abs(b.x - p.x) < Math.abs(a.x - p.x) ? b : a));
      p.leg = { k: 'stairs', id: st.id, to: hop.to };
      p.legX = hop.to > p.f ? st.x + 0.5 : st.x + 3;
    } else {
      let best: Shaft | null = null;
      let cost = Infinity;
      for (const e of s.shafts) {
        if (p.f < e.lo || p.f > e.hi || hop.to < e.lo || hop.to > e.hi) continue;
        const c = (waitingAt(e, p.f).length * 12 + e.wait * 0.5) / e.cars.length + Math.abs(e.x - p.x) * 1.5;
        if (c < cost) { cost = c; best = e; }
      }
      p.leg = { k: 'elevator', id: best!.id, to: hop.to };
      const taken = (x: number) => s.shafts.some((e) => e !== best && p.f >= e.lo && p.f <= e.hi && x > e.x - 1 && x < e.x + C.DEFS.elevator.w);
      let side = p.x < best!.x ? -1 : 1;
      // Nicht im Nachbarschacht anstehen, wenn die andere Seite frei ist
      if (taken(side < 0 ? best!.x - 0.6 : best!.x + 3.1) && !taken(side < 0 ? best!.x + 3.1 : best!.x - 0.6)) side = -side;
      const n = waitingAt(best!, p.f).length % 12;
      p.legX = side < 0 ? best!.x - 0.6 - n * 0.5 : best!.x + 3.1 + n * 0.5;
      const fl = s.floors[p.f];
      p.legX = Math.max(fl.l, Math.min(fl.r - 0.6, p.legX));
    }
  }
  private noRoute(p: Person) {
    this.sample(p, C.STRESS_CAP, { kind: 'noroute' });
    if (p.kind === 'guest' || p.goal === 0 || p.f === 0) {
      // Findet niemand einen Weg, verlässt die Person den Turm über den Notausgang.
      if (p.goal > 0 && this.unit(p.goal)?.type === 'food') this.unit(p.goal)!.seats--;
      p.goal = 0;
      this.leaveTower(p);
    } else {
      p.goal = 0;
      this.leaveTower(p);
    }
  }
  private leaveTower(p: Person) {
    if (p.kind === 'guest') { this.removePerson(p); return; }
    p.st = 'out'; p.at = 0; p.f = 0; p.leg = null; p.el = 0; p.x = this.outsideX();
  }

  private sample(p: Person, v: number, cause: Cause | null) {
    v = Math.min(C.STRESS_CAP, v);
    p.avg = p.trips ? p.avg * 0.7 + v * 0.3 : v;
    p.trips++;
    if (cause && v >= 40) p.cause = cause;
    const u = this.unit(p.unit);
    if (u) u.fresh = true;
  }

  private finish(p: Person) {
    if (p.el > 0) this.sample(p, p.el, p.cause);
    p.el = 0;
    p.leg = null;
    const u = p.goal > 0 ? this.unit(p.goal) : undefined;
    if (!u) { this.leaveTower(p); return; }
    p.st = 'in';
    p.at = u.id;
    if (u.type === 'food') {
      u.guests++;
      this.state.totals.guests++;
      if (p.kind === 'guest') p.plan.push({ t: this.state.tick + 110 + Math.floor(this.rnd() * 60), g: 0 });
    }
  }

  private tickPerson(p: Person) {
    const s = this.state;
    switch (p.st) {
      case 'in':
      case 'out':
        if (p.plan.length && s.tick >= p.plan[0].t) this.startTrip(p, p.plan.shift()!.g);
        else if (p.kind === 'guest' && p.st === 'out' && !p.plan.length) this.removePerson(p);
        return;
      case 'walk': {
        const d = p.legX - p.x;
        if (Math.abs(d) > C.WALK_SPEED) { p.x += Math.sign(d) * C.WALK_SPEED; return; }
        p.x = p.legX;
        if (!p.leg || p.leg.k === 'final') this.finish(p);
        else if (p.leg.k === 'stairs') { p.st = 'stairs'; p.timer = C.STAIR_TICKS; }
        else { p.st = 'wait'; p.t0 = s.tick; enqueue(this.shaft(p.leg.id)!, p); }
        return;
      }
      case 'stairs':
        if (--p.timer > 0) return;
        if (p.leg?.k === 'stairs') {
          p.x = p.leg.to > p.f ? p.legX + 2.5 : p.legX - 2.5;
          p.f = p.leg.to;
          p.el += C.STAIR_STRESS;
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
      },
      arrived: (p: Person, e: Shaft, f: number) => {
        const t = s.tick - p.t0;
        p.el += t;
        if (t >= 40) p.cause = { kind: 'elevator', shaft: e.id };
        p.f = f;
        p.x = e.x + 1.2;
        this.nextLeg(p);
      },
      returnHome: now < 350,
    };
    for (const e of s.shafts) {
      tickShaft(e, hooks);
      if (!e.calls.length) e.wait *= 0.998;
    }
    if (s.tick % 30 === 0 && now < 1700) this.tryMoveIns();
    if (s.tick % 100 === 0) this.watchQueues();
    if (s.tick % 10 === 0) this.checkGoals();
  }

  /** Stress im ganzen Turm, im Schnitt über alle Mieter. */
  get avgStress(): number {
    const v = this.state.units.filter((u) => u.rented && u.type !== 'food').map((u) => this.unitStress(u));
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
  }
  /** Der Ruf des Turms (0 bis 1): Gestresste Mieter schrecken neue ab. */
  get reputation(): number {
    return Math.max(0.03, Math.min(1, (C.STRESS_LEAVE - this.avgStress) / (C.STRESS_LEAVE - C.STRESS_TENSE)));
  }

  private tryMoveIns() {
    const rep = this.reputation;
    for (const u of this.state.units) {
      if (u.rented || this.state.tick < u.coolUntil || !this.reachable(u.f)) continue;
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
    for (const e of s.shafts) for (const q of Object.values(e.q)) {
      const p = q.length ? this.person(q[0]) : null;
      if (p && s.tick - p.t0 > 180) {
        this.lastAlert = s.tick;
        this.events.push({ k: 'alert', tone: 'bad', f: p.f, x: e.x, shaft: e.id, text: `${p.f ? `Etage ${p.f}` : 'Lobby'}: lange Wartezeit an Aufzug ${e.no}` });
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
    if (s.stars === 1 && this.population >= C.STAR2_POPULATION) {
      s.stars = 2;
      this.events.push({ k: 'star', stars: 2 });
    }
  }

  private newDay() {
    const s = this.state;
    const leaving: Unit[] = [];
    for (const u of s.units) {
      if (u.type === 'food') {
        const pay = Math.min(C.FOOD_MAX, C.FOOD_BASE + u.guests * C.FOOD_PER_GUEST);
        this.book('food', pay);
        this.events.push({ k: 'money', amount: pay, f: u.f, x: u.x + u.w / 2 });
        u.guestsYesterday = u.guests;
        u.guests = 0;
        continue;
      }
      if (!u.rented || !u.fresh) continue;
      u.fresh = false;
      if (this.unitStress(u) < C.STRESS_LEAVE) { u.bad = 0; continue; }
      u.bad++;
      const name = `${C.DEFS[u.type].name} auf Etage ${u.f}`;
      if (u.bad >= C.BAD_DAYS_TO_LEAVE) leaving.push(u);
      else this.events.push({ k: 'alert', tone: 'bad', f: u.f, x: u.x, unit: u.id, text: `${name}: Mieter droht auszuziehen` });
    }
    const limit = Math.max(1, Math.round(s.units.filter((u) => u.rented && u.type !== 'food').length * C.MAX_LEAVE_SHARE));
    leaving.sort((a, b) => this.unitStress(b) - this.unitStress(a));
    for (const u of leaving.slice(0, limit)) {
      if (u.type === 'condo') this.book('sales', -this.refund(u));
      this.vacate(u);
      u.coolUntil = s.tick + 500;
      this.events.push({ k: 'alert', tone: 'bad', f: u.f, x: u.x, unit: u.id, text: `${C.DEFS[u.type].name} auf Etage ${u.f}: Mieter ausgezogen` });
    }
    if ((dayOf(s.tick) - 1) % C.DAYS_PER_QUARTER === 0) this.newQuarter();
    for (const p of s.people) if (p.kind !== 'guest') this.planDay(p);
    for (const u of s.units) if (u.type === 'food') this.planGuests(u);
  }

  private newQuarter() {
    const s = this.state;
    for (const u of s.units) if (u.type === 'office' && u.rented) {
      const rent = C.DEFS.office.prices![u.tier];
      this.book('rent', rent);
      this.events.push({ k: 'money', amount: rent, f: u.f, x: u.x + u.w / 2 });
    }
    this.book('upkeep', -this.upkeep);
    s.lastLedger = s.ledger;
    s.ledger = emptyLedger();
    this.events.push({ k: 'quarter', ledger: s.lastLedger });
  }
  get upkeep(): number {
    return this.state.shafts.reduce((a, e) => a + e.cars.length * C.UPKEEP.car, 0);
  }
  get expectedRent(): number {
    return this.state.units.reduce((a, u) => a + (u.type === 'office' && u.rented ? C.DEFS.office.prices![u.tier] : 0), 0);
  }
}
