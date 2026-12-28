import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, Sprite, Text, Texture, TilingSprite } from 'pixi.js';
import { hourOf } from '../sim/clock';
import { isWeekend } from '../sim/clock';
import { DEFS, ESC_TICKS, STAIR_TICKS, STRESS_HIGH, STRESS_TENSE, type BuildType } from '../sim/config';
import { capacityOf } from '../sim/elevator';
import { heightOf, isLiftType, type Placement, type Sim } from '../sim/sim';
import type { Person, Unit } from '../sim/types';
import { createArt, FLOOR, SKY_H, SLAB, TILE, type Art } from './art';

/** Breite des Streifens mit den Etagennummern */
const RULER_W = 30;

export interface Ghost { type: BuildType; f: number; x: number; check: Placement }
export type Pick = { k: 'unit' | 'shaft' | 'stairs'; id: number } | null;

const WORLD_L = -140;
const floorY = (f: number) => -(f + 1) * FLOOR + SLAB;
const lerpColor = (a: number, b: number, t: number) => {
  const c = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t) << s;
  return c(16) | c(8) | c(0);
};

/** Zeichnet den Turm. Liest den Spielzustand, verändert ihn aber nie. */
export class View {
  app = new Application();
  art!: Art;
  cam = { x: 192, y: -90, z: 1.6 };
  /** Höhe der Menüs oben und unten, damit die Mitte wirklich sichtbar ist */
  insets = { top: 150, bottom: 120 };
  selected: Pick = null;
  ghost: Ghost | null = null;
  /** Stress-Ansicht */
  heat = false;
  /** Grenzen des Bauplatzes einblenden */
  showPlot = true;

  private world = new Container();
  private skies: Record<'dawn' | 'day' | 'dusk' | 'night', TilingSprite> = {} as never;
  private stars!: TilingSprite;
  private moon!: Sprite;
  private clouds: Sprite[] = [];
  private back!: Sprite[];
  private front!: Sprite[];
  private lights!: Sprite[];
  private earth!: TilingSprite;
  private static = new Container();
  private rooms = new Map<number, { s: Sprite; lit: number }>();
  private cars = new Container();
  private halos = new Container();
  private folk = new Container();
  private marks = new Container();
  private heatFill = new Container();
  private heatSigns = new Container();
  private danger = new Container();
  private sparks = new Graphics();
  private plotFill = new Graphics();
  private plotEdge = new Graphics();
  private plotKey = '';
  private fences: Sprite[] = [];
  private ruler = new Container();
  private rulerBack = new Graphics();
  private numbers = new Map<number, Text>();
  private overlay = new Graphics();
  private ghostBox = new Container();
  private pops: { t: Text; life: number }[] = [];
  private popLayer = new Container();
  private seenVersion = -1;
  private smooth = new Map<string, number>();
  private frame = 0;
  private flight: { x: number; y: number; z: number } | null = null;

  constructor(private sim: Sim) {}

  async init(host: HTMLElement) {
    await this.app.init({
      resizeTo: host, background: 0x0c0b2b, antialias: false, autoDensity: true, preference: 'webgl',
      resolution: Math.min(window.devicePixelRatio || 1, 2), powerPreference: 'low-power',
    });
    host.appendChild(this.app.canvas);
    const a = (this.art = createArt());
    const stage = this.app.stage;
    for (const k of ['day', 'dawn', 'dusk', 'night'] as const) {
      this.skies[k] = new TilingSprite({ texture: a.sky[k], width: 10, height: 10 });
      stage.addChild(this.skies[k]);
    }
    this.stars = new TilingSprite({ texture: a.stars, width: 10, height: 10, tileScale: { x: 2, y: 2 } });
    this.moon = new Sprite(a.moon);
    this.moon.anchor.set(0.5);
    this.moon.scale.set(2);
    stage.addChild(this.stars, this.moon);
    for (let i = 0; i < 4; i++) {
      const c = new Sprite(a.cloud);
      c.scale.set(2 + (i % 2));
      this.clouds.push(c);
      stage.addChild(c);
    }
    stage.addChild(this.world);
    const row = (t: Texture) => [0, 1, 2].map((i) => {
      const s = new Sprite(t);
      s.position.set(WORLD_L - 800 + i * 640, -120);
      this.world.addChild(s);
      return s;
    });
    this.back = row(a.skylineBack);
    this.front = row(a.skylineFront);
    this.lights = row(a.skylineLights);
    this.earth = new TilingSprite({ texture: a.ground, width: 2400, height: 96 });
    this.earth.position.set(WORLD_L - 800, 0);
    const deep = new Sprite(a.pixel);
    deep.tint = 0x2a2140;
    deep.position.set(WORLD_L - 800, 95);
    deep.scale.set(2400, 900);
    this.world.addChild(deep, this.earth);
    this.halos.blendMode = 'add';
    this.world.addChild(this.plotFill, this.static, this.halos, this.cars, this.folk, this.marks, this.danger, this.heatFill, this.heatSigns, this.plotEdge, this.overlay, this.ghostBox, this.popLayer);
    this.ruler.addChild(this.rulerBack);
    stage.addChild(this.sparks, this.ruler);
    this.app.ticker.add((t) => this.update(t.deltaMS));
  }

