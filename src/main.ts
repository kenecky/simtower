import '@fontsource/outfit/latin-400.css';
import '@fontsource/outfit/latin-600.css';
import '@fontsource/silkscreen/latin-400.css';
import './ui/style.css';
import { Sim } from './sim/sim';
import type { GameState } from './sim/types';
import { View } from './render/view';
import { load, parseSave, save } from './save';
import { Sound } from './audio/audio';
import { UI, type Host } from './ui/ui';
import { bindInput } from './ui/input';

/** Tempo bei 1×. Ein Spieltag dauert damit gut zwei Minuten. */
const TICKS_PER_SECOND = 20;

interface Hot { ready?(f: (d: { save?: string }) => void): void; snapshot?(f: () => unknown): void }

async function start(restored?: GameState | null) {
  const saved = restored ?? load();
  await Promise.all([document.fonts.load('8px Silkscreen'), document.fonts.load('16px Outfit')]).catch(() => {});
  const fresh = () => new Sim(undefined, Math.floor(Math.random() * 1e9));
  let sim = saved ? new Sim(saved) : fresh();
  const world = document.getElementById('world')!;
  const view = new View(sim);
  await view.init(world);

  const swap = (next: Sim) => {
    sim = next;
    host.sim = next;
    view.setSim(next);
    save(next);
  };
  const host: Host = {
    sim, view, speed: 1, sound: new Sound(),
    setSpeed(n) { host.speed = n; },
    newGame() { swap(fresh()); view.home(); ui.welcome(); },
    importSave(text) { const s = parseSave(text); if (s) swap(new Sim(s)); return !!s; },
  };
  const ui = new UI(host, document.getElementById('ui')!);
  bindInput(view.app.canvas, view, ui, () => sim);
  view.home();
  if (!saved) ui.welcome();
  if (sim.upgraded) ui.news();
  ui.render(true);

  let owed = 0;
  let sinceUi = 0;
  let sinceSave = 0;
  view.app.ticker.add((t) => {
    const ms = Math.min(t.elapsedMS, 100);
    t.maxFPS = ui.dragging ? 30 : 0;
    if (host.speed && !ui.blocking) {
      owed = Math.min(owed + (ms / 1000) * TICKS_PER_SECOND * host.speed, 16);
      while (owed >= 1) { sim.tick(); owed--; }
    }
    for (const e of sim.events) ui.onEvent(e);
    sim.events = [];
    if ((sinceUi += ms) > 250) {
      sinceUi = 0;
      if (view.ghost) view.ghost.check = sim.check(view.ghost.type, view.ghost.f, view.ghost.x);
      ui.render();
      const { busy, ding } = view.listen();
      host.sound.scene(view.night, busy, !host.speed || ui.blocking);
      const { bomb, fire } = sim.state;
      const u = bomb && sim.unit(bomb.unit);
      if (host.speed && !ui.blocking) {
        if (u && view.sees(u)) host.sound.play('tick', 0.9);
        if (fire?.units.length) host.sound.play('crackle', 0.6);
        if (view.fireworks) host.sound.play('rocket', 1.3);
      }
      if (ding && host.speed) host.sound.play('ding', 1.4);
    }
    if ((sinceSave += ms) > 10_000) { sinceSave = 0; save(sim); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { save(sim); view.app.ticker.stop(); } else view.app.ticker.start();
  });
  addEventListener('pagehide', () => save(sim));
  hot?.snapshot?.(() => ({ save: JSON.stringify(sim.state) }));
  if (import.meta.env.DEV) Object.assign(window, { turm: { host, view, ui } });
}

const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot;
const boot = (s?: GameState | null) => start(s).catch((e) => {
  console.error(e);
  document.getElementById('ui')!.innerHTML = '<div class="modal"><div><h2>Das Spiel startet hier nicht</h2><p>Dein Browser kann die Grafik (WebGL) nicht anzeigen. Bitte versuche es mit einem anderen oder neueren Browser.</p></div></div>';
});
if (hot?.ready) hot.ready((d) => boot(d?.save ? parseSave(d.save) : null));
else boot();
