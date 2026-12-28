/** Alle Klänge entstehen aus Code. Jede Funktion plant ihre Töne ab Zeitpunkt t und endet von selbst. */
export interface Out { c: BaseAudioContext; to: AudioNode; noise: AudioBuffer }

export function makeNoise(c: BaseAudioContext): AudioBuffer {
  const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

interface Tone { f: number; to?: number; d?: number; v?: number; type?: OscillatorType; a?: number }
export function tone(o: Out, t: number, { f, to, d = 0.2, v = 0.2, type = 'sine', a = 0.004 }: Tone) {
  const osc = o.c.createOscillator();
  const g = o.c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  osc.connect(g).connect(o.to);
  osc.start(t);
  osc.stop(t + a + d + 0.02);
}
interface Hiss { f: number; to?: number; q?: number; d?: number; v?: number; type?: BiquadFilterType; a?: number }
export function hiss(o: Out, t: number, { f, to, q = 1, d = 0.1, v = 0.3, type = 'bandpass', a = 0.002 }: Hiss) {
  const s = o.c.createBufferSource();
  const fl = o.c.createBiquadFilter();
  const g = o.c.createGain();
  s.buffer = o.noise;
  s.loop = true;
  fl.type = type;
  fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t);
  if (to) fl.frequency.exponentialRampToValueAtTime(to, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  s.connect(fl).connect(g).connect(o.to);
  s.start(t, Math.random());
  s.stop(t + a + d + 0.02);
}
const bell = (o: Out, t: number, f: number, v = 0.16, d = 0.7) => {
  tone(o, t, { f, v, d });
  tone(o, t, { f: f * 2.76, v: v * 0.35, d: d * 0.4 });
};
const thud = (o: Out, t: number, v = 0.4) => {
  tone(o, t, { f: 150, to: 55, d: 0.16, v });
  hiss(o, t, { f: 500, d: 0.06, v: v * 0.6, type: 'lowpass' });
};
const knock = (o: Out, t: number, f = 700, v = 0.35) => {
  hiss(o, t, { f, q: 5, d: 0.05, v: v * 1.6 });
  tone(o, t, { f: f * 0.45, to: f * 0.3, d: 0.06, v: v * 0.6, type: 'triangle' });
};

type Play = (o: Out, t: number) => void;

export const SOUNDS = {
  // Bauen: immer ein dumpfer Aufsatz, danach etwas Typisches
  office: (o, t) => { thud(o, t); for (let i = 0; i < 6; i++) hiss(o, t + 0.18 + i * 0.065 + (i % 2) * 0.02, { f: 2600 + (i % 3) * 500, q: 4, d: 0.025, v: 0.4 }); bell(o, t + 0.62, 1320, 0.1, 0.35); },
  condo: (o, t) => { thud(o, t); knock(o, t + 0.14); knock(o, t + 0.26, 620); bell(o, t + 0.44, 784, 0.18); bell(o, t + 0.7, 622, 0.18, 0.9); },
  food: (o, t) => { thud(o, t); hiss(o, t + 0.12, { f: 5200, q: 0.7, d: 0.75, v: 0.16, a: 0.05 }); for (let i = 0; i < 5; i++) hiss(o, t + 0.2 + i * 0.11, { f: 3500 + i * 300, q: 6, d: 0.02, v: 0.3 }); bell(o, t + 0.75, 1760, 0.1, 0.4); },
  stairs: (o, t) => { for (let i = 0; i < 5; i++) knock(o, t + i * 0.1, 420 + i * 110, 0.32); },
  elevator: (o, t) => { thud(o, t); tone(o, t + 0.1, { f: 70, to: 190, d: 0.75, v: 0.16, type: 'sawtooth', a: 0.08 }); hiss(o, t + 0.1, { f: 300, to: 900, d: 0.75, v: 0.12, a: 0.1 }); bell(o, t + 0.95, 1047, 0.2, 1); },
  lobby: (o, t) => { thud(o, t, 0.5); thud(o, t + 0.17, 0.35); [262, 330, 392].forEach((f, i) => tone(o, t + 0.32 + i * 0.05, { f, v: 0.12, d: 0.8, type: 'triangle' })); },
  hotel: (o, t) => { thud(o, t); bell(o, t + 0.2, 1568, 0.2, 0.5); bell(o, t + 0.38, 1568, 0.22, 1.1); },
  shop: (o, t) => { thud(o, t); hiss(o, t + 0.16, { f: 1800, q: 3, d: 0.06, v: 0.4 }); knock(o, t + 0.27, 380); bell(o, t + 0.38, 2093, 0.13, 0.5); bell(o, t + 0.46, 2637, 0.12, 0.7); },
  restaurant: (o, t) => { thud(o, t); for (const [d, f] of [[0.18, 2350], [0.24, 2790], [0.5, 2350]]) bell(o, t + d, f, 0.11, 0.6); [330, 415, 494].forEach((f) => tone(o, t + 0.55, { f, v: 0.07, d: 0.9, type: 'triangle', a: 0.05 })); },
  cleaning: (o, t) => { thud(o, t); for (let i = 0; i < 4; i++) hiss(o, t + 0.16 + i * 0.16, { f: i % 2 ? 2400 : 3400, to: i % 2 ? 3400 : 2400, q: 1.5, d: 0.12, v: 0.22, a: 0.03 }); },
  security: (o, t) => { thud(o, t); hiss(o, t + 0.18, { f: 1800, d: 0.16, v: 0.16 }); tone(o, t + 0.36, { f: 880, d: 0.08, v: 0.09, type: 'square' }); tone(o, t + 0.5, { f: 1175, d: 0.12, v: 0.09, type: 'square' }); },
  escalator: (o, t) => { thud(o, t); tone(o, t + 0.1, { f: 110, to: 165, d: 0.8, v: 0.1, type: 'sawtooth', a: 0.1 }); for (let i = 0; i < 9; i++) hiss(o, t + 0.12 + i * 0.09, { f: 1300, q: 5, d: 0.03, v: 0.22 }); },
  service: (o, t) => { thud(o, t, 0.5); tone(o, t + 0.1, { f: 55, to: 120, d: 0.8, v: 0.2, type: 'sawtooth', a: 0.08 }); knock(o, t + 0.9, 300, 0.4); },
  express: (o, t) => { thud(o, t); tone(o, t + 0.08, { f: 120, to: 620, d: 0.7, v: 0.12, type: 'sawtooth', a: 0.05 }); hiss(o, t + 0.08, { f: 500, to: 3200, d: 0.7, v: 0.16, a: 0.1 }); bell(o, t + 0.85, 1319, 0.18, 0.5); bell(o, t + 1, 1760, 0.18, 0.9); },
  skylobby: (o, t) => { thud(o, t, 0.5); [392, 494, 587, 784].forEach((f, i) => tone(o, t + 0.2 + i * 0.08, { f, v: 0.1, d: 0.8, type: 'triangle' })); },
  cinema: (o, t) => { thud(o, t); for (let i = 0; i < 10; i++) hiss(o, t + 0.15 + i * 0.045, { f: 2200, q: 6, d: 0.02, v: 0.28 }); [220, 277, 330, 440].forEach((f) => tone(o, t + 0.65, { f, v: 0.07, d: 0.9, type: 'sawtooth', a: 0.08 })); },
  party: (o, t) => { for (let i = 0; i < 4; i++) { tone(o, t + i * 0.22, { f: 130, to: 45, d: 0.14, v: 0.45 }); hiss(o, t + 0.11 + i * 0.22, { f: 7000, d: 0.04, v: 0.16, type: 'highpass' }); } [523, 659, 784].forEach((f, i) => tone(o, t + 0.44 + i * 0.11, { f, v: 0.08, d: 0.25, type: 'square' })); },
  clinic: (o, t) => { thud(o, t); for (const d of [0.2, 0.44]) tone(o, t + d, { f: 1047, d: 0.1, v: 0.12 }); tone(o, t + 0.7, { f: 784, d: 0.5, v: 0.1, type: 'triangle' }); },
  parking: (o, t) => { thud(o, t); tone(o, t + 0.12, { f: 65, to: 110, d: 0.55, v: 0.16, type: 'sawtooth', a: 0.05 }); for (const d of [0.72, 0.9]) { tone(o, t + d, { f: 440, d: 0.09, v: 0.07, type: 'square' }); tone(o, t + d, { f: 554, d: 0.09, v: 0.07, type: 'square' }); } },
  recycling: (o, t) => { thud(o, t); for (let i = 0; i < 6; i++) bell(o, t + 0.15 + i * 0.09, 1900 + ((i * 7) % 5) * 330, 0.07, 0.18); hiss(o, t + 0.2, { f: 900, to: 300, d: 0.6, v: 0.25 }); },
  metro: (o, t) => { hiss(o, t, { f: 250, to: 1300, d: 1.1, v: 0.35, a: 0.3 }); tone(o, t, { f: 48, to: 85, d: 1.1, v: 0.25, type: 'sawtooth', a: 0.3 }); for (let i = 0; i < 5; i++) knock(o, t + 0.25 + i * 0.18, 260, 0.25); [659, 523, 587].forEach((f, i) => bell(o, t + 1.3 + i * 0.16, f, 0.14, 0.6)); },
  frame: (o, t) => { for (let i = 0; i < 6; i++) thud(o, t + i * 0.09, 0.35); },
  observatory: (o, t) => { thud(o, t, 0.5); [523, 659, 784, 988, 1175, 1568].forEach((f, i) => bell(o, t + 0.2 + i * 0.12, f, 0.12, 1.2)); [262, 330, 392].forEach((f) => tone(o, t + 0.9, { f, v: 0.08, d: 1.4, type: 'triangle', a: 0.2 })); },
  fire: (o, t) => { for (let i = 0; i < 3; i++) { tone(o, t + i * 0.44, { f: 660, to: 880, d: 0.2, v: 0.13, type: 'square', a: 0.02 }); tone(o, t + 0.22 + i * 0.44, { f: 880, to: 660, d: 0.2, v: 0.13, type: 'square', a: 0.02 }); } },
  crackle: (o, t) => { hiss(o, t, { f: 700, d: 0.5, v: 0.12, type: 'lowpass', a: 0.1 }); for (let i = 0; i < 6; i++) hiss(o, t + Math.random() * 0.5, { f: 1500 + Math.random() * 2500, q: 5, d: 0.02, v: 0.25 }); },
  brigade: (o, t) => { for (let i = 0; i < 3; i++) { tone(o, t + i * 0.5, { f: 440, d: 0.22, v: 0.1, type: 'square' }); tone(o, t + 0.25 + i * 0.5, { f: 587, d: 0.22, v: 0.1, type: 'square' }); } hiss(o, t + 1.3, { f: 2500, to: 900, d: 1, v: 0.25, a: 0.2 }); },
  threat: (o, t) => { [196, 185, 175].forEach((f, i) => tone(o, t + i * 0.28, { f, d: i === 2 ? 0.8 : 0.24, v: 0.2, type: 'sawtooth', a: 0.02 })); },
  tick: (o, t) => { hiss(o, t, { f: 3200, q: 8, d: 0.02, v: 0.4 }); hiss(o, t + 0.14, { f: 2400, q: 8, d: 0.02, v: 0.3 }); },
  boom: (o, t) => { tone(o, t, { f: 90, to: 24, d: 1.3, v: 0.6 }); hiss(o, t, { f: 2500, to: 80, d: 1.4, v: 0.5, type: 'lowpass' }); },
  find: (o, t) => { knock(o, t, 340, 0.3); [659, 784, 988, 1319, 1568].forEach((f, i) => bell(o, t + 0.2 + i * 0.07, f, 0.11, 0.6)); },
  rocket: (o, t) => { hiss(o, t, { f: 600, to: 2600, d: 0.35, v: 0.06, a: 0.05 }); tone(o, t + 0.4, { f: 110, to: 45, d: 0.3, v: 0.16 }); for (let i = 0; i < 6; i++) hiss(o, t + 0.5 + Math.random() * 0.4, { f: 4000 + Math.random() * 2000, q: 3, d: 0.03, v: 0.09 }); },
  film: (o, t) => { for (let i = 0; i < 12; i++) hiss(o, t + i * 0.05, { f: 2200, q: 6, d: 0.02, v: 0.25 }); bell(o, t + 0.65, 1047, 0.12, 0.5); },
  vip: (o, t) => { [784, 1047, 1319].forEach((f, i) => { tone(o, t + i * 0.13, { f, d: i === 2 ? 0.7 : 0.15, v: 0.13, type: 'triangle' }); bell(o, t + i * 0.13, f * 2, 0.04, 0.5); }); },
  car: (o, t) => { knock(o, t, 340); tone(o, t + 0.08, { f: 90, to: 160, d: 0.35, v: 0.12, type: 'sawtooth', a: 0.05 }); bell(o, t + 0.45, 1047, 0.18); },
  extend: (o, t) => { thud(o, t, 0.35); knock(o, t + 0.12, 560); knock(o, t + 0.22, 760); },
  demolish: (o, t) => {
    tone(o, t, { f: 95, to: 32, d: 0.7, v: 0.5 });
    hiss(o, t, { f: 1400, to: 140, d: 0.9, v: 0.6, type: 'lowpass' });
    for (let i = 0; i < 9; i++) knock(o, t + 0.08 + i * 0.07 + Math.random() * 0.04, 260 + Math.random() * 500, 0.3 - i * 0.025);
  },
  // Spiel
  coin: (o, t) => { tone(o, t, { f: 988, d: 0.07, v: 0.07, type: 'triangle' }); tone(o, t + 0.07, { f: 1319, d: 0.25, v: 0.07, type: 'triangle' }); },
  quarter: (o, t) => { [784, 988, 1175, 1568].forEach((f, i) => bell(o, t + i * 0.08, f, 0.09, 0.4)); },
  mission: (o, t) => { [523, 659, 784, 1047].forEach((f, i) => tone(o, t + i * 0.1, { f, d: i === 3 ? 0.6 : 0.16, v: 0.15, type: 'triangle' })); },
  star: (o, t) => {
    [[0, 523], [0.14, 523], [0.28, 523], [0.42, 698], [0.7, 659], [0.84, 698], [0.98, 1047]].forEach(([d, f], i) => {
      tone(o, t + d, { f, d: i === 6 ? 1.2 : 0.2, v: 0.15, type: 'triangle' });
      tone(o, t + d, { f: f / 2, d: i === 6 ? 1.2 : 0.2, v: 0.08, type: 'square' });
    });
    for (let i = 0; i < 6; i++) bell(o, t + 1.1 + i * 0.09, 1568 + i * 260, 0.05, 0.5);
  },
  alert: (o, t) => { tone(o, t, { f: 587, d: 0.16, v: 0.13, type: 'triangle' }); tone(o, t + 0.17, { f: 440, d: 0.3, v: 0.13, type: 'triangle' }); },
  movein: (o, t) => { knock(o, t, 520, 0.12); bell(o, t + 0.1, 880, 0.06, 0.4); },
  ding: (o, t) => bell(o, t, 1175, 0.045, 0.6),
  tap: (o, t) => hiss(o, t, { f: 1900, q: 3, d: 0.018, v: 0.2 }),
  swish: (o, t) => hiss(o, t, { f: 1500, to: 500, d: 0.16, v: 0.07, a: 0.02 }),
} satisfies Record<string, Play>;
export type SoundName = keyof typeof SOUNDS;

/** Vogelruf am Tag */
export const bird: Play = (o, t) => {
  const f = 2300 + Math.random() * 1500;
  const n = 2 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) tone(o, t + i * 0.13, { f: f * (1 + Math.random() * 0.12), to: f * (i % 2 ? 0.82 : 1.25), d: 0.08, v: 0.035 + Math.random() * 0.025, a: 0.015 });
};
/** Grillenzirpen in der Nacht */
export const cricket: Play = (o, t) => {
  const f = 4100 + Math.random() * 500;
  for (let i = 0; i < 4; i++) tone(o, t + i * 0.055, { f, d: 0.03, v: 0.018, a: 0.008 });
};
/** Entferntes Auto */
export const passing: Play = (o, t) => hiss(o, t, { f: 420, to: 720, q: 0.8, d: 2.6, v: 0.09, a: 1.6 });
/** Uhu, ab und zu */
export const owl: Play = (o, t) => { for (const d of [0, 0.5, 0.72]) tone(o, t + d, { f: 370, to: 340, d: d ? 0.3 : 0.2, v: 0.04, a: 0.05 }); };