  setSim(sim: Sim) {
    this.sim = sim;
    this.seenVersion = -1;
    this.smooth.clear();
    this.selected = null;
  }

  // ───────────── Kamera

  private get size() { return { w: this.app.screen.width, h: this.app.screen.height }; }
  /** Die Mitte hängt nicht von offenen Menüs ab, damit der Turm beim Schließen stehen bleibt. */
  private centerY() { return (110 + this.size.h - 100) / 2; }
  toWorld(sx: number, sy: number) {
    return { x: (sx - this.size.w / 2) / this.cam.z + this.cam.x, y: (sy - this.centerY()) / this.cam.z + this.cam.y };
  }
  toScreen(x: number, y: number) {
    return { x: (x - this.cam.x) * this.cam.z + this.size.w / 2, y: (y - this.cam.y) * this.cam.z + this.centerY() };
  }
  pan(dx: number, dy: number) {
    this.flight = null;
    const { x, y } = this.cam;
    this.cam.x -= dx / this.cam.z;
    this.cam.y -= dy / this.cam.z;
    this.clampFrom(x, y);
  }
  zoomAt(sx: number, sy: number, factor: number) {
    this.flight = null;
    const a = this.toWorld(sx, sy);
    const { x, y } = this.cam;
    this.cam.z = Math.max(0.4, Math.min(4, this.cam.z * factor));
    const b = this.toWorld(sx, sy);
    this.cam.x += a.x - b.x;
    this.cam.y += a.y - b.y;
    this.clampFrom(x, y);
  }
  private bounds(z = this.cam.z) {
    const { l, r } = this.sim.plot;
    // Unten bleibt nur ein schmaler Streifen Erde sichtbar, oben etwas Platz zum Weiterbauen.
    const low = this.sim.depth * FLOOR + 26 - (this.size.h - this.insets.bottom - this.centerY()) / z;
    const half = (this.centerY() - 110) / z;
    const top = -(Math.min(this.sim.maxFloor + 3, this.sim.state.floors.length + 4)) * FLOOR + half * 0.6;
    return { x0: l * TILE - 40, x1: r * TILE + 40, y0: Math.min(top, low), y1: low };
  }
  /** Begrenzt nur die Bewegung selbst. Steht die Ansicht schon außerhalb, wird sie nie zurückgezogen. */
  private clampFrom(ox: number, oy: number) {
    const b = this.bounds();
    this.cam.x = Math.max(Math.min(b.x0, ox), Math.min(Math.max(b.x1, ox), this.cam.x));
    this.cam.y = Math.max(Math.min(b.y0, oy), Math.min(Math.max(b.y1, oy), this.cam.y));
  }
  /** Startansicht: Lobby unten im Bild */
  home() {
    this.flight = null;
    this.insets.bottom = 100;
    this.cam = { x: 192, y: this.bounds(1.6).y1 + this.sim.depth * -FLOOR, z: 1.6 };
  }
  /** Hält eine laufende Fahrt an, z. B. weil das Menü geschlossen wird. */
  halt() { this.flight = null; }
  /** Bewegt die Ansicht nur, wenn die Stelle verdeckt oder außerhalb ist. */
  reveal(f: number, x: number) {
    const p = this.toScreen(x * TILE, -(f + 0.5) * FLOOR);
    const m = FLOOR * this.cam.z;
    if (p.x > 30 && p.x < this.size.w - 30 && p.y > 110 + m && p.y < this.size.h - this.insets.bottom - m) return;
    this.flyTo(f, x, this.cam.z);
  }
  /** Fährt sanft zu einer Stelle im Turm. */
  flyTo(f: number, x: number, z = Math.max(2, this.cam.z)) {
    // Ziel ist die Mitte des freien Bereichs über dem Menü.
    const free = (110 + this.size.h - this.insets.bottom) / 2;
    const b = this.bounds(z);
    const y = -(f + 0.5) * FLOOR + (this.centerY() - free) / z;
    this.flight = { x: x * TILE, y: Math.max(b.y0, Math.min(b.y1, y)), z };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { Object.assign(this.cam, this.flight); this.flight = null; }
  }

