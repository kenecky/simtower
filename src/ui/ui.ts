import { clockText, dayOf, floorName, isWeekend, quarterOf } from '../sim/clock';
import { BOMB_REWARD, CAR_COST, DEFS, FINDS, FIRE_COST, GALA_NEED, GALA_REWARD, FILM_COST, GUARD_RANGE, MAX_CARS, PARKING_OFFICES, SHOP_MIN, STAR_POPULATION, TRASH_PER_PLANT, VIP_REWARD, STRESS_HIGH, STRESS_LEAVE, STRESS_TENSE, type BuildType } from '../sim/config';
import { advise, type Advice } from '../sim/advice';
import { missionView } from '../sim/missions';
import type { Ledger, SimEvent, Unit } from '../sim/types';
import { isLiftType as isLift, type Sim } from '../sim/sim';
import type { View } from '../render/view';
import type { Sound } from '../audio/audio';
import { icon } from './icons';
import { SheetMotion } from './sheet';
import { ghostAt, nearestSpot } from './place';

export type Sheet = 'none' | 'build' | 'place' | 'info' | 'mission' | 'money' | 'tower' | 'import';
export interface Host {
  sim: Sim;
  view: View;
  sound: Sound;
  speed: number;
  setSpeed(n: number): void;
  newGame(): void;
  importSave(text: string): boolean;
}

