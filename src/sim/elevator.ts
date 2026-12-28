import { CAR_CAPACITY, CAR_SPEED, DOOR_TICKS, EXPRESS_CAPACITY, EXPRESS_SPEED, FAST_CAR } from './config';
import type { Call, Car, Person, Shaft } from './types';

export interface ElevatorHooks {
  person(id: number): Person;
  boarded(p: Person, s: Shaft): void;
  arrived(p: Person, s: Shaft, floor: number): void;
  /** schnellere Motoren ab 3 Sternen */
  fast: boolean;
  /** Etage, auf der eine leere Kabine warten soll; null = bleibt, wo sie ist */
  park(s: Shaft, car: number): number | null;
}

export const capacityOf = (s: Shaft) => (s.express ? EXPRESS_CAPACITY : CAR_CAPACITY);
const speedOf = (s: Shaft, h: ElevatorHooks) => (s.express ? EXPRESS_SPEED : h.fast ? FAST_CAR : CAR_SPEED);

const EPS = 1e-6;
const key = (f: number, d: number) => `${f}:${d}`;
const destOf = (p: Person) => (p.leg && p.leg.k === 'elevator' ? p.leg.to : p.f);

export function enqueue(s: Shaft, p: Person) {
  const d = destOf(p) > p.f ? 1 : -1;
  (s.q[key(p.f, d)] ??= []).push(p.id);
}

export function removeFromShaft(s: Shaft, id: number) {
  for (const k of Object.keys(s.q)) s.q[k] = s.q[k].filter((i) => i !== id);
  for (const c of s.cars) c.r = c.r.filter((i) => i !== id);
}

export const waitingAt = (s: Shaft, f: number) => [...(s.q[key(f, 1)] ?? []), ...(s.q[key(f, -1)] ?? [])];

export function tickShaft(s: Shaft, h: ElevatorHooks) {
  // Rufe aus den Warteschlangen ableiten
  s.calls = s.calls.filter((c) => (s.q[key(c.f, c.d)]?.length ?? 0) > 0);
  for (const k of Object.keys(s.q)) {
    if (!s.q[k].length) { delete s.q[k]; continue; }
    const [f, d] = k.split(':').map(Number);
    if (!s.calls.some((c) => c.f === f && c.d === d)) s.calls.push({ f, d: d as 1 | -1, car: -1 });
  }
  for (const c of s.calls) {
    const car = s.cars[c.car];
    if (!car || car.r.length >= capacityOf(s)) c.car = bestCar(s, c, h);
  }
  s.cars.forEach((car, i) => tickCar(s, car, i, h));
}

function stopsOf(s: Shaft, i: number, h: ElevatorHooks): number[] {
  const set = new Set(s.cars[i].r.map((id) => destOf(h.person(id))));
  for (const c of s.calls) if (c.car === i) set.add(c.f);
  return [...set];
}

function bestCar(s: Shaft, call: Call, h: ElevatorHooks): number {
  let best = 0;
  let bestCost = Infinity;
  s.cars.forEach((car, i) => {
    const stops = stopsOf(s, i, h);
    let dist = Math.abs(call.f - car.p);
    if (car.d !== 0 && stops.length && !((call.f - car.p) * car.d >= 0 && call.d === car.d)) {
      const far = car.d > 0 ? Math.max(car.p, ...stops) : Math.min(car.p, ...stops);
      dist = Math.abs(far - car.p) + Math.abs(far - call.f);
    }
    const cost = dist / speedOf(s, h) + stops.length * DOOR_TICKS + (car.r.length >= capacityOf(s) ? 80 : 0);
    if (cost < bestCost) { bestCost = cost; best = i; }
  });
  return best;
}

function tickCar(s: Shaft, car: Car, i: number, h: ElevatorHooks) {
  if (car.door > 0) {
    car.door--;
    if (car.door > 3 && car.d !== 0) board(s, car, Math.round(car.p), car.d, h);
    return;
  }
  let target = pickTarget(s, car, i, h);
  if (target === null) {
    car.d = 0;
    target = h.park(s, i);
    if (target === null || Math.abs(target - car.p) < EPS) return;
  }
  const delta = target - car.p;
  if (Math.abs(delta) <= speedOf(s, h)) {
    car.p = target;
    arrive(s, car, target, h);
  } else {
    car.p += Math.sign(delta) * speedOf(s, h);
  }
}

/** Sammelsteuerung: erst alles in Fahrtrichtung, dann umkehren. */
function pickTarget(s: Shaft, car: Car, i: number, h: ElevatorHooks): number | null {
  const dests = car.r.map((id) => destOf(h.person(id)));
  const calls = car.r.length >= capacityOf(s) ? [] : s.calls.filter((c) => c.car === i);
  if (!dests.length && !calls.length) return null;
  let dir = car.d;
  if (dir === 0) {
    const all = [...dests, ...calls.map((c) => c.f)];
    const near = all.reduce((a, b) => (Math.abs(b - car.p) < Math.abs(a - car.p) ? b : a));
    dir = near >= car.p ? 1 : -1;
  }
  for (const d of [dir, -dir] as (1 | -1)[]) {
    const ahead = (f: number) => (f - car.p) * d >= -EPS;
    const same = [...dests.filter(ahead), ...calls.filter((c) => c.d === d && ahead(c.f)).map((c) => c.f)];
    if (same.length) { car.d = d; return d > 0 ? Math.min(...same) : Math.max(...same); }
    const opp = calls.filter((c) => c.d !== d && ahead(c.f)).map((c) => c.f);
    if (opp.length) { car.d = d; return d > 0 ? Math.max(...opp) : Math.min(...opp); }
  }
  return null;
}

function board(s: Shaft, car: Car, f: number, d: number, h: ElevatorHooks): number {
  const q = s.q[key(f, d)];
  let n = 0;
  while (q?.length && car.r.length < capacityOf(s)) {
    const p = h.person(q.shift()!);
    car.r.push(p.id);
    h.boarded(p, s);
    n++;
  }
  return n;
}

function arrive(s: Shaft, car: Car, f: number, h: ElevatorHooks) {
  const leaving = car.r.filter((id) => destOf(h.person(id)) === f);
  car.r = car.r.filter((id) => !leaving.includes(id));
  if (!car.r.length) {
    const has = (d: number) => (s.q[key(f, d)]?.length ?? 0) > 0;
    if (!has(car.d)) {
      if (has(-car.d)) car.d = -car.d as Car['d'];
      else if (car.d === 0) car.d = has(1) ? 1 : has(-1) ? -1 : 0;
    }
  }
  const n = car.d !== 0 ? board(s, car, f, car.d, h) : 0;
  if (leaving.length || n) car.door = DOOR_TICKS;
  for (const id of leaving) h.arrived(h.person(id), s, f);
}