  pick(sx: number, sy: number): Pick {
    const p = this.toWorld(sx, sy);
    const f = Math.floor(-p.y / FLOOR);
    const x = p.x / TILE;
    const s = this.sim.state;
    const e = s.shafts.find((e) => f >= e.lo && f <= e.hi && x >= e.x - 0.4 && x < e.x + 3.4);
    if (e) return { k: 'shaft', id: e.id };
    const u = s.units.find((u) => f >= u.f && f < u.f + heightOf(u.type) && x >= u.x && x < u.x + u.w);
    if (u) return { k: 'unit', id: u.id };
    const t = s.stairs.find((t) => (f === t.f || f === t.f + 1) && x >= t.x && x < t.x + 4);
    return t ? { k: 'stairs', id: t.id } : null;
  }
  tileAt(sx: number, sy: number) {
    const p = this.toWorld(sx, sy);
    return { f: Math.floor(-p.y / FLOOR), x: p.x / TILE };
  }
  ghostRect() {
    const g = this.ghost;
    if (!g) return null;
    const hi = Math.max(g.check.hi, g.check.lo);
    const a = this.toScreen(g.x * TILE, -(hi + 1) * FLOOR);
    const b = this.toScreen((g.x + DEFS[g.type].w) * TILE, -g.check.lo * FLOOR);
    return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
  }

  pop(amount: number, f: number, x: number) {
    if (this.pops.length > 24) return;
    const t = new Text({
      text: `${amount < 0 ? '−' : '+'}${Math.abs(Math.round(amount / 1000))}k`,
      style: { fontFamily: 'Silkscreen, monospace', fontSize: 16, fill: amount < 0 ? 0xff8a90 : 0x9dffc0, stroke: { color: 0x0c0b2b, width: 4 } },
    });
    t.anchor.set(0.5);
    t.scale.set(0.6);
    t.position.set(x * TILE, floorY(f) + 6);
    this.popLayer.addChild(t);
    this.pops.push({ t, life: 0 });
  }

  /** Wie dunkel es ist (0 bis 1). */
  get night() { const h = hourOf(this.sim.state.tick); return h < 12 ? Math.max(0, Math.min(1, 1 - (h - 4.5) / 2)) : Math.max(0, Math.min(1, (h - 19.5) / 2.5)); }
  /** Was gerade zu sehen ist: Anteil Leute für das Stimmengewirr und ob eine Kabine öffnet. */
  private doors = new Set<string>();
  listen() {
    const a = this.toWorld(0, 0);
    const b = this.toWorld(this.size.w, this.size.h);
    const near = Math.max(0, Math.min(1, (this.cam.z - 0.8) / 1.4));
    let n = 0;
    for (const p of this.sim.state.people) if (p.st !== 'out' && p.x * TILE > a.x && p.x * TILE < b.x && -p.f * FLOOR > a.y && -p.f * FLOOR < b.y + FLOOR) n++;
    let ding = false;
    const open = new Set<string>();
    for (const e of this.sim.state.shafts) e.cars.forEach((c, i) => {
      if (c.door <= 0) return;
      const k = `${e.id}:${i}:${Math.round(c.p)}`;
      open.add(k);
      const y = -c.p * FLOOR;
      if (!this.doors.has(k) && near > 0.3 && e.x * TILE > a.x && e.x * TILE < b.x && y > a.y && y < b.y) ding = true;
    });
    this.doors = open;
    return { busy: Math.min(1, n / 60) * near, ding };
  }

  // ───────────── Zeichnen