const money = (n: number) => `${n < 0 ? '−' : ''}$\u00a0${Math.abs(Math.round(n)).toLocaleString('de-DE')}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Merkt sich, ob die Baubreite eingeblendet ist. */
const PLOT_KEY = 'mein-turm-baubreite';
const SPEEDS = [0, 1, 2, 4];
const TABS: Record<string, BuildType[]> = {
  Räume: ['office', 'condo', 'food', 'hotel', 'shop', 'restaurant', 'cinema', 'party', 'observatory'],
  Dienste: ['cleaning', 'security', 'clinic', 'parking', 'recycling'],
  Verkehr: ['stairs', 'elevator', 'lobby', 'escalator', 'service', 'skylobby', 'express', 'metro', 'frame'],
};
const li = (i: keyof typeof icon, t: string) => `<li>${icon[i]}<span>${t}</span></li>`;
/** Was mit dem jeweiligen Stern dazukommt */
const NEWS: Record<number, string> = {
  2: `<ul>${li('hotel', '<b>Hotelzimmer</b> zahlen jede Nacht. Danach muss die <b>Reinigung</b> ran.')}
  ${li('shop', '<b>Läden</b> und <b>Restaurants</b> leben von Kunden. Sie sind laut, also nicht direkt neben Wohnungen oder Hotelzimmer bauen.')}
  ${li('security', 'Die <b>Sicherheit</b> hält Diebe fern.')}
  ${li('escalator', '<b>Rolltreppen</b> und <b>Personallift</b> entlasten deine Aufzüge.')}</ul>
  <p>Dein Bauplatz ist jetzt breiter.</p>`,
  3: `<ul>${li('express', '<b>Umsteige-Lobby</b> und <b>Expressaufzug</b> bringen Leute schnell weit nach oben. Dort steigen sie in einen zweiten Aufzug um.')}
  ${li('elevator', 'Aufzüge starten jetzt auch in höheren Etagen, lassen sich kürzen und haben einen <b>Zeitplan</b>.')}
  ${li('parking', 'Unter der Lobby ist Platz für <b>Parkhaus</b> und <b>Recycling</b>.')}
  ${li('cinema', 'Ins <b>Kino</b> kommen viele Gäste, solange der Film neu ist.')}
  ${li('star', 'Ab und zu kommt ein <b>VIP</b>. Er mag ruhige Zimmer und kurze Wege.')}
  ${li('fire', '<b>Achtung:</b> Ab jetzt kann es brennen, und manchmal droht ein Erpresser. Sicherheitsdienste helfen.')}
  ${li('find', 'Beim Graben unter der Lobby findest du mit Glück einen <b>Schatz</b>.')}</ul>
  <p>Du kannst jetzt bis Etage 44 bauen, und alle Kabinen fahren schneller.</p>`,
  4: `<ul>${li('party', 'Im <b>Partysaal</b> feiern 40 Gäste. Sie kommen und gehen alle gleichzeitig.')}
  ${li('metro', 'Die <b>U-Bahn</b> bringt viele neue Gäste direkt in den Turm.')}</ul><p>Du kannst jetzt bis Etage 59 bauen.</p>`,
  5: `<p>Mehr Sterne gibt es nicht. Aber ein Ziel bleibt:</p><ul>${li('observatory', 'Baue bis in den <b>100. Stock</b>, setze dort die <b>Sternwarte</b> und feiere die große Eröffnung.')}${li('frame', 'Der neue <b>Rohbau</b> zieht 10 leere Etagen auf einmal hoch.')}</ul>`,
};
const NEWS4 = `<ul>${li('star', 'Der <b>Ratgeber</b> zeigt dir, was deinen Turm gerade bremst. Tippe dazu oben auf die Karte.')}
  ${li('fire', '<b>Feuer</b> und <b>Bombendrohungen</b> kommen ab jetzt vor. Sicherheitsdienste helfen.')}
  ${li('find', 'Beim Graben unter der Lobby findest du mit Glück einen <b>Schatz</b>.')}
  ${li('observatory', 'Mit 5 Sternen geht es bis in den <b>100. Stock</b>. Dort wartet das große Finale.')}</ul>`;
const NEWS_EASY = `<ul>${li('star', 'Für den 2. Stern brauchst du nur noch <b>200 Bewohner</b>, und Mieter sind am Anfang geduldiger.')}
  ${li('mission', 'Der <b>Ratgeber</b> zeigt dir, was deinen Turm gerade bremst. Tippe dazu oben auf die Karte.')}</ul>`;
const close = `<button class="x" data-a="close" aria-label="Schließen">${icon.close}</button>`;
const head = (t: string) => `<div class="head"><h2>${t}</h2>${close}</div>`;

export class UI {
  sheet: Sheet = 'none';
  private el: Record<'top' | 'chips' | 'nav' | 'sheet' | 'modal', HTMLElement>;
  private box: HTMLElement;
  private tools: HTMLElement;
  private heatBtn: HTMLElement;
  private plotBtn: HTMLElement;
  private motion: SheetMotion;
  private shown: Sheet = 'none';
  private html = new Map<string, string>();
  private alert: { html: string; until: number; f?: number; x?: number; shaft?: number; unit?: number } | null = null;
  private queue: string[] = [];
  private confirm = '';
  private tab = 'Räume';
  private note = '';
  private pressed = false;

  constructor(private h: Host, root: HTMLElement) {
    root.innerHTML = '<button id="top" data-a="tower" aria-label="Turm und Einstellungen"></button><div id="chips" aria-live="polite"></div><nav id="nav"></nav><div id="tools"><button id="plot" data-a="plot" aria-label="Baubreite anzeigen"></button><button id="heat" data-a="heat" aria-pressed="false" aria-label="Stress-Ansicht"></button></div><section id="box" class="sheet" hidden><div class="grab"></div><div id="sheet"></div></section><div id="modal" hidden></div>';
    const q = (id: string) => root.querySelector<HTMLElement>(`#${id}`)!;
    this.el = { top: q('top'), chips: q('chips'), nav: q('nav'), sheet: q('sheet'), modal: q('modal') };
    q('heat').innerHTML = icon.eye;
    q('plot').innerHTML = icon.width;
    this.tools = q('tools');
    this.heatBtn = q('heat');
    this.plotBtn = q('plot');
    try { this.h.view.showPlot = localStorage.getItem(PLOT_KEY) !== 'aus'; } catch { /* dann bleibt sie an */ }
    this.box = q('box');
    this.motion = new SheetMotion(this.box, this.el.sheet, () => { this.h.sound.play('swish'); this.open('none'); });
    root.addEventListener('pointerdown', () => (this.pressed = true));
    for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => setTimeout(() => (this.pressed = false), 60));
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
      if (b && !(b as HTMLButtonElement).disabled) this.act(b.dataset.a!, b.dataset.v ?? '');
    });
  }

  // ───────────── Aktionen

  private act(a: string, v: string) {
    const { sim, view } = this.h;
    const sel = view.selected;
    if (a !== 'demolish' && a !== 'new') this.confirm = '';
    this.note = '';
    if (!['place', 'car', 'extend', 'shrink', 'film', 'demolish'].includes(a)) this.h.sound.play('tap');
    switch (a) {
      case 'close': this.open('none'); break;
      case 'modal': this.queue.shift(); break;
      case 'nav': this.open(this.sheet === v ? 'none' : (v as Sheet)); break;
      case 'tower': this.open(this.sheet === 'tower' ? 'none' : 'tower'); break;
      case 'speed': this.h.setSpeed(SPEEDS[(SPEEDS.indexOf(this.h.speed) + 1) % SPEEDS.length]); break;
      case 'heat': view.heat = !view.heat; break;
      case 'plot': this.togglePlot(); break;
      case 'tab': this.tab = v; break;
      case 'pick': this.startPlacing(v as BuildType); break;
      case 'place': this.place(); break;
      case 'side': { const fl = sim.state.floors[0]; this.setGhost(ghostAt(sim, 'lobby', 0, v === 'l' ? fl.l - 2 : fl.r + 2, v as 'l' | 'r')); break; }
      case 'tier': if (sel) sim.setTier(sel.id, Number(v)); break;
      case 'car': if (sel && sim.addCar(sel.id)) { this.h.sound.play('car'); navigator.vibrate?.(15); } break;
      case 'plan': if (sel) sim.setPlan(sel.id, Number(v[0]), Number(v[1])); break;
      case 'film': if (sel && sim.setFilm(sel.id, v === 'hit')) this.h.sound.play('film'); break;
      case 'shrink': if (sel && sim.shrink(sel.id, v === '1' ? 1 : -1)) this.h.sound.play('extend'); break;
      case 'extend': if (sel && sim.extend(sel.id, v === '1' ? 1 : -1)) { this.h.sound.play('extend'); navigator.vibrate?.(15); } break;
      case 'goto': this.showShaft(Number(v)); break;
      case 'gotoUnit': { const u = sim.unit(Number(v)); if (u) this.showUnit(u); break; }
      case 'showHeat': view.heat = true; this.open('none'); break;
      case 'extend10': if (sel && sim.extendMany(sel.id, 10)) this.h.sound.play('extend'); break;
      case 'brigade': if (sim.callBrigade()) this.h.sound.play('brigade'); if (this.queue.length) this.queue.shift(); break;
      case 'payoff': if (sim.payRansom()) this.queue.shift(); break;
      case 'search': {
        this.queue.shift();
        const b = sim.state.bomb;
        this.open('none');
        this.h.setSpeed(1);
        if (b) view.flyTo((b.lo + b.hi) / 2, view.cam.x / 8, 1.5);
        break;
      }
      case 'bombZone': { const b = sim.state.bomb; if (b) view.flyTo((b.lo + b.hi) / 2, view.cam.x / 8, 1.5); break; }
      case 'fireZone': { const u = sim.unit(sim.state.fire?.units[0]?.id ?? 0); if (u) this.showUnit(u); break; }
      case 'demolish':
        if (!sel) break;
        if (this.confirm !== 'demolish') { this.confirm = 'demolish'; break; }
        this.confirm = '';
        sim.demolish(sel.id);
        this.h.sound.play('demolish');
        this.open('none');
        break;
      case 'alert': {
        const t = this.alert;
        this.alert = null;
        if (!t) break;
        if (t.shaft && sim.shaft(t.shaft)) this.showShaft(t.shaft, t.f);
        else if (t.unit && sim.unit(t.unit)) this.showUnit(sim.unit(t.unit)!);
        break;
      }
      case 'copy':
        this.note = 'Wird kopiert …';
        (navigator.clipboard?.writeText(JSON.stringify(sim.state)) ?? Promise.reject()).then(
          () => { this.note = 'Kopiert. Füge den Text z. B. in eine Notiz ein.'; this.render(true); },
          () => { this.note = 'Kopieren ist hier leider nicht erlaubt.'; this.render(true); },
        );
        break;
      case 'sound': { const k = v as 'effects' | 'ambience'; this.h.sound.set(k, !this.h.sound[k]); break; }
      case 'import': this.open('import'); break;
      case 'doImport': {
        const text = this.el.sheet.querySelector('textarea')?.value ?? '';
        if (this.h.importSave(text)) this.open('none');
        else { const n = this.el.sheet.querySelector('#importNote'); if (n) n.textContent = 'Das ist kein gültiger Spielstand.'; return; }
        break;
      }
      case 'new':
        if (this.confirm !== 'new') { this.confirm = 'new'; break; }
        this.confirm = '';
        this.h.newGame();
        this.open('none');
        break;
    }
    this.render(true);
  }

  private togglePlot() {
    const { sim, view } = this.h;
    view.showPlot = !view.showPlot;
    try { localStorage.setItem(PLOT_KEY, view.showPlot ? 'an' : 'aus'); } catch { /* gilt dann nur bis zum Schließen */ }
    const { l, r } = sim.plot;
    const base = sim.state.floors[0];
    const [left, right] = [base.l - l, r - base.r];
    this.alert = {
      html: `<span>${!view.showPlot ? 'Baubreite ausgeblendet' : left + right ? `Baubreite: noch <b>${left}</b> Felder links, <b>${right}</b> rechts frei` : 'Baubreite: Der Bauplatz ist voll ausgebaut'}</span>`,
      until: performance.now() + (view.showPlot ? 4500 : 1800),
    };
  }

  open(s: Sheet) {
    const { view } = this.h;
    const fresh = s !== this.sheet;
    this.sheet = s;
    if (s !== 'place') view.ghost = null;
    if (s !== 'info') view.selected = null;
    if (s === 'none') view.halt();
    this.render(true);
    if (fresh) this.el.sheet.scrollTop = 0;
  }
  private startPlacing(t: BuildType) {
    const { sim, view } = this.h;
    this.open('place');
    const f = Math.floor(-view.cam.y / 24);
    this.setGhost(nearestSpot(sim, t, t === 'stairs' || t === 'escalator' || isLift(t) ? 0 : t === 'frame' ? sim.maxFloor : DEFS[t].under ? -1 : Math.max(1, f), view.cam.x / 8));
  }
  private setGhost(g: View['ghost']) {
    const { view } = this.h;
    view.ghost = g;
    this.render(true);
    if (g) view.flyTo(isLift(g.type) ? Math.min((g.f + g.check.hi) / 2, g.f + 3) : g.f, g.x + DEFS[g.type].w / 2, Math.max(2, Math.min(2.6, view.cam.z)));
  }
  private place() {
    const { sim, view } = this.h;
    const g = view.ghost;
    if (!g) return;
    const id = sim.build(g.type, g.f, g.x);
    if (!id) return;
    this.h.sound.play(g.type);
    navigator.vibrate?.(20);
    if (isLift(g.type)) { this.showShaft(id); return; }
    if (g.type === 'frame') { this.setGhost(nearestSpot(sim, 'frame', g.check.hi + 1, g.x + DEFS.frame.w / 2)); return; }
    // Direkt weiterbauen: nächster freier Platz daneben
    this.setGhost(nearestSpot(sim, g.type, g.type === 'stairs' || g.type === 'escalator' ? g.f + 1 : g.f, g.x + DEFS[g.type].w * 1.5));
  }
  private showShaft(id: number, f = 1) {
    const e = this.h.sim.shaft(id);
    if (!e) return;
    this.open('info');
    this.h.view.selected = { k: 'shaft', id };
    this.render(true);
    this.h.view.reveal(f, e.x + 1.5);
  }
  private showUnit(u: Unit) {
    this.open('info');
    this.h.view.selected = { k: 'unit', id: u.id };
    this.render(true);
    this.h.view.reveal(u.f, u.x + u.w / 2);
  }
  tapWorld(sx: number, sy: number) {
    const { sim, view } = this.h;
    const p = view.pick(sx, sy);
    if (!p) { this.open('none'); return; }
    if (p.k === 'unit' && sim.searchRoom(p.id)) { this.h.sound.play('mission'); navigator.vibrate?.(40); this.open('none'); return; }
    const zone = sim.state.bomb;
    const at = view.tileAt(sx, sy).f;
    if (p.k === 'unit' && zone && at >= zone.lo && at <= zone.hi) { this.h.sound.play('tap'); return; }
    if (p.k === 'unit') this.showUnit(sim.unit(p.id)!);
    else if (p.k === 'shaft') this.showShaft(p.id, view.tileAt(sx, sy).f);
    else { this.open('info'); view.selected = p; this.render(true); }
  }

  welcome() {
    this.queue.push(`<h2>Willkommen in deinem Turm</h2><p class="mute">Baue nach oben, halte die Leute bei Laune und erreiche ${STAR_POPULATION[2]} Bewohner.</p>
      <ul><li>${icon.build}<span>Unter <b>Bauen</b> suchst du etwas aus und ziehst es an seinen Platz.</span></li>
      <li>${icon.elevator}<span>Lange Wege und volle Aufzüge machen <b>Stress</b>. Wer zu viel davon hat, zieht aus.</span></li>
      <li>${icon.mission}<span>Dein <b>Auftrag</b> steht oben und zeigt dir den nächsten Schritt.</span></li></ul>
      <div class="btns"><button class="btn p" data-a="modal">Los geht’s</button></div>`);
  }

  /** Für Spieler, deren Turm schon vor diesem Update so weit war */
  news() {
    const { stars } = this.h.sim.state;
    if (this.h.sim.upgraded === 3 || stars < 2) {
      this.queue.push(`<h2>Neu in deinem Turm</h2>${stars < 3 ? NEWS_EASY : NEWS4}<div class="btns"><button class="btn p" data-a="modal">Weiterbauen</button></div>`);
      return;
    }
    this.queue.push(`<h2>Neu in deinem Turm</h2>${NEWS[Math.min(3, this.h.sim.state.stars)]}<div class="btns"><button class="btn p" data-a="modal">Weiterbauen</button></div>`);
  }

  // ───────────── Ereignisse

  onEvent(e: SimEvent) {
    const { view, sound } = this.h;
    const say = (tone: string, sign: string, html: string, ms: number, at: Partial<NonNullable<UI['alert']>> = {}) => {
      this.alert = { html: `<span class="dot ${tone}">${sign}</span><span>${html}</span>`, until: performance.now() + ms, ...at };
    };
    if (e.k === 'money') { view.pop(e.amount, e.f, e.x); if (e.amount > 0) sound.play('coin', 0.5); }
    if (e.k === 'movein') sound.play('movein', 1);
    if (e.k === 'alert') sound.play(e.vip && e.tone !== 'bad' ? 'vip' : 'alert', 3);
    if (e.k === 'mission' || e.k === 'quarter' || e.k === 'star') sound.play(e.k);
    if (e.k === 'alert') say(e.tone, '!', esc(e.text), 7000, e);
    if (e.k === 'mission') say('good', '✓', `<b>Geschafft:</b> ${esc(e.text)} <b class="good">+${money(e.reward)}</b>`, 5000);
    if (e.k === 'quarter') {
      const sum = Object.values(e.ledger).reduce((a, b) => a + b, 0) - e.ledger.build;
      say('info', 'i', `<b>Quartal vorbei:</b> ${sum < 0 ? 'Verlust' : 'Gewinn'} ohne Bauten ${money(sum)}`, 5000);
    }
    if (e.k === 'fire') {
      const u = this.h.sim.unit(e.unit);
      sound.play('fire');
      if (u) {
        view.flyTo(u.f, u.x + u.w / 2);
        this.queue.push(`<h2>${DEFS[u.type].name} auf Etage ${u.f} brennt!</h2><p>${e.guarded ? 'Dein Sicherheitsdienst ist in der Nähe und löscht selbst. Das dauert etwas, und das Feuer kann überspringen.' : 'Hier ist kein Sicherheitsdienst in der Nähe. Ohne Hilfe brennen mehrere Räume ab.'}</p><p class="mute">Für zerstörte Räume zahlt die Versicherung den halben Neupreis.</p>
          <div class="btns"><button class="btn ${e.guarded ? '' : 'p'}" data-a="brigade" ${this.h.sim.state.cash < FIRE_COST ? 'disabled' : ''}>Feuerwehr rufen<small>${money(FIRE_COST)}</small></button></div><div class="btns"><button class="btn ${e.guarded ? 'p' : ''}" data-a="modal">${e.guarded ? 'Sicherheit löschen lassen' : 'Brennen lassen'}</button></div>`);
      }
    }
    if (e.k === 'bomb') {
      sound.play('threat');
      this.queue.push(`<h2>Bombendrohung!</h2><p>Ein Erpresser hat einen Koffer versteckt, irgendwo zwischen <b>Etage ${e.lo} und ${e.hi}</b>.</p><p>Finde ihn rechtzeitig und tippe ihn an. Er blinkt rot und tickt, wenn er im Bild ist.</p><p class="mute">Belohnung: ${money(BOMB_REWARD)}. Findest du ihn nicht, werden bis zu drei Räume zerstört. Mehr Sicherheitsdienste machen das Suchgebiet kleiner.</p>
        <div class="btns"><button class="btn p" data-a="search">Koffer suchen</button></div><div class="btns"><button class="btn" data-a="payoff" ${this.h.sim.state.cash < e.price ? 'disabled' : ''}>Lösegeld zahlen<small>${money(e.price)}</small></button></div>`);
    }
    if (e.k === 'boom') { sound.play('boom'); navigator.vibrate?.(200); say('bad', '!', `<b>Explosion!</b> ${e.lost === 1 ? 'Ein Raum ist' : `${e.lost} Räume sind`} zerstört. Die Versicherung zahlt die Hälfte.`, 8000); }
    if (e.k === 'find') {
      sound.play('find');
      this.queue.push(`<h2>Schatz gefunden!</h2><p>Beim Graben kam das hier zum Vorschein: <b>${e.name}</b>.</p><p class="good" style="font-size:20px"><b>+${money(e.worth)}</b></p><p class="mute">${this.h.sim.state.finds.length} von ${FINDS.length} Schätzen entdeckt.</p><div class="btns"><button class="btn p" data-a="modal">Schön!</button></div>`);
    }
    if (e.k === 'finale') {
      const s = this.h.sim.state;
      sound.play('star');
      view.party = 1500;
      this.queue.push(`<div class="stars" aria-hidden="true">★★★★★</div><h2>Dein Turm ist eine Legende!</h2><p>Die Ehrengäste stehen im 100. Stock und feiern dich.</p><div class="row"><span>Gebaut in</span><b>${s.finale} Tagen</b></div><div class="row"><span>Bewohner</span><b>${this.h.sim.population}</b></div><div class="row"><span>Übernachtungen</span><b>${s.totals.nights}</b></div><div class="row"><span>Schätze</span><b>${s.finds.length} von ${FINDS.length}</b></div><div class="row"><span>Preisgeld</span><b class="good">+${money(GALA_REWARD)}</b></div><p class="mute">Ab jetzt gibt es an jedem Wochenende ein Feuerwerk. Du kannst weiterbauen, so lange du magst.</p><div class="btns"><button class="btn p" data-a="modal">Feiern</button></div>`);
    }
    if (e.k === 'star') {
this.queue.push(`<div class="stars" aria-hidden="true">${'★'.repeat(e.stars)}</div><h2>Dein Turm hat ${e.stars} Sterne!</h2>${e.stars < 5 ? `<p>${STAR_POPULATION[e.stars]} Leute leben und arbeiten hier. Das ist jetzt neu:</p>` : ''}${NEWS[e.stars]}${this.goalsText()}<div class="btns"><button class="btn p" data-a="modal">Weiterbauen</button></div>`);
    }
  }

  private goalsText() {
    const g = this.h.sim.starGoals();
    return g.length ? `<p>Ziel für den ${this.h.sim.state.stars + 1}. Stern: <b>${g.map((x) => x.name.replace('Zufriedener', 'ein zufriedener')).join(', ')}</b></p>` : '';
  }

  // ───────────── Darstellung

  private put(k: keyof UI['el'], html: string) {
    if (this.html.get(k) === html) return;
    this.html.set(k, html);
    this.el[k].innerHTML = html;
  }

  render(force = false) {
    if ((this.pressed || this.motion.dragging) && !force) return;
    const { sim, view, speed } = this.h;
    const s = sim.state;
    const pop = sim.population;
    const goal = STAR_POPULATION[s.stars + 1] ?? 0;
    // Sind es genug Leute, zeigt die Karte, was sonst noch fehlt.
    const missing = goal && pop >= goal ? sim.starGoals().find((g) => !g.ok) : undefined;
    this.put('top', `<span class="cash ${s.cash < 0 ? 'bad' : 'good'}">${money(s.cash)}</span><span class="r stars" aria-label="${s.stars} von 5 Sternen">${'★'.repeat(s.stars)}<i>${'★'.repeat(5 - s.stars)}</i></span>
      <span class="${missing ? 'warn' : 'mute'}">${missing ? `Fehlt: ${missing.name}` : `${pop}${goal ? ` / ${goal}` : ''} Bewohner`}</span><span class="r mute">${isWeekend(s.tick) ? 'Wochenende' : `Tag ${dayOf(s.tick)}`} · ${clockText(s.tick)}</span>
      ${goal ? `<div class="bar"><i style="width:${Math.min(100, Math.round((pop / goal) * 100))}%"></i></div>` : ''}`);

    const m = missionView(sim);
    if (this.alert && performance.now() > this.alert.until) this.alert = null;
    const quiet = this.sheet === 'place' || this.sheet === 'none';
    const { fire, bomb } = s;
    const urgent = `${fire?.units.length ? `<button class="chip hot" data-a="fireZone">${icon.fire}<span>${fire.units.length === 1 ? 'Ein Raum brennt' : `${fire.units.length} Räume brennen`}${fire.help ? ', Feuerwehr kommt' : ''}</span></button>` : ''}${bomb ? `<button class="chip hot" data-a="bombZone">${icon.bomb}<span>Koffer: Etage ${bomb.lo} bis ${bomb.hi}</span><span class="n">bis ${clockText(bomb.until)}</span></button>` : ''}`;
    this.put('chips', quiet ? `${urgent}<button class="chip" data-a="nav" data-v="mission">${icon.mission}<span>${m.title}</span><span class="n">${m.value} / ${m.goal}</span></button>${this.alert ? `<button class="chip" data-a="alert">${this.alert.html}</button>` : ''}${view.heat ? '<div class="chip"><span>Stress: <b class="good">✓ wenig</b> · <b class="warn">! mittel</b> · <b class="bad">!! hoch</b></span></div>' : ''}` : '');
    this.tools.hidden = !quiet;
    this.heatBtn.hidden = this.sheet !== 'none';
    this.plotBtn.setAttribute('aria-pressed', String(view.showPlot));
    this.heatBtn.setAttribute('aria-pressed', String(view.heat));

    const sp = { 0: icon.pause, 1: icon.s1, 2: icon.s2, 4: icon.s4 }[speed]!;
    // Die Leiste bleibt immer sichtbar, damit man zwischen den Menüs wechseln kann.
    const at = this.sheet === 'none' || this.sheet === 'place' ? 'build' : this.sheet;
    const nav = (v: 'build' | 'mission' | 'money', n: string) => `<button class="${at === v ? 'on' : ''}" data-a="nav" data-v="${v}" aria-expanded="${this.sheet === v}">${icon[v]}${n}</button>`;
    this.el.nav.classList.toggle('docked', this.sheet !== 'none');
    this.put('nav', `${nav('build', 'Bauen')}${nav('mission', 'Auftrag')}${nav('money', 'Finanzen')}<button class="${speed ? '' : 'paused'}" data-a="speed">${sp}${speed ? `Tempo ${speed}×` : 'Pause'}</button>`);

    const body = this.sheetHtml();
    if (!(body && this.sheet === 'import' && this.html.get('sheet') === body) && body) this.put('sheet', body);
    if (body) this.motion.show(this.shown !== this.sheet);
    else this.motion.hide();
    this.shown = body ? this.sheet : 'none';
    this.el.modal.hidden = !this.queue.length;
    this.el.modal.className = 'modal';
    this.put('modal', this.queue.length ? `<div role="dialog" aria-modal="true">${this.queue[0]}</div>` : '');

    view.insets.top = 110;
    view.insets.bottom = body ? Math.min(this.box.offsetHeight, innerHeight * 0.7) : 100;
    this.tools.style.bottom = body ? `${this.box.offsetHeight + 12}px` : '';
  }
  /** Während das Menü dem Finger folgt, bekommt es den Vorrang vor der Spielgrafik. */
  get dragging() { return this.motion.dragging; }
  get blocking() { return this.queue.length > 0; }

  private sheetHtml(): string {
    const { sim, view } = this.h;
    const s = sim.state;
    switch (this.sheet) {
      case 'build': {
        const item = (t: BuildType) => {
          const d = DEFS[t];
          const locked = (d.star ?? 1) > s.stars;
          return `<button class="item ${locked || s.cash < d.cost ? 'low' : ''}" data-a="pick" data-v="${t}" ${locked ? 'disabled' : ''}>${icon[t]}<span>${d.name}</span><small>${locked ? `ab ${d.star} Sternen` : money(d.cost)}</small></button>`;
        };
        return `${head('Bauen')}<div class="seg" style="margin-bottom:14px">${Object.keys(TABS).map((t) => `<button class="${t === this.tab ? 'on' : ''}" aria-pressed="${t === this.tab}" data-a="tab" data-v="${t}">${t}</button>`).join('')}</div><div class="items tall">${TABS[this.tab].map(item).join('')}</div>`;
      }
      case 'place': {
        const g = view.ghost;
        if (!g) return '';
        const d = DEFS[g.type];
        return `<div class="row" style="margin-top:0"><b>${d.name}${g.f ? ` · ${isLift(g.type) ? 'ab ' : ''}${floorName(g.f)}` : ''}</b><span class="mute">${d.info}</span></div>
          <p class="${g.check.ok ? (g.check.warn ? 'warn' : 'mute') : 'bad'}">${g.check.ok ? (g.check.warn ?? (g.type === 'lobby' ? 'Wähle, auf welcher Seite du anbauen willst.' : isLift(g.type) && s.stars > 2 ? `Fährt von ${floorName(g.check.lo)} bis ${floorName(g.check.hi)}.${g.type === 'elevator' && !g.f ? ' Soll er erst weiter oben starten, ziehe ihn hoch.' : ''}` : 'Ziehe es an den gewünschten Platz.')) : esc(g.check.reason ?? '')}</p>
          ${g.type === 'lobby' ? `<div class="seg" role="group" aria-label="Seite">${[['l', '← Links anbauen'], ['r', 'Rechts anbauen →']].map(([k, n]) => { const on = (g.x < s.floors[0].l) === (k === 'l'); return `<button class="${on ? 'on' : ''}" aria-pressed="${on}" data-a="side" data-v="${k}">${n}</button>`; }).join('')}</div>` : ''}
          <div class="btns"><button class="btn" data-a="close">Fertig</button><button class="btn p" data-a="place" ${g.check.ok ? '' : 'disabled'}>Bauen<small>${money(g.check.cost)}</small></button></div>`;
      }
      case 'info': return this.infoHtml();
      case 'mission': {
        const m = missionView(sim);
        const tips = this.adviceHtml();
        return `${head(`Auftrag ${m.no}`)}<p style="font-size:18px"><b>${m.title}</b></p><p class="mute">${m.hint}</p><div class="bar" style="margin:14px 0 8px"><i style="width:${(m.value / m.goal) * 100}%"></i></div><div class="row"><span class="mute">${m.value} von ${m.goal}</span><b class="good">+${money(m.reward)}</b></div>${tips}`;
      }
      case 'money': return this.moneyHtml();
      case 'tower': {
        const avg = Math.round(sim.avgStress);
        const rep = sim.reputation;
        const { sound } = this.h;
        const toggle = (k: 'effects' | 'ambience', n: string) => `<button class="btn" data-a="sound" data-v="${k}" aria-pressed="${sound[k]}">${n}<small>${sound[k] ? 'an' : 'aus'}</small></button>`;
        return `${head('Dein Turm')}${this.adviceHtml()}<h3>Überblick</h3><div class="row"><span>Etagen</span><b>${s.floors.length}</b></div><div class="row"><span>Büros vermietet</span><b>${sim.count('office', true)} von ${sim.count('office')}</b></div><div class="row"><span>Wohnungen verkauft</span><b>${sim.count('condo', true)} von ${sim.count('condo')}</b></div>${s.stars > 1 ? `<div class="row"><span>Hotelzimmer belegt</span><b>${sim.count('hotel', true)} von ${sim.count('hotel')}</b></div><div class="row"><span>Läden vermietet</span><b>${sim.count('shop', true)} von ${sim.count('shop')}</b></div>` : ''}<div class="row"><span>Stress im Schnitt</span><b class="${mood(avg)[0]}">${avg} · ${mood(avg)[1]}</b></div>
          <div class="row"><span>Ruf</span><b class="${rep > 0.7 ? 'good' : rep > 0.3 ? 'warn' : 'bad'}">${rep > 0.7 ? 'gut' : rep > 0.3 ? 'mittel' : 'schlecht'}</b></div><p class="mute">Je entspannter deine Mieter, desto schneller kommen neue.</p>
          ${s.stars < 5 ? `<h3>Für den ${s.stars + 1}. Stern</h3>${sim.starGoals().map((g) => `<div class="row"><span>${g.name}</span><b class="${g.ok ? 'good' : ''}">${g.ok ? '✓ geschafft' : g.state}</b></div>`).join('')}` : ''}
          ${s.stars > 2 ? `<h3>Betrieb</h3><div class="row"><span>Müll</span><b class="${s.trash ? 'bad' : 'good'}">${s.trash ? 'stapelt sich' : 'alles sauber'}</b></div><p class="mute">Reicht für ${sim.trashCapacity} von ${pop0(sim)} Leuten.${s.trash ? ' Müll schadet deinem Ruf.' : ''}</p><div class="row"><span>Nächster VIP</span><b>${s.vip.day <= dayOf(s.tick) ? 'heute' : `an Tag ${s.vip.day}`}</b></div>${s.vip.last ? `<p class="mute">Letzter Besuch: ${s.vip.last}</p>` : `<p class="mute">Ist er zufrieden, bekommst du ${money(VIP_REWARD)}.</p>`}` : ''}${s.finds.length ? `<h3>Schätze: ${s.finds.length} von ${FINDS.length}</h3><p>${s.finds.map((i) => FINDS[i][0]).join(', ')}</p>` : ''}${s.finale ? `<p class="good"><b>★ Turm-Legende seit Tag ${s.finale}</b></p>` : ''}<h3>Ton</h3><div class="btns" style="margin-top:0">${toggle('effects', 'Geräusche')}${toggle('ambience', 'Hintergrund')}</div>
          <h3>Spielstand</h3><p class="mute">${this.note || 'Das Spiel speichert von selbst auf diesem Gerät.'}</p><div class="btns"><button class="btn" data-a="copy">Kopieren</button><button class="btn" data-a="import">Einfügen</button></div><div class="btns"><button class="btn d" data-a="new">${this.confirm === 'new' ? 'Wirklich alles löschen?' : 'Neues Spiel'}</button></div>`;
      }
      case 'import':
        return `${head('Spielstand einfügen')}<p class="mute" id="importNote">Dein jetziger Turm wird dabei ersetzt.</p><textarea aria-label="Spielstand"></textarea><div class="btns"><button class="btn" data-a="tower">Zurück</button><button class="btn p" data-a="doImport">Laden</button></div>`;
      default: return '';
    }
  }

  /** Ratgeber: was den Turm gerade bremst, mit Sprung zur Stelle */
  private adviceHtml() {
    const go = (a: Advice) => (a.shaft ? `data-a="goto" data-v="${a.shaft}"` : a.unit ? `data-a="gotoUnit" data-v="${a.unit}"` : a.heat ? 'data-a="showHeat"' : '');
    return `<h3>Ratgeber</h3>${advise(this.h.sim).map((a) => (go(a) ? `<button class="tip" ${go(a)}><span>${a.text}</span><b>Zeigen</b></button>` : `<div class="tip"><span>${a.text}</span></div>`)).join('')}`;
  }

  private demolishBtn(extra = '') {
    return `<button class="btn d" data-a="demolish">${this.confirm === 'demolish' ? `Wirklich abreißen?${extra ? `<small>${extra}</small>` : ''}` : 'Abreißen'}</button>`;
  }

  private infoHtml(): string {
    const { sim, view } = this.h;
    const sel = view.selected;
    if (!sel) return '';
    if (sel.k === 'stairs' && sim.isEsc(sel.id)) return `${head('Rolltreppe')}<p class="mute">Schneller als eine Treppe und fast ohne Stress. Auch hier gilt: höchstens vier Etagen am Stück.</p><div class="row"><span>Unterhalt pro Quartal</span><b>${money(DEFS.escalator.upkeep!)}</b></div><div class="btns">${this.demolishBtn()}</div>`;
    if (sel.k === 'stairs') return `${head('Treppe')}<p class="mute">Leute laufen höchstens vier Etagen am Stück. Jede Etage macht sie etwas müder.</p><div class="btns">${this.demolishBtn()}</div>`;
    if (sel.k === 'shaft') {
      const e = sim.shaft(sel.id);
      if (!e) return '';
      const waiting = Object.values(e.q).reduce((a, q) => a + q.length, 0);
      const w = Math.round(sim.shaftWait(e));
      const [c, t] = w < 50 ? ['good', 'kurz'] : w < 100 ? ['warn', 'mittel'] : ['bad', 'lang'];
      const stars = sim.state.stars;
      const step = (label: string, dir: 1 | -1) => {
        const up = sim.extendCost(e.id, dir);
        const more = dir > 0 ? 'höher' : 'tiefer';
        return `<div class="row"><span>${label}<small class="mute">${up.reason ?? `1 Etage ${more}: ${up.cost ? money(up.cost) : 'gratis'}`}</small></span><span class="step"><button data-a="shrink" data-v="${dir}" ${e.hi - e.lo < 2 ? 'disabled' : ''} aria-label="${label} kürzen">−</button><b>${floorName(dir > 0 ? e.hi : e.lo)}</b><button data-a="extend" data-v="${dir}" ${up.ok ? '' : 'disabled'} aria-label="${label} verlängern">+</button>${dir > 0 ? `<button data-a="extend10" class="ten" ${up.ok ? '' : 'disabled'} aria-label="${label} um 10 Etagen verlängern">+10</button>` : ''}</span></div>`;
      };
      const modes = ['Egal', 'Unten', 'Verteilt', 'Oben'];
      const plan = ['Morgens', 'Mittags', 'Abends'].map((n, i) => `<div class="row plan"><span>${n}</span><div class="seg" role="group" aria-label="${n}">${modes.map((m, k) => `<button class="${e.plan[i] === k ? 'on' : ''}" aria-pressed="${e.plan[i] === k}" data-a="plan" data-v="${i}${k}">${m}</button>`).join('')}</div></div>`).join('');
      return `${head(`${e.express ? 'Express' : e.service ? 'Personallift' : 'Aufzug'} ${e.no}`)}${e.service ? '<p class="mute">Nur die Reinigung fährt hier mit.</p>' : ''}${e.express ? `<p class="mute">Hält hier: ${sim.stopsOf(e).map(floorName).join(', ')}</p>` : ''}<div class="row"><span>Wartezeit</span><b class="${c}">${t}</b></div><div class="row"><span>Gerade wartend</span><b>${waiting}</b></div>${step('Oben', 1)}${stars > 2 ? step('Unten', -1) : ''}<div class="row"><span>Kabinen</span><b>${e.cars.length} von ${MAX_CARS}</b></div>
        <div class="btns"><button class="btn p" data-a="car" ${e.cars.length < MAX_CARS && sim.state.cash >= CAR_COST ? '' : 'disabled'}>Kabine dazu<small>${e.cars.length >= MAX_CARS ? 'Schacht ist voll' : money(CAR_COST)}</small></button></div>${stars > 2 ? `<h3>Zeitplan: Wo warten leere Kabinen?</h3>${plan}` : ''}<div class="btns">${this.demolishBtn()}</div>`;
    }
    const u = sim.unit(sel.id);
    if (!u) return '';
    const d = DEFS[u.type];
    const title = `${d.name} · ${floorName(u.f)}`;
    const lost = sim.reachable(u.f) ? '' : ' <b class="bad">Der Raum ist gerade nicht erreichbar.</b>';
    if (u.type === 'cleaning') {
      const dirty = sim.state.units.filter((r) => r.dirty);
      const far = dirty.filter((r) => !sim.staffReachable(r.f)).length;
      return `${head(title)}<div class="row"><span>Schmutzige Zimmer im Turm</span><b class="${dirty.length ? 'warn' : 'good'}">${dirty.length}</b></div><div class="row"><span>Unterhalt pro Quartal</span><b>${money(d.upkeep!)}</b></div><p class="mute">Drei Leute putzen tagsüber, zusammen etwa 20 Zimmer.${far ? ` <b class="bad">${far} Zimmer erreichen sie nicht.</b>` : ''}${lost}</p><div class="btns">${this.demolishBtn()}</div>`;
    }
    if (u.type === 'security') return `${head(title)}<p class="mute">Schützt die Etagen ${Math.max(0, u.f - GUARD_RANGE)} bis ${u.f + GUARD_RANGE} vor Dieben.</p><div class="row"><span>Unterhalt pro Quartal</span><b>${money(d.upkeep!)}</b></div><div class="btns">${this.demolishBtn()}</div>`;
    if (sim.isBurning(u.id)) {
      const { fire } = sim.state;
      return `${head(title)}<p class="bad"><b>Hier brennt es!</b></p><p class="mute">${fire!.help ? 'Die Feuerwehr ist unterwegs.' : sim.guarded(u.f) ? 'Der Sicherheitsdienst löscht gerade.' : 'Kein Sicherheitsdienst in der Nähe.'}</p>${fire!.help ? '' : `<div class="btns"><button class="btn p" data-a="brigade" ${sim.state.cash < FIRE_COST ? 'disabled' : ''}>Feuerwehr rufen<small>${money(FIRE_COST)}</small></button></div>`}`;
    }
    const upkeep = `<div class="row"><span>Unterhalt pro Quartal</span><b>${money(d.upkeep ?? 0)}</b></div>`;
    const end = `<div class="btns">${this.demolishBtn()}</div>`;
    if (u.type === 'clinic') return `${head(title)}<div class="row"><span>Patienten heute</span><b>${u.guests}</b></div><div class="row"><span>Patienten gestern</span><b>${u.guestsYesterday}</b></div>${upkeep}<p class="mute">Wer im Büro krank wird, kommt hierher. Ohne Klinik gibt das viel Stress.${lost}</p>${end}`;
    if (u.type === 'parking') return `${head(title)}<div class="row"><span>Büros mit Parkplatz</span><b>${sim.parkingUsed(u)} von ${PARKING_OFFICES}</b></div>${upkeep}<p class="mute">Diese Büros zahlen 25 % mehr Miete, und ihre Leute kommen hier unten an.${lost}</p>${end}`;
    if (u.type === 'recycling') return `${head(title)}<div class="row"><span>Leute im Turm</span><b>${sim.population}</b></div><div class="row"><span>Recycling reicht für</span><b class="${sim.population > sim.trashCapacity ? 'bad' : 'good'}">${sim.trashCapacity}</b></div>${upkeep}<p class="mute">Jede Anlage schafft den Müll von ${TRASH_PER_PLANT} Leuten.${lost}</p>${end}`;
    if (u.type === 'metro') return `${head(title)}<p class="mute">Läden, Imbisse, Restaurants und Kinos bekommen 60 % mehr Gäste. Viele Leute kommen jetzt hier unten an, also brauchen sie dort mehrere Aufzüge. Ist die Schlange zu lang, nehmen sie die Lobby.${lost}</p>${upkeep}${end}`;
    if (u.type === 'skylobby') return `${head(title)}<p class="mute">Expressaufzüge halten hier. Baue von hier aus einen normalen Aufzug weiter nach oben. Das Warten stört hier nur halb so sehr.${lost}</p><div class="row"><span>Express hält hier</span><b>${sim.state.shafts.some((e) => e.express && sim.stopsOf(e).includes(u.f)) ? 'ja' : '<span class="warn">noch keiner</span>'}</b></div>${end}`;
    if (u.type === 'observatory') return `${head(title)}${sim.state.finale ? `<p class="good"><b>Feierlich eröffnet an Tag ${sim.state.finale}.</b></p>` : `<p>${sim.galaToday ? '<b>Heute ist die große Eröffnung!</b>' : 'Am nächsten Wochenende ist die große Eröffnung.'} Von 60 Ehrengästen müssen ${GALA_NEED} bis 18 Uhr hier oben sein.${lost}</p>`}<div class="row"><span>Gäste heute</span><b>${u.guests}</b></div><div class="row"><span>Gäste gestern</span><b>${u.guestsYesterday}</b></div>${end}`;
    if (u.type === 'cinema' || u.type === 'party') {
      const pay = u.type === 'party' && !u.guests ? 0 : sim.takings(u.type, u.guests);
      const pull = Math.round(sim.filmAppeal(u) * 100);
      const film = u.type === 'cinema' ? `<div class="row"><span>Film</span><b>${u.hit ? 'Blockbuster' : 'Klassiker'}, ${u.film ? `${u.film} ${u.film === 1 ? 'Tag' : 'Tage'} alt` : 'ganz neu'}</b></div><div class="row"><span>Interesse</span><b class="${pull > 65 ? 'good' : pull > 35 ? 'warn' : 'bad'}">${pull} %</b></div><div class="btns"><button class="btn" data-a="film" data-v="classic" ${sim.state.cash < FILM_COST.classic ? 'disabled' : ''}>Neuer Klassiker<small>${money(FILM_COST.classic)}</small></button><button class="btn p" data-a="film" data-v="hit" ${sim.state.cash < FILM_COST.hit ? 'disabled' : ''}>Blockbuster<small>${money(FILM_COST.hit)}</small></button></div>` : '<p class="mute">Meist wird von 13 bis 17 Uhr gefeiert. Alle Gäste kommen und gehen gleichzeitig.</p>';
      return `${head(title)}<div class="row"><span>Gäste heute</span><b>${u.guests}</b></div><div class="row"><span>Gäste gestern</span><b>${u.guestsYesterday}</b></div><div class="row"><span>Ergebnis bisher heute</span><b class="${pay < 0 ? 'bad' : 'good'}">${money(pay)}</b></div>${film}${lost ? `<p>${lost}</p>` : ''}${end}`;
    }
    if (u.type === 'food' || u.type === 'restaurant') {
      return `${head(title)}<div class="row"><span>Gäste heute</span><b>${u.guests}</b></div><div class="row"><span>Gäste gestern</span><b>${u.guestsYesterday}</b></div><div class="row"><span>Ergebnis bisher heute</span><b class="${sim.takings(u.type, u.guests) < 0 ? 'bad' : 'good'}">${money(sim.takings(u.type, u.guests))}</b></div><p class="mute">Ab ${u.type === 'food' ? 14 : 18} Gästen am Tag gibt es Gewinn. ${u.type === 'food' ? 'Offen von 7 bis 23 Uhr.' : 'Offen am Abend.'}${lost}</p><div class="btns">${this.demolishBtn()}</div>`;
    }
    if (u.type === 'shop') {
      const need = SHOP_MIN[u.tier];
      const poor = u.rented && u.bad > 0;
      return `${head(title)}${u.rented ? `<div class="row"><span>Kunden heute</span><b>${u.guests}</b></div><div class="row"><span>Kunden gestern</span><b>${u.guestsYesterday}</b></div>${poor ? '<p class="bad"><b>Zu wenig Kunden. Bleibt es so, gibt der Laden auf.</b></p>' : ''}` : `<p>Noch frei. Ein Händler schaut tagsüber vorbei.${lost}</p>`}${this.tierHtml(u, 'Miete pro Quartal', need ? `Bei dieser Miete braucht der Laden ${need} Kunden am Tag.` : 'Bei dieser Miete bleibt der Laden immer.')}<div class="btns">${this.demolishBtn()}</div>`;
    }
    const office = u.type === 'office';
    const hotel = u.type === 'hotel';
    let state: string;
    if (hotel && !u.rented) {
      state = u.dirty
        ? `<p class="warn"><b>Muss gereinigt werden.</b> ${sim.staffReachable(u.f) ? 'Die Reinigung kommt tagsüber.' : sim.count('cleaning') ? '<b class="bad">Die Reinigung findet keinen Weg hierher.</b>' : 'Baue dafür eine Reinigung.'}</p>`
        : `<p>Sauber und frei. Gäste kommen am Nachmittag.${lost}</p>`;
      const n = sim.unitNoise(u);
      if (n.from) state += `<p class="warn">Laut: ${DEFS[n.from.type].name} nebenan</p>`;
    } else if (!u.rented) {
      state = sim.reachable(u.f)
        ? `<p>${office ? 'Noch frei. Mieter schauen tagsüber vorbei.' : 'Steht zum Verkauf.'} ${u.tier === 3 ? 'Der hohe Preis schreckt viele ab.' : ''} ${sim.reputation < 0.4 ? '<b class="bad">Der Stress im Turm schreckt neue Mieter ab.</b>' : ''}</p>`
        : '<p class="bad"><b>Nicht erreichbar.</b> Verbinde die Etage mit Treppe oder Aufzug.</p>';
    } else {
      const v = sim.unitStress(u);
      const [c, t] = mood(v);
      const here = sim.state.people.filter((p) => p.at === u.id && p.st === 'in').length;
      const cause = sim.unitCause(u);
      const sh = cause?.kind === 'elevator' && cause.shaft ? sim.shaft(cause.shaft) : undefined;
      const why = !cause || v < 40 ? '' : cause.kind === 'noise' ? `Hauptgrund: Lärm vom Nachbarn (${DEFS[sim.unitNoise(u).from!.type].name})` : cause.kind === 'sick' ? 'Hauptgrund: Jemand war krank, und es gab keine Klinik' : cause.kind === 'noroute' ? 'Hauptgrund: kein Weg gefunden' : cause.kind === 'stairs' ? 'Hauptgrund: zu viele Treppen' : sh ? `Hauptgrund: lange Fahrt mit Aufzug ${sh.no}` : '';
      state = `<div class="row"><span>Stress</span><b class="${c}">${v} · ${t}</b></div><div class="gauge"><i style="background:#4fcf8f;flex:${STRESS_TENSE}"></i><i style="background:#ffab5e;flex:${STRESS_HIGH - STRESS_TENSE}"></i><i style="background:#f0384e;flex:80"></i><u style="left:${Math.min(100, v / 2)}%"></u></div>
        ${why ? `<p class="mute">${why}</p>` : ''}${u.bad ? '<p class="bad"><b>Bleibt es so, zieht der Mieter aus.</b></p>' : ''}<div class="row"><span>${office ? 'Leute im Büro' : hotel ? 'Gäste im Zimmer' : 'Zu Hause'}</span><b>${here} von ${d.people}</b></div>${sh ? `<div class="btns" style="margin:4px 0 14px"><button class="btn p" data-a="goto" data-v="${sh.id}">Aufzug ${sh.no} ansehen</button></div>` : ''}`;
    }
    const locked = u.type === 'condo' && u.rented;
    const tiers = locked
      ? `<div class="row"><span>Verkauft für</span><b class="good">${money(u.paid)}</b></div>`
      : this.tierHtml(u, office ? 'Miete pro Quartal' : hotel ? 'Preis pro Nacht' : u.used ? 'Kaufpreis (gebraucht: halb)' : 'Kaufpreis', 'Günstiger heißt: schneller vermietet und weniger Stress.');
    const lot = office && u.rented ? sim.parkingOf(u) : undefined;
    return `${head(title)}${state}${tiers}${lot ? `<p class="mute">Mit Parkplatz in ${floorName(lot.f)} zahlt dieses Büro <b class="good">${money(sim.rentOf(u))}</b>.</p>` : ''}<div class="btns">${this.demolishBtn(locked ? `Du zahlst ${money(sim.refund(u))} zurück` : '')}</div>`;
  }

  private tierHtml(u: Unit, label: string, hint: string) {
    const ps = DEFS[u.type].prices!;
    return `<div class="row" style="margin-bottom:6px"><span>${label}</span><b class="good">${money(ps[u.tier])}</b></div><div class="seg" role="group" aria-label="Preis">${ps.map((p, i) => `<button class="${i === u.tier ? 'on' : ''}" aria-pressed="${i === u.tier}" data-a="tier" data-v="${i}">${p / 1000}k</button>`).join('')}</div><p class="mute">${hint}</p>`;
  }

  private moneyHtml(): string {
    const { sim } = this.h;
    const s = sim.state;
    const left = 3 - ((dayOf(s.tick) - 1) % 3);
    const names: [keyof Ledger, string][] = [['rent', 'Büromieten'], ['sales', 'Wohnungen'], ['food', s.stars > 1 ? 'Imbisse, Restaurants' : 'Imbisse'], ['hotel', 'Hotel'], ['shops', 'Läden'], ['fun', 'Kino, Partysaal'], ['rewards', 'Aufträge'], ['upkeep', 'Unterhalt'], ['loss', 'Diebstahl'], ['build', 'Bauen']];
    const list = (l: Ledger) => names.filter(([k]) => (k !== 'fun' || s.stars > 2) && (s.stars > 1 || !['hotel', 'shops', 'loss'].includes(k))).map(([k, n]) => `<div class="row"><span>${n}</span><b class="${l[k] < 0 ? 'bad' : ''}">${money(l[k])}</b></div>`).join('') + `<div class="row total"><b>Summe</b><b class="${Object.values(l).reduce((a, b) => a + b, 0) < 0 ? 'bad' : 'good'}">${money(Object.values(l).reduce((a, b) => a + b, 0))}</b></div>`;
    return `${head('Finanzen')}${s.cash < 0 ? '<p class="bad"><b>Du bist im Minus.</b> Bauen geht erst wieder mit Guthaben. Mieten und Imbisse bringen neues Geld.</p>' : ''}
      <p class="mute">Nächste Abrechnung ${left === 1 ? 'morgen früh' : `in ${left} Tagen`}: Miete ${money(sim.expectedRent)}, Unterhalt ${money(-sim.upkeep)}</p>
      <h3>Dieses Quartal (${quarterOf(s.tick)})</h3>${list(s.ledger)}${s.lastLedger ? `<h3>Letztes Quartal</h3>${list(s.lastLedger)}` : ''}${s.history.length > 1 ? `<h3>Verlauf</h3><table><thead><tr><th>Quartal</th><th>Betrieb</th><th>Bauen</th></tr></thead><tbody>${s.history.map((h) => `<tr><td>${h.q}</td><td class="${h.run < 0 ? 'bad' : 'good'}">${money(h.run)}</td><td>${money(h.build)}</td></tr>`).join('')}</tbody></table>` : ''}`;
  }
}

const pop0 = (s: Sim) => s.population;

function mood(v: number): [string, string] {
  return v < STRESS_TENSE ? ['good', 'entspannt'] : v < STRESS_HIGH ? ['warn', 'angespannt'] : v < STRESS_LEAVE ? ['bad', 'gestresst'] : ['bad', 'zieht bald aus'];
}
