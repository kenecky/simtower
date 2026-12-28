import { clockText, dayOf, isWeekend, quarterOf } from '../sim/clock';
import { CAR_COST, DEFS, FOOD_PER_GUEST, MAX_CARS, STAR2_POPULATION, STRESS_HIGH, STRESS_LEAVE, STRESS_TENSE, type BuildType } from '../sim/config';
import { missionView } from '../sim/missions';
import type { Ledger, SimEvent, Unit } from '../sim/types';
import type { Sim } from '../sim/sim';
import type { View } from '../render/view';
import type { Sound } from '../audio/audio';
import { icon } from './icons';
import { SheetMotion } from './sheet';
import { nearestSpot } from './place';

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
const SPEEDS = [0, 1, 2, 4];
const close = `<button class="x" data-a="close" aria-label="Schließen">${icon.close}</button>`;
const head = (t: string) => `<div class="head"><h2>${t}</h2>${close}</div>`;

export class UI {
  sheet: Sheet = 'none';
  private el: Record<'top' | 'chips' | 'nav' | 'sheet' | 'modal', HTMLElement>;
  private box: HTMLElement;
  private motion: SheetMotion;
  private shown: Sheet = 'none';
  private html = new Map<string, string>();
  private alert: { html: string; until: number; f?: number; x?: number; shaft?: number; unit?: number } | null = null;
  private queue: string[] = [];
  private confirm = '';
  private note = '';
  private pressed = false;