  private rebuildStatic() {
    const { floors, under, units, shafts, stairs } = this.sim.state;
    const a = this.art;
    this.static.removeChildren().forEach((c) => c.destroy());
    this.rooms.clear();
    const add = (t: Texture, x: number, y: number) => {
      const s = new Sprite(t);
      s.position.set(x, y);
      this.static.addChild(s);
      return s;
    };
    // Zaunpfosten zeigen, wo der Bauplatz endet
    const { l, r } = this.sim.plot;
    for (const x of [l * TILE - 48, l * TILE - 84, l * TILE - 130, r * TILE + 26, r * TILE + 62, r * TILE + 116]) add(a.tree, x, -23);
    this.fences = [add(a.fence, l * TILE - 7, -19), add(a.fence, r * TILE, -19)];
    const taken = (f: number, x: number) => units.some((u) => f >= u.f && f < u.f + heightOf(u.type) && x >= u.x && x < u.x + u.w);
    under.forEach((fl, i) => {
      const f = -1 - i;
      for (let x = fl.l; x < fl.r; x++) if (!taken(f, x)) add(a.empty, x * TILE, floorY(f));
      for (const [x, w] of [[fl.l * TILE - 2, 2], [fl.r * TILE, 2]]) { const wall = add(a.pixel, x, floorY(f) - SLAB); wall.scale.set(w, FLOOR); wall.tint = 0x1b1a3a; }
      const base = add(a.pixel, fl.l * TILE - 2, floorY(f) + FLOOR - SLAB);
      base.scale.set((fl.r - fl.l) * TILE + 4, SLAB);
      base.tint = 0x1b1a3a;
    });
    floors.forEach((fl, f) => {
      const slab = add(a.pixel, fl.l * TILE - 1, floorY(f) - SLAB);
      slab.scale.set((fl.r - fl.l) * TILE + 2, SLAB);
      slab.tint = 0x1b1a3a;
      if (f === 0) for (let x = fl.l, i = 0; x < fl.r; x += 4, i++) add(a.lobby[(i * 2 + 1) % 3], x * TILE, floorY(0));
      else for (let x = fl.l; x < fl.r; x++) if (!taken(f, x)) add(a.empty, x * TILE, floorY(f));
      const up = floors[f + 1];
      for (let x = fl.l; x < fl.r; x++) if (!up || x < up.l || x >= up.r) add(a.roof, x * TILE, floorY(f) - SLAB - 1);
    });
    for (const u of units) {
      this.rooms.set(u.id, { s: add(this.roomArt(u), u.x * TILE, floorY(u.f + heightOf(u.type) - 1)), lit: 1 });
    }
    for (const t of stairs) add(t.esc ? a.escalator : a.stairs, t.x * TILE, floorY(t.f + 1));
    for (const e of shafts) for (let f = e.lo; f <= e.hi; f++) add(e.express ? a.expressShaft : e.service ? a.serviceShaft : a.shaft, e.x * TILE, floorY(f) - SLAB);
  }

  private roomArt(u: Unit): Texture {
    const a = this.art;
    if (u.type === 'hotel') return u.dirty ? a.hotelDirty : a.hotel[u.id % 3];
    if (!u.rented) return u.type === 'office' ? a.vacantOffice : a.vacantCondo;
    // Alle paar Minuten steht ein Zug am Bahnsteig.
    if (u.type === 'metro') return a.metro[this.sim.state.tick % 260 < 70 ? 1 : 0];
    if (u.type === 'cinema') return a.cinema[(u.id + Math.floor(this.sim.state.tick / 45)) % 3];
    const set = a[u.type];
    return set[u.id % set.length];
  }

  private pool(c: Container, i: number): Sprite {
    let s = c.children[i] as Sprite | undefined;
    if (!s) { s = new Sprite(); c.addChild(s); }
    s.visible = true;
    return s;
  }
  private hideRest(c: Container, from: number) {
    for (let i = from; i < c.children.length; i++) c.children[i].visible = false;
  }

