import { bird, cricket, makeNoise, owl, passing, SOUNDS, type Out, type SoundName } from './sounds';

const KEY = 'mein-turm-ton';

/** Spielt Geräusche und die Kulisse für Tag und Nacht. Ohne Tonausgabe bleibt alles still. */
export class Sound {
  effects = true;
  ambience = true;
  private c: AudioContext | null = null;
  private fx!: Out;
  private bg!: Out;
  private city!: GainNode;
  private wind!: GainNode;
  private crowd!: GainNode;
  private last = new Map<string, number>();
  private next = { bird: 0, cricket: 0, car: 0, owl: 0 };

  constructor() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      this.effects = s.effects ?? true;
      this.ambience = s.ambience ?? true;
    } catch { /* Standard behalten */ }
    // Browser erlauben Ton erst nach einer Berührung. iPhones halten ihn später manchmal wieder an.
    for (const e of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, () => this.unlock(), { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.c?.suspend().catch(() => {}); else this.unlock(); });
  }

  private unlock() {
    if (!this.c) {
      if (!this.effects && !this.ambience) return;
      try { this.start(); } catch { return; }
    }
    if (this.c!.state !== 'running' && !document.hidden) this.c!.resume().catch(() => {});
  }
  private start() {
    // Eigene Musik des Spielers läuft weiter, der Stummschalter gilt.
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'ambient';
    const c = new AudioContext();
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -14;
    limit.ratio.value = 6;
    limit.connect(c.destination);
    const bus = (v: number) => { const g = c.createGain(); g.gain.value = v; g.connect(limit); return g; };
    const noise = makeNoise(c);
    this.fx = { c, noise, to: bus(this.effects ? 0.8 : 0) };
    this.bg = { c, noise, to: bus(this.ambience ? 0.9 : 0) };
    const bed = (type: BiquadFilterType, f: number, q: number) => {
      const s = c.createBufferSource();
      const fl = c.createBiquadFilter();
      const g = c.createGain();
      s.buffer = noise;
      s.loop = true;
      fl.type = type;
      fl.frequency.value = f;
      fl.Q.value = q;
      g.gain.value = 0;
      s.connect(fl).connect(g).connect(this.bg.to);
      s.start(0, Math.random());
      return g;
    };
    this.city = bed('lowpass', 520, 0.3);
    this.wind = bed('bandpass', 420, 0.6);
    this.crowd = bed('bandpass', 620, 1.4);
    this.c = c;
  }

  /** gap: Mindestabstand gleicher Klänge in Sekunden */
  play(name: SoundName, gap = 0.04) {
    const c = this.c;
    if (!c || c.state !== 'running' || !this.effects) return;
    const t = c.currentTime;
    if (t - (this.last.get(name) ?? -9) < gap) return;
    this.last.set(name, t);
    SOUNDS[name](this.fx, t + 0.005);
  }

  /** Mehrmals pro Sekunde aufrufen. night und busy liegen zwischen 0 und 1. */
  scene(night: number, busy: number, paused: boolean) {
    const c = this.c;
    if (!c || c.state !== 'running' || !this.ambience) return;
    const t = c.currentTime;
    const k = paused ? 0.35 : 1;
    this.city.gain.setTargetAtTime(k * (0.11 - 0.06 * night), t, 1.2);
    this.wind.gain.setTargetAtTime(k * night * (0.035 + 0.02 * Math.sin(t * 0.35)), t, 1.2);
    this.crowd.gain.setTargetAtTime(k * Math.min(1, busy) * (0.05 + 0.018 * Math.sin(t * 2.1) + 0.012 * Math.sin(t * 5.3)), t, 0.5);
    if (paused) return;
    const due = (n: keyof typeof this.next, min: number, more: number) => {
      if (t < this.next[n]) return false;
      const first = this.next[n] === 0;
      this.next[n] = t + min + Math.random() * more;
      return !first;
    };
    if (due('bird', 1.6, 5) && night < 0.3) bird(this.bg, t + 0.02);
    if (due('cricket', 0.35, 0.8) && night > 0.6) cricket(this.bg, t + 0.02);
    if (due('car', 7, 14)) passing(this.bg, t + 0.02);
    if (due('owl', 18, 30) && night > 0.8) owl(this.bg, t + 0.02);
  }

  set(k: 'effects' | 'ambience', on: boolean) {
    this[k] = on;
    try { localStorage.setItem(KEY, JSON.stringify({ effects: this.effects, ambience: this.ambience })); } catch { /* gilt dann nur bis zum Schließen */ }
    if (on) this.unlock();
    if (!this.c) return;
    const g = (k === 'effects' ? this.fx : this.bg).to as GainNode;
    g.gain.setTargetAtTime(on ? (k === 'effects' ? 0.8 : 0.9) : 0, this.c.currentTime, 0.05);
  }
}