  constructor(private h: Host, root: HTMLElement) {
    root.innerHTML = '<button id="top" data-a="tower" aria-label="Turm und Einstellungen"></button><div id="chips" aria-live="polite"></div><nav id="nav"></nav><section id="box" class="sheet" hidden><div class="grab"></div><div id="sheet"></div></section><div id="modal" hidden></div>';
    const q = (id: string) => root.querySelector<HTMLElement>(`#${id}`)!;
    this.el = { top: q('top'), chips: q('chips'), nav: q('nav'), sheet: q('sheet'), modal: q('modal') };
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
    if (!['place', 'car', 'extend', 'demolish'].includes(a)) this.h.sound.play('tap');
    switch (a) {
      case 'close': this.open('none'); break;
      case 'modal': this.queue.shift(); break;
      case 'nav': this.open(this.sheet === v ? 'none' : (v as Sheet)); break;
      case 'tower': this.open(this.sheet === 'tower' ? 'none' : 'tower'); break;
      case 'speed': this.h.setSpeed(SPEEDS[(SPEEDS.indexOf(this.h.speed) + 1) % SPEEDS.length]); break;
      case 'pick': this.startPlacing(v as BuildType); break;
      case 'place': this.place(); break;
      case 'tier': if (sel) sim.setTier(sel.id, Number(v)); break;
      case 'car': if (sel && sim.addCar(sel.id)) { this.h.sound.play('car'); navigator.vibrate?.(15); } break;
      case 'extend': if (sel && sim.extend(sel.id, 1)) { this.h.sound.play('extend'); navigator.vibrate?.(15); } break;
      case 'goto': this.showShaft(Number(v)); break;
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

  open(s: Sheet) {
    const { view } = this.h;
    const fresh = s !== this.sheet;
    this.sheet = s;
    if (s !== 'place') view.ghost = null;
    if (s !== 'info') view.selected = null;
    this.render(true);
    if (fresh) this.el.sheet.scrollTop = 0;
  }
  private startPlacing(t: BuildType) {
    const { sim, view } = this.h;
    this.open('place');
    const f = Math.floor(-view.cam.y / 24);
    this.setGhost(nearestSpot(sim, t, t === 'stairs' ? 0 : Math.max(1, f), view.cam.x / 8));
  }
  private setGhost(g: View['ghost']) {
    const { view } = this.h;
    view.ghost = g;
    this.render(true);
    if (g) view.flyTo(g.type === 'elevator' ? Math.min(g.check.hi / 2, 3) : g.f, g.x + DEFS[g.type].w / 2, Math.max(2, Math.min(2.6, view.cam.z)));
  }
  private place() {
    const { sim, view } = this.h;
    const g = view.ghost;
    if (!g) return;
    const id = sim.build(g.type, g.f, g.x);
    if (!id) return;
    this.h.sound.play(g.type);
    navigator.vibrate?.(20);
    if (g.type === 'elevator') { this.showShaft(id); return; }
    // Direkt weiterbauen: nächster freier Platz daneben
    this.setGhost(nearestSpot(sim, g.type, g.type === 'stairs' ? g.f + 1 : g.f, g.x + DEFS[g.type].w * 1.5));
  }
  private showShaft(id: number, f = 1) {
    const e = this.h.sim.shaft(id);
    if (!e) return;
    this.open('info');
    this.h.view.selected = { k: 'shaft', id };
    this.render(true);
    this.h.view.flyTo(f, e.x + 1.5);
  }
  private showUnit(u: Unit) {
    this.open('info');
    this.h.view.selected = { k: 'unit', id: u.id };
    this.render(true);
    this.h.view.flyTo(u.f, u.x + u.w / 2);
  }
  tapWorld(sx: number, sy: number) {
    const { sim, view } = this.h;
    const p = view.pick(sx, sy);
    if (!p) { this.open('none'); return; }
    if (p.k === 'unit') this.showUnit(sim.unit(p.id)!);
    else if (p.k === 'shaft') this.showShaft(p.id, view.tileAt(sx, sy).f);
    else { this.open('info'); view.selected = p; this.render(true); }
  }

  welcome() {
    this.queue.push(`<h2>Willkommen in deinem Turm</h2><p class="mute">Baue nach oben, halte die Leute bei Laune und erreiche 300 Bewohner.</p>
      <ul><li>${icon.build}<span>Unter <b>Bauen</b> suchst du etwas aus und ziehst es an seinen Platz.</span></li>
      <li>${icon.elevator}<span>Lange Wege und volle Aufzüge machen <b>Stress</b>. Wer zu viel davon hat, zieht aus.</span></li>
      <li>${icon.mission}<span>Dein <b>Auftrag</b> steht oben und zeigt dir den nächsten Schritt.</span></li></ul>
      <div class="btns"><button class="btn p" data-a="modal">Los geht’s</button></div>`);
  }

  // ───────────── Ereignisse

  onEvent(e: SimEvent) {
    const { view, sound } = this.h;
    const say = (tone: string, sign: string, html: string, ms: number, at: Partial<NonNullable<UI['alert']>> = {}) => {
      this.alert = { html: `<span class="dot ${tone}">${sign}</span><span>${html}</span>`, until: performance.now() + ms, ...at };
    };
    if (e.k === 'money') { view.pop(e.amount, e.f, e.x); if (e.amount > 0) sound.play('coin', 0.5); }
    if (e.k === 'movein') sound.play('movein', 1);
    if (e.k === 'alert') sound.play('alert', 3);
    if (e.k === 'mission' || e.k === 'quarter' || e.k === 'star') sound.play(e.k);
    if (e.k === 'alert') say(e.tone, '!', esc(e.text), 7000, e);
    if (e.k === 'mission') say('good', '✓', `<b>Geschafft:</b> ${esc(e.text)} <b class="good">+${money(e.reward)}</b>`, 5000);
    if (e.k === 'quarter') {
      const sum = Object.values(e.ledger).reduce((a, b) => a + b, 0) - e.ledger.build;
      say('info', 'i', `<b>Quartal vorbei:</b> ${sum < 0 ? 'Verlust' : 'Gewinn'} ohne Bauten ${money(sum)}`, 5000);
    }
    if (e.k === 'star') {
      this.queue.push(`<div class="stars" aria-hidden="true">★★</div><h2>Dein Turm hat 2 Sterne!</h2><p>${STAR2_POPULATION} Leute nennen ihn ihr Zuhause oder ihren Arbeitsplatz. Damit hast du das Ziel dieser Version erreicht.</p><p class="mute">Du kannst weiterbauen. Es warten weitere Aufträge.</p><div class="btns"><button class="btn p" data-a="modal">Weiterbauen</button></div>`);
    }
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
    const goal = s.stars === 1 ? STAR2_POPULATION : 0;
    this.put('top', `<span class="cash ${s.cash < 0 ? 'bad' : 'good'}">${money(s.cash)}</span><span class="r stars" aria-label="${s.stars} von 5 Sternen">${'★'.repeat(s.stars)}<i>${'★'.repeat(5 - s.stars)}</i></span>
      <span class="mute">${pop}${goal ? ` / ${goal}` : ''} Bewohner</span><span class="r mute">Tag ${dayOf(s.tick)}${isWeekend(s.tick) ? ' (Wochenende)' : ''} · ${clockText(s.tick)}</span>
      ${goal ? `<div class="bar"><i style="width:${Math.min(100, Math.round((pop / goal) * 100))}%"></i></div>` : ''}`);

    const m = missionView(sim);
    if (this.alert && performance.now() > this.alert.until) this.alert = null;
    const quiet = this.sheet === 'place' || this.sheet === 'none';
    this.put('chips', quiet ? `<button class="chip" data-a="nav" data-v="mission">${icon.mission}<span>${m.title}</span><span class="n">${m.value} / ${m.goal}</span></button>${this.alert ? `<button class="chip" data-a="alert">${this.alert.html}</button>` : ''}` : '');

    const sp = { 0: icon.pause, 1: icon.s1, 2: icon.s2, 4: icon.s4 }[speed]!;
    this.put('nav', `<button class="main" data-a="nav" data-v="build">${icon.build}Bauen</button><button data-a="nav" data-v="mission">${icon.mission}Auftrag</button><button data-a="nav" data-v="money">${icon.money}Finanzen</button><button class="${speed ? '' : 'paused'}" data-a="speed">${sp}${speed ? `Tempo ${speed}×` : 'Pause'}</button>`);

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
  }
  /** Während das Menü dem Finger folgt, bekommt es den Vorrang vor der Spielgrafik. */
  get dragging() { return this.motion.dragging; }
  get blocking() { return this.queue.length > 0; }

  private sheetHtml(): string {
    const { sim, view } = this.h;
    const s = sim.state;
    switch (this.sheet) {
      case 'build': {
        const item = (t: BuildType) => `<button class="item ${s.cash < DEFS[t].cost ? 'low' : ''}" data-a="pick" data-v="${t}">${icon[t]}${DEFS[t].name}<small>${money(DEFS[t].cost)}</small></button>`;
        return `${head('Bauen')}<h3>Räume</h3><div class="items">${(['office', 'condo', 'food'] as const).map(item).join('')}</div><h3>Verkehr und Lobby</h3><div class="items">${(['stairs', 'elevator', 'lobby'] as const).map(item).join('')}</div>`;
      }
      case 'place': {
        const g = view.ghost;
        if (!g) return '';
        const d = DEFS[g.type];
        return `<div class="row" style="margin-top:0"><b>${d.name}${g.f && g.type !== 'elevator' ? ` · Etage ${g.f}` : ''}</b><span class="mute">${d.info}</span></div>
          <p class="${g.check.ok ? 'mute' : 'bad'}">${g.check.ok ? 'Ziehe es an den gewünschten Platz.' : esc(g.check.reason ?? '')}</p>
          <div class="btns"><button class="btn" data-a="close">Fertig</button><button class="btn p" data-a="place" ${g.check.ok ? '' : 'disabled'}>Bauen<small>${money(g.check.cost)}</small></button></div>`;
      }
      case 'info': return this.infoHtml();
      case 'mission': {
        const m = missionView(sim);
        return `${head(`Auftrag ${m.no}`)}<p style="font-size:18px"><b>${m.title}</b></p><p class="mute">${m.hint}</p><div class="bar" style="margin:14px 0 8px"><i style="width:${(m.value / m.goal) * 100}%"></i></div><div class="row"><span class="mute">${m.value} von ${m.goal}</span><b class="good">+${money(m.reward)}</b></div>`;
      }
      case 'money': return this.moneyHtml();
      case 'tower': {
        const avg = Math.round(sim.avgStress);
        const rep = sim.reputation;
        const { sound } = this.h;
        const toggle = (k: 'effects' | 'ambience', n: string) => `<button class="btn" data-a="sound" data-v="${k}" aria-pressed="${sound[k]}">${n}<small>${sound[k] ? 'an' : 'aus'}</small></button>`;
        return `${head('Dein Turm')}<div class="row"><span>Etagen</span><b>${s.floors.length}</b></div><div class="row"><span>Büros vermietet</span><b>${sim.count('office', true)} von ${sim.count('office')}</b></div><div class="row"><span>Wohnungen verkauft</span><b>${sim.count('condo', true)} von ${sim.count('condo')}</b></div><div class="row"><span>Stress im Schnitt</span><b class="${mood(avg)[0]}">${avg} · ${mood(avg)[1]}</b></div>
          <div class="row"><span>Ruf</span><b class="${rep > 0.7 ? 'good' : rep > 0.3 ? 'warn' : 'bad'}">${rep > 0.7 ? 'gut' : rep > 0.3 ? 'mittel' : 'schlecht'}</b></div><p class="mute">Je entspannter deine Mieter, desto schneller kommen neue.</p>
          <h3>Ton</h3><div class="btns" style="margin-top:0">${toggle('effects', 'Geräusche')}${toggle('ambience', 'Hintergrund')}</div>
          <h3>Spielstand</h3><p class="mute">${this.note || 'Das Spiel speichert von selbst auf diesem Gerät.'}</p><div class="btns"><button class="btn" data-a="copy">Kopieren</button><button class="btn" data-a="import">Einfügen</button></div><div class="btns"><button class="btn d" data-a="new">${this.confirm === 'new' ? 'Wirklich alles löschen?' : 'Neues Spiel'}</button></div>`;
      }
      case 'import':
        return `${head('Spielstand einfügen')}<p class="mute" id="importNote">Dein jetziger Turm wird dabei ersetzt.</p><textarea aria-label="Spielstand"></textarea><div class="btns"><button class="btn" data-a="tower">Zurück</button><button class="btn p" data-a="doImport">Laden</button></div>`;
      default: return '';
    }
  }

  private demolishBtn(extra = '') {
    return `<button class="btn d" data-a="demolish">${this.confirm === 'demolish' ? `Wirklich abreißen?${extra ? `<small>${extra}</small>` : ''}` : 'Abreißen'}</button>`;
  }

  private infoHtml(): string {
    const { sim, view } = this.h;
    const sel = view.selected;
    if (!sel) return '';
    if (sel.k === 'stairs') return `${head('Treppe')}<p class="mute">Leute laufen höchstens vier Etagen am Stück. Jede Etage macht sie etwas müder.</p><div class="btns">${this.demolishBtn()}</div>`;
    if (sel.k === 'shaft') {
      const e = sim.shaft(sel.id);
      if (!e) return '';
      const waiting = Object.values(e.q).reduce((a, q) => a + q.length, 0);
      const w = Math.round(sim.shaftWait(e));
      const [c, t] = w < 50 ? ['good', 'kurz'] : w < 100 ? ['warn', 'mittel'] : ['bad', 'lang'];
      const up = sim.extendCost(e.id, 1);
      return `${head(`Aufzug ${e.no}`)}<div class="row"><span>Etagen</span><b>Lobby bis ${e.hi}</b></div><div class="row"><span>Wartezeit</span><b class="${c}">${t}</b></div><div class="row"><span>Gerade wartend</span><b>${waiting}</b></div><div class="row"><span>Kabinen</span><b>${e.cars.length} von ${MAX_CARS}</b></div>
        <div class="btns"><button class="btn" data-a="extend" ${up.ok ? '' : 'disabled'}>Etage höher<small>${up.reason ?? money(up.cost)}</small></button><button class="btn p" data-a="car" ${e.cars.length < MAX_CARS && sim.state.cash >= CAR_COST ? '' : 'disabled'}>Kabine dazu<small>${e.cars.length >= MAX_CARS ? 'Schacht ist voll' : money(CAR_COST)}</small></button></div><div class="btns">${this.demolishBtn()}</div>`;
    }
    const u = sim.unit(sel.id);
    if (!u) return '';
    const d = DEFS[u.type];
    const title = `${d.name} · Etage ${u.f}`;
    if (u.type === 'food') {
      return `${head(title)}<div class="row"><span>Gäste heute</span><b>${u.guests}</b></div><div class="row"><span>Gäste gestern</span><b>${u.guestsYesterday}</b></div><p class="mute">Ab ${Math.ceil(3000 / FOOD_PER_GUEST)} Gästen am Tag macht der Imbiss Gewinn.${sim.reachable(u.f) ? '' : ' <b class="bad">Er ist gerade nicht erreichbar.</b>'}</p><div class="btns">${this.demolishBtn()}</div>`;
    }
    const office = u.type === 'office';
    let state: string;
    if (!u.rented) {
      state = sim.reachable(u.f)
        ? `<p>${office ? 'Noch frei. Mieter schauen tagsüber vorbei.' : 'Steht zum Verkauf.'} ${u.tier === 3 ? 'Der hohe Preis schreckt viele ab.' : ''} ${sim.reputation < 0.4 ? '<b class="bad">Der Stress im Turm schreckt neue Mieter ab.</b>' : ''}</p>`
        : '<p class="bad"><b>Nicht erreichbar.</b> Verbinde die Etage mit Treppe oder Aufzug.</p>';
    } else {
      const v = sim.unitStress(u);
      const [c, t] = mood(v);
      const here = sim.state.people.filter((p) => p.at === u.id && p.st === 'in').length;
      const cause = sim.unitCause(u);
      const sh = cause?.kind === 'elevator' && cause.shaft ? sim.shaft(cause.shaft) : undefined;
      const why = !cause || v < 40 ? '' : cause.kind === 'noroute' ? 'Hauptgrund: kein Weg gefunden' : cause.kind === 'stairs' ? 'Hauptgrund: zu viele Treppen' : sh ? `Hauptgrund: lange Fahrt mit Aufzug ${sh.no}` : '';
      state = `<div class="row"><span>Stress</span><b class="${c}">${v} · ${t}</b></div><div class="gauge"><i style="background:#4fcf8f;flex:${STRESS_TENSE}"></i><i style="background:#ffab5e;flex:${STRESS_HIGH - STRESS_TENSE}"></i><i style="background:#f0384e;flex:80"></i><u style="left:${Math.min(100, v / 2)}%"></u></div>
        ${why ? `<p class="mute">${why}</p>` : ''}${u.bad ? '<p class="bad"><b>Bleibt es so, zieht der Mieter aus.</b></p>' : ''}<div class="row"><span>${office ? 'Leute im Büro' : 'Zu Hause'}</span><b>${here} von ${d.people}</b></div>${sh ? `<div class="btns" style="margin:4px 0 14px"><button class="btn p" data-a="goto" data-v="${sh.id}">Aufzug ${sh.no} ansehen</button></div>` : ''}`;
    }
    const locked = !office && u.rented;
    const tiers = locked
      ? `<div class="row"><span>Verkauft für</span><b class="good">${money(u.paid)}</b></div>`
      : `<div class="row" style="margin-bottom:6px"><span>${office ? 'Miete pro Quartal' : u.used ? 'Kaufpreis (gebraucht: halb)' : 'Kaufpreis'}</span><b class="good">${money(d.prices![u.tier])}</b></div><div class="seg" role="group" aria-label="Preis">${d.prices!.map((p, i) => `<button class="${i === u.tier ? 'on' : ''}" aria-pressed="${i === u.tier}" data-a="tier" data-v="${i}">${p / 1000}k</button>`).join('')}</div><p class="mute">Günstiger heißt: schneller vermietet und weniger Stress.</p>`;
    return `${head(title)}${state}${tiers}<div class="btns">${this.demolishBtn(locked ? `Du zahlst ${money(sim.refund(u))} zurück` : '')}</div>`;
  }

  private moneyHtml(): string {
    const { sim } = this.h;
    const s = sim.state;
    const left = 3 - ((dayOf(s.tick) - 1) % 3);
    const names: [keyof Ledger, string][] = [['rent', 'Büromieten'], ['sales', 'Wohnungen'], ['food', 'Imbisse'], ['rewards', 'Aufträge'], ['upkeep', 'Aufzug-Unterhalt'], ['build', 'Bauen']];
    const list = (l: Ledger) => names.map(([k, n]) => `<div class="row"><span>${n}</span><b class="${l[k] < 0 ? 'bad' : ''}">${money(l[k])}</b></div>`).join('') + `<div class="row total"><b>Summe</b><b class="${Object.values(l).reduce((a, b) => a + b, 0) < 0 ? 'bad' : 'good'}">${money(Object.values(l).reduce((a, b) => a + b, 0))}</b></div>`;
    return `${head('Finanzen')}${s.cash < 0 ? '<p class="bad"><b>Du bist im Minus.</b> Bauen geht erst wieder mit Guthaben. Mieten und Imbisse bringen neues Geld.</p>' : ''}
      <p class="mute">Nächste Abrechnung ${left === 1 ? 'morgen früh' : `in ${left} Tagen`}: Miete ${money(sim.expectedRent)}, Unterhalt ${money(-sim.upkeep)}</p>
      <h3>Dieses Quartal (${quarterOf(s.tick)})</h3>${list(s.ledger)}${s.lastLedger ? `<h3>Letztes Quartal</h3>${list(s.lastLedger)}` : ''}`;
  }
}

function mood(v: number): [string, string] {
  return v < STRESS_TENSE ? ['good', 'entspannt'] : v < STRESS_HIGH ? ['warn', 'angespannt'] : v < STRESS_LEAVE ? ['bad', 'gestresst'] : ['bad', 'zieht bald aus'];
}