  private update(ms: number) {
    this.frame++;
    const st = this.sim.state;
    if (this.seenVersion !== this.sim.version) { this.seenVersion = this.sim.version; this.rebuildStatic(); }
    const { w, h } = this.size;
    if (this.flight) {
      const k = 1 - Math.pow(0.002, ms / 1000);
      const f = this.flight;
      this.cam.x += (f.x - this.cam.x) * k;
      this.cam.y += (f.y - this.cam.y) * k;
      this.cam.z += (f.z - this.cam.z) * k;
      if (Math.abs(f.x - this.cam.x) + Math.abs(f.y - this.cam.y) < 0.5 && Math.abs(f.z - this.cam.z) < 0.01) this.flight = null;
    }
    const z = this.cam.z;
    this.world.scale.set(z);
    this.world.position.set(Math.round(w / 2 - this.cam.x * z), Math.round(this.centerY() - this.cam.y * z));

    // Himmel
    const hour = hourOf(st.tick);
    const ramp = (a: number, b: number) => Math.max(0, Math.min(1, (hour - a) / (b - a)));
    const night = hour < 12 ? 1 - ramp(4.5, 6.5) : ramp(19.5, 22);
    const dusk = hour < 12 ? 0 : ramp(16.5, 18.5);
    const dawn = hour < 12 ? 1 - ramp(7, 9.5) : 0;
    this.skies.dawn.alpha = dawn;
    this.skies.dusk.alpha = dusk;
    this.skies.night.alpha = night;
    for (const s of Object.values(this.skies)) { s.width = w; s.height = h; s.tileScale.set(h / SKY_H); }
    this.stars.width = w;
    this.stars.height = h;
    this.stars.alpha = night;
    this.moon.alpha = night;
    this.moon.position.set(w * 0.78, this.insets.top + 50);
    this.clouds.forEach((c, i) => {
      c.alpha = 0.75 * (1 - Math.max(night, dusk * 0.7));
      const span = w + 260;
      c.position.set(((this.frame * (0.06 + i * 0.02) + i * 190) % span) - 170, this.insets.top + 20 + i * 62);
    });
    const dark = Math.max(night, dusk * 0.75);
    for (const s of this.back) s.tint = lerpColor(lerpColor(0x9dbce0, 0xd8a0b0, dawn), 0x3a2260, dark);
    for (const s of this.front) s.tint = lerpColor(lerpColor(0x7f9fca, 0xa87a9c, dawn), 0x1d1742, dark);
    for (const s of this.lights) s.alpha = dark;
    this.earth.tint = lerpColor(0xffffff, 0x8080a0, dark);

    // Räume: Licht an, wenn jemand da ist
    const busy = new Set<number>();
    for (const p of st.people) if (p.st === 'in') busy.add(p.at);
    for (const u of st.units) {
      const r = this.rooms.get(u.id);
      if (!r) continue;
      const t = this.roomArt(u);
      if (r.s.texture !== t) r.s.texture = t;
      const open = ['security', 'clinic', 'parking', 'recycling', 'metro', 'skylobby', 'observatory'].includes(u.type) || (u.type === 'food' && hour >= 7 && hour < 23)
        || (u.type === 'shop' && u.rented && hour >= 9 && hour < 20) || (u.type === 'restaurant' && hour >= 16 && hour < 24)
        || (u.type === 'cinema' && hour >= 12 && hour < 24);
      const want = busy.has(u.id) || open ? 1 : 0;
      r.lit += (want - r.lit) * Math.min(1, ms / 250);
      r.s.tint = lerpColor(lerpColor(0xc4c4d8, 0x565684, dark), 0xffffff, r.lit);
    }

    // Aufzüge
    const smooth = (k: string, v: number, snap: number) => {
      const o = this.smooth.get(k);
      const n = o === undefined || Math.abs(v - o) > snap ? v : o + (v - o) * Math.min(1, ms / 65);
      this.smooth.set(k, n);
      return n;
    };
    let ci = 0;
    let pi = 0;
    let mi = 0;
    const walkStep = Math.floor(this.frame / 9) % 2;
    const drawPerson = (p: Person, x: number, y: number, moving: boolean, mark: boolean) => {
      const v = this.sim.liveStress(p);
      const mood = v >= STRESS_HIGH ? 2 : v >= STRESS_TENSE ? 1 : 0;
      const s = this.pool(this.folk, pi++);
      s.texture = this.art.people[p.kind === 'vip' ? 9 : p.kind === 'staff' ? 8 : p.id % 8][mood][moving ? (walkStep + p.id) % 2 : 0];
      s.position.set(Math.round(x), Math.round(y) - 11);
      if (mark && mood === 2) {
        const b = this.pool(this.marks, mi++);
        b.texture = this.art.bang;
        b.position.set(Math.round(x), Math.round(y) - 21 - (Math.floor(this.frame / 20) % 2));
      }
    };
    for (const e of st.shafts) {
      e.cars.forEach((c, i) => {
        const y = -(smooth(`c${e.id}:${i}`, c.p, 3) + 1) * FLOOR + SLAB;
        // Mehrere Kabinen teilen sich einen Schacht und werden leicht versetzt gezeigt.
        const off = e.cars.length > 1 ? (i % 3) - 1 : 0;
        const s = this.pool(this.cars, ci);
        s.texture = (e.express ? this.art.expressCar : e.service ? this.art.serviceCar : this.art.car)[c.door > 0 ? 1 : 0];
        s.position.set(e.x * TILE + 2 + off, y);
        const g = this.pool(this.halos, ci++);
        g.texture = this.art.halo;
        g.position.set(e.x * TILE + 12 - 32, y - 22);
        g.alpha = 0.08 + 0.3 * dark;
        c.r.slice(0, capacityOf(e)).forEach((id, n) => {
          drawPerson(this.sim.person(id), e.x * TILE + 3 + off + (n % 6) * 2.6, y + FLOOR - SLAB - Math.floor(n / 6), false, false);
        });
      });
    }

    // Leute
    const tl = this.toWorld(0, 0);
    const br = this.toWorld(w, h);
    // Wer oben an einem zweistöckigen Saal vorbeigeht, läuft hinter der Wand.
    const halls = st.units.filter((u) => heightOf(u.type) > 1);
    for (const p of st.people) {
      if (p.st === 'out' || p.st === 'ride' || halls.some((u) => p.f === u.f + 1 && p.x > u.x && p.x < u.x + u.w)) continue;
      let y = -p.f * FLOOR;
      let x = p.x * TILE;
      if (p.st === 'stairs' && p.leg?.k === 'stairs') {
        const k = 1 - p.timer / (this.sim.isEsc(p.leg.id) ? ESC_TICKS : STAIR_TICKS);
        const dir = p.leg.to > p.f ? 1 : -1;
        y -= k * FLOOR * dir;
        x += k * 2.5 * TILE * dir;
      }
      if (x < tl.x - 10 || x > br.x + 10 || y < tl.y - 10 || y > br.y + 20) { this.smooth.delete(`p${p.id}`); continue; }
      drawPerson(p, smooth(`p${p.id}`, x, 24), y, p.st === 'walk' || p.st === 'stairs', p.st === 'wait');
    }
    this.hideRest(this.cars, ci);
    this.hideRest(this.halos, ci);
    this.hideRest(this.folk, pi);
    this.hideRest(this.marks, mi);
    if (this.frame % 600 === 0) this.smooth.clear();

    this.drawPlot();
    this.drawRuler();
    this.drawDanger();
    this.drawFireworks(hour, w, h);
    this.drawHeat();
    this.drawOverlay();
    this.pops = this.pops.filter((p) => {
      p.life += ms;
      p.t.y -= ms * 0.012;
      p.t.alpha = Math.min(1, (1800 - p.life) / 500);
      if (p.life < 1800) return true;
      p.t.destroy();
      return false;
    });
  }

  /** Bebaubare Fläche: heller Bereich hinter dem Turm, rot-weiße Linien an den Rändern */
  private drawPlot() {
    for (const f of this.fences) f.visible = this.showPlot;
    this.plotFill.visible = this.plotEdge.visible = this.showPlot;
    const { l, r } = this.sim.plot;
    const { maxFloor, depth } = this.sim;
    // Weit herausgezoomt werden die Linien dicker, damit man sie noch sieht.
    const t = Math.max(2, Math.round(2.5 / this.cam.z));
    const key = `${l},${r},${maxFloor},${depth},${t}`;
    if (!this.showPlot || key === this.plotKey) return;
    this.plotKey = key;
    const top = -(maxFloor + 1) * FLOOR;
    const low = depth * FLOOR;
    this.plotFill.clear().rect(l * TILE, top, (r - l) * TILE, low - top).fill({ color: 0xbfe4ff, alpha: 0.16 });
    const g = this.plotEdge.clear();
    const dash = FLOOR / 2;
    for (const odd of [0, 1]) {
      for (let y = top, i = 0; y < low; y += dash, i++) if (i % 2 === odd) for (const x of [l * TILE - t, r * TILE]) g.rect(x, y, t, dash);
      for (let x = l * TILE, i = 0; x < r * TILE; x += dash, i++) if (i % 2 === odd) g.rect(x, top - t, Math.min(dash, r * TILE - x), t);
      g.fill({ color: odd ? 0xff4a5a : 0xffffff, alpha: 0.9 });
    }
  }

  /** Etagennummern am linken Rand. Sie laufen beim Schieben und Zoomen mit. */
  private drawRuler() {
    const { h } = this.size;
    const { state, maxFloor, depth } = this.sim;
    const row = FLOOR * this.cam.z;
    const step = row >= 17 ? 1 : 5;
    const y = (f: number) => this.toScreen(0, -(f + 0.5) * FLOOR).y;
    const g = this.rulerBack.clear().rect(0, 0, RULER_W, h).fill({ color: 0x0c0b2b, alpha: 0.62 });
    // Beim Bauen und Antippen leuchten die betroffenen Etagen.
    const gh = this.ghost;
    const unit = this.selected?.k === 'unit' ? this.sim.unit(this.selected.id) : undefined;
    const lift = this.selected?.k === 'shaft' ? this.sim.shaft(this.selected.id) : undefined;
    const mark = gh ? [gh.check.lo, Math.max(gh.check.hi, gh.check.lo)] : unit ? [unit.f, unit.f + heightOf(unit.type) - 1] : lift ? [lift.lo, lift.hi] : null;
    if (mark) g.rect(0, y(mark[1]) - row / 2, RULER_W, (mark[1] - mark[0] + 1) * row).fill({ color: 0x2f5dee });
    for (const t of this.numbers.values()) t.visible = false;
    for (let f = -depth; f <= maxFloor; f++) {
      const py = y(f);
      if (py < -10 || py > h + 10) continue;
      const built = f < 0 ? -f <= state.under.length : f < state.floors.length;
      const named = f % step === 0 || (mark && !isLiftType(gh?.type ?? 'office') && f === mark[0] && mark[0] === mark[1]);
      if (!named) { g.rect(RULER_W - 6, Math.round(py), 4, 1).fill({ color: 0xffffff, alpha: built ? 0.5 : 0.25 }); continue; }
      let t = this.numbers.get(f);
      if (!t) {
        t = new Text({ text: f === 0 ? 'L' : f < 0 ? `U${-f}` : `${f}`, style: { fontFamily: 'Outfit, sans-serif', fontWeight: '600', fontSize: 14, fill: f && f % 10 === 0 ? 0xffd98a : 0xffffff } });
        t.anchor.set(0.5);
        this.ruler.addChild(t);
        this.numbers.set(f, t);
      }
      t.visible = true;
      t.alpha = built || (mark && f >= mark[0] && f <= mark[1]) ? 1 : 0.75;
      t.position.set(RULER_W / 2, Math.round(py));
    }
  }

  /** Flammen und der gesuchte Koffer */
  private drawDanger() {
    const { fire, bomb } = this.sim.state;
    let i = 0;
    const step = Math.floor(this.frame / 7);
    for (const b of fire?.units ?? []) {
      const u = this.sim.unit(b.id);
      if (!u) continue;
      const hh = heightOf(u.type);
      const smoke = this.pool(this.danger, i++);
      smoke.texture = this.art.pixel;
      smoke.position.set(u.x * TILE, floorY(u.f + hh - 1));
      smoke.scale.set(u.w * TILE, hh * FLOOR - SLAB);
      smoke.tint = 0x1a0a14;
      smoke.alpha = 0.45;
      for (let x = 0; x < u.w; x++) {
        const s = this.pool(this.danger, i++);
        s.texture = this.art.fire[(step + x * 2) % 3];
        s.scale.set(1);
        s.tint = 0xffffff;
        s.alpha = 1;
        s.position.set((u.x + x) * TILE, -u.f * FLOOR - 20);
      }
    }
    const u = bomb && this.sim.unit(bomb.unit);
    if (u) {
      const s = this.pool(this.danger, i++);
      s.texture = this.art.suitcase[Math.floor(this.frame / 25) % 2];
      s.scale.set(1);
      s.tint = 0xffffff;
      s.alpha = 1;
      s.position.set((u.x + u.w) * TILE - 13, -u.f * FLOOR - 9);
    }
    this.hideRest(this.danger, i);
  }
  /** Ist dieser Raum gerade im Bild? */
  sees(u: Unit) {
    const p = this.toScreen((u.x + u.w / 2) * TILE, -(u.f + 0.5) * FLOOR);
    return p.x > 0 && p.x < this.size.w && p.y > 100 && p.y < this.size.h - this.insets.bottom;
  }

  private rockets: { x: number; y: number; t: number; c: number }[] = [];
  /** Raketen pro Sekunde; steigt kurz zur Eröffnung an */
  party = 0;
  get fireworks() { return this.rockets.length > 0; }
  private drawFireworks(hour: number, w: number, h: number) {
    const g = this.sparks.clear();
    const { finale, tick } = this.sim.state;
    const show = this.party > 0 || (finale > 0 && isWeekend(tick) && (hour > 21 || hour < 1));
    if (this.party > 0) this.party--;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (show && this.frame % 15 === 0 && this.rockets.length < 8) this.rockets.push({ x: w * (0.1 + Math.random() * 0.8), y: h * (0.18 + Math.random() * 0.3), t: 0, c: [0xffd166, 0xff5a9a, 0x5fd8ff, 0xa8e87a, 0xc3b2ff][Math.floor(Math.random() * 5)] });
    this.rockets = this.rockets.filter((r) => ++r.t < 75);
    for (const r of this.rockets) {
      if (r.t < 20) { g.rect(Math.round(r.x), Math.round(r.y + (20 - r.t) * 9), 3, 8).fill({ color: 0xffe9b0 }); continue; }
      const k = (r.t - 20) / 55;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const d = (i % 2 ? 70 : 42) * (1 - Math.pow(1 - k, 3));
        g.rect(Math.round((r.x + Math.cos(a) * d) / 3) * 3, Math.round((r.y + Math.sin(a) * d + 34 * k * k) / 3) * 3, 5, 5).fill({ color: r.c, alpha: 1 - k * k });
      }
    }
  }

  /** Färbt jeden Raum nach Stress. Zeichen und Farbe sagen dasselbe. */
  private drawHeat() {
    let i = 0;
    let n = 0;
    if (this.heat) for (const u of this.sim.state.units) {
      const real = this.sim.hasStress(u) && (u.rented || u.type === 'hotel');
      const v = this.sim.unitStress(u);
      const level = v >= STRESS_HIGH ? 2 : v >= STRESS_TENSE ? 1 : 0;
      const s = this.pool(this.heatFill, i++);
      s.texture = this.art.pixel;
      const hh = heightOf(u.type);
      s.position.set(u.x * TILE, floorY(u.f + hh - 1));
      s.scale.set(u.w * TILE, hh * FLOOR - SLAB);
      s.tint = real ? [0x2fd07a, 0xffa030, 0xff3a50][level] : 0x14132e;
      s.alpha = real ? 0.55 : 0.6;
      if (!real) continue;
      const g = this.pool(this.heatSigns, n++);
      g.texture = this.art.sign[level];
      g.position.set((u.x + u.w / 2) * TILE - 5, floorY(u.f) + 5);
    }
    this.hideRest(this.heatFill, i);
    this.hideRest(this.heatSigns, n);
  }

  private drawOverlay() {
    const g = this.overlay.clear();
    const s = this.sim.state;
    const frame = (x: number, lo: number, hi: number, w: number, color: number) =>
      g.rect(x * TILE - 1, -(hi + 1) * FLOOR + SLAB - 1, w * TILE + 2, (hi - lo + 1) * FLOOR - SLAB + 2).stroke({ width: 2, color, alignment: 0.5 });
    if (this.selected) {
      const { k, id } = this.selected;
      if (k === 'unit') { const u = this.sim.unit(id); if (u) frame(u.x, u.f, u.f + heightOf(u.type) - 1, u.w, 0xffffff); }
      if (k === 'shaft') { const e = this.sim.shaft(id); if (e) frame(e.x, e.lo, e.hi, 3, 0xffffff); }
      if (k === 'stairs') { const t = s.stairs.find((t) => t.id === id); if (t) frame(t.x, t.f, t.f + 1, 4, 0xffffff); }
    }
    this.ghostBox.removeChildren().forEach((c) => c.destroy());
    const gh = this.ghost;
    if (!gh) return;
    const { lo, ok } = gh.check;
    const hi = Math.max(gh.check.hi, lo);
    const a = this.art;
    const put = (t: Texture, f: number) => {
      const sp = new Sprite(t);
      sp.position.set(gh.x * TILE, floorY(f));
      sp.alpha = 0.85;
      sp.tint = ok ? 0xb8ffd8 : 0xff9aa0;
      this.ghostBox.addChild(sp);
    };
    const lift = isLiftType(gh.type);
    if (gh.type === 'elevator' || gh.type === 'service' || gh.type === 'express') for (let f = lo; f <= hi; f++) put(gh.type === 'express' ? a.expressShaft : gh.type === 'service' ? a.serviceShaft : a.shaft, f);
    else if (gh.type === 'stairs' || gh.type === 'escalator') put(a[gh.type], gh.f + 1);
    else if (gh.type === 'frame') this.ghostBox.addChild(new Graphics().rect(gh.x * TILE, -(hi + 1) * FLOOR, DEFS.frame.w * TILE, (hi - lo + 1) * FLOOR).fill({ color: ok ? 0x5dffac : 0xff4a5a, alpha: 0.18 }));
    else if (gh.type === 'lobby') put(a.lobby[0], 0);
    else put(a[gh.type][0], gh.f + heightOf(gh.type) - 1);
    if (lift) { const c = new Sprite((gh.type === 'express' ? a.expressCar : gh.type === 'service' ? a.serviceCar : a.car)[0]); c.position.set(gh.x * TILE + 2, floorY(lo)); this.ghostBox.addChild(c); }
    frame(gh.x, lo, Math.max(hi, isLiftType(gh.type) || gh.type === 'frame' ? lo : lo + heightOf(gh.type) - 1), DEFS[gh.type].w, ok ? 0x5dffac : 0xff4a5a);
  }
}
