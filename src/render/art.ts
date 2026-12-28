import { Texture } from 'pixi.js';

/** Alle Grafiken entstehen beim Start aus Code. 1 Kachel = 8 Pixel, 1 Etage = 24 Pixel. */
export const TILE = 8;
export const FLOOR = 24;
export const SLAB = 3;
const ROOM_H = FLOOR - SLAB;

type Ctx = CanvasRenderingContext2D;
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => {
  const p = rgb(a);
  const q = rgb(b);
  return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const lighter = (c: string, t = 0.4) => mix(c, '#ffffff', t);
const darker = (c: string, t = 0.4) => mix(c, '#0b0a24', t);

function make(w: number, h: number, paint: (g: Ctx) => void): Texture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  paint(cv.getContext('2d')!);
  const t = Texture.from(cv);
  t.source.scaleMode = 'nearest';
  return t;
}

function rect(g: Ctx, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function disc(g: Ctx, x: number, y: number, r: number, c: string) {
  for (let j = -r; j <= r; j++) {
    const k = Math.floor(Math.sqrt(r * r - j * j));
    rect(g, x - k, y + j, 2 * k + 1, 1, c);
  }
}
function box(g: Ctx, x: number, y: number, w: number, h: number, base: string) {
  const c = mix(base, '#ff9d5c', 0.12);
  rect(g, x, y, w, h, c);
  if (h > 2) rect(g, x, y, w, 1, lighter(c));
  if (h > 3) rect(g, x, y + h - 1, w, 1, darker(c));
  if (w > 4) rect(g, x + w - 1, y + 1, 1, h - 1, darker(c, 0.3));
}
function glow(g: Ctx, x: number, y: number, r: number, c: string, a: number) {
  const G = g.createRadialGradient(x, y, 0, x, y, r);
  G.addColorStop(0, c);
  G.addColorStop(1, c + '00');
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = a;
  g.fillStyle = G;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
  g.restore();
}
const lamp = (g: Ctx, x: number, y: number, r = 18) => glow(g, x, y, r, '#ffc870', 0.5);
function plant(g: Ctx, x: number, yb: number) {
  box(g, x, yb - 3, 3, 3, '#b8623e');
  disc(g, x + 1, yb - 5, 2, '#3f9a68');
}
/** Fenster sind Löcher: dahinter ist der echte Himmel zu sehen. */
function windowHole(g: Ctx, x: number, y: number, w: number, h: number) {
  rect(g, x, y, w, h, '#15143a');
  g.clearRect(x + 1, y + 1, w - 2, h - 2);
  rect(g, x + Math.floor(w / 2), y + 1, 1, h - 2, '#15143a');
}
/** Kleine Pixelschrift ohne Kantenglättung. */
function pixelText(g: Ctx, s: string, cx: number, base: number, color: string) {
  const cv = document.createElement('canvas');
  cv.width = 80;
  cv.height = 14;
  const t = cv.getContext('2d', { willReadFrequently: true })!;
  t.font = '8px Silkscreen, monospace';
  t.fillStyle = color;
  const w = Math.ceil(t.measureText(s).width);
  t.fillText(s, 1, 10);
  const d = t.getImageData(0, 0, 80, 14);
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 110 ? 255 : 0;
  t.putImageData(d, 0, 0);
  g.drawImage(cv, Math.round(cx - w / 2) - 1, base - 10);
}

const WALL = { office: '#6b6a8f', condo: '#a8653f', food: '#c98a35', vacant: '#2b2b56', hotel: '#7a3f63', shop: '#3f7f86', restaurant: '#7d2f3c', service: '#5b6b86', lobby: '#c69a5a' };
const WOOD = '#6e3f36';

function room(w: number, wall: string, paint: (g: Ctx, b: number) => void, H = ROOM_H): Texture {
  return make(w, H, (g) => {
    rect(g, 0, 0, w, H, wall);
    for (let i = 0; i < H; i++) {
      g.globalAlpha = (0.4 * i) / H;
      rect(g, 0, i, w, 1, '#1a1038');
    }
    g.globalAlpha = 1;
    paint(g, H);
    rect(g, 0, 0, 1, H, '#1b1a3a');
  });
}

const office = (v: number) => room(48, WALL.office, (g, b) => {
  lamp(g, 24, 2, 26);
  for (const x of [5, 20, 35]) windowHole(g, x, 3, 9, 6);
  for (let i = 0; i < 3; i++) {
    const x = 4 + i * 15;
    box(g, x, b - 6, 8, 6, WOOD);
    box(g, x + 2, b - 10, 5, 4, ['#8fe0ff', '#a8ffd8', '#8fe0ff'][(i + v) % 3]);
    glow(g, x + 4, b - 8, 8, '#6fd0ff', 0.35);
  }
  if (v === 1) plant(g, 44, b);
  if (v === 2) box(g, 30, 4, 3, 5, '#ffd166');
});
const condo = (v: number) => room(64, WALL.condo, (g, b) => {
  const c = ['#4a78a8', '#a84a4a', '#5a8a5a'][v];
  lamp(g, 41, b - 12, 24);
  windowHole(g, 6, 3, 11, 8);
  plant(g, 3, b);
  box(g, 20, b - 7, 15, 4, c);
  box(g, 19, b - 4, 17, 4, darker(c, 0.12));
  rect(g, 41, b - 12, 1, 12, '#5a4a40');
  box(g, 39, b - 14, 5, 3, '#f4d27a');
  box(g, 49, b - 4, 11, 4, WOOD);
  box(g, 50, b - 11, 9, 6, '#2c3040');
  rect(g, 51, b - 10, 7, 4, '#7fc8e8');
  glow(g, 54, b - 8, 9, '#7fd8ff', 0.3);
  if (v === 1) box(g, 23, 4, 8, 5, '#e8c890');
  if (v === 2) { box(g, 24, 4, 4, 5, '#8fd0ff'); box(g, 30, 5, 4, 4, '#ffb0a0'); }
});
const food = () => room(64, WALL.food, (g, b) => {
  lamp(g, 18, 5, 26);
  lamp(g, 48, 3, 20);
  box(g, 4, 2, 28, 5, '#c83028');
  for (let i = 0; i < 3; i++) rect(g, 7 + i * 8, 4, 6, 1, '#ffe27a');
  box(g, 4, b - 7, 24, 7, '#d8483a');
  rect(g, 8, b - 10, 1, 3, '#ffffff');
  for (const x of [36, 47, 57]) {
    rect(g, x + 2, b - 4, 1, 4, '#4a3038');
    box(g, x, b - 5, 5, 2, '#fff8ee');
  }
});
const hotel = (v: number, dirty = false) => room(32, WALL.hotel, (g, b) => {
  lamp(g, 27, b - 11, 18);
  windowHole(g, 4, 3, 9, 7);
  box(g, 3, b - 9, 2, 9, WOOD);
  box(g, 5, b - 5, 15, 5, dirty ? '#8a7a68' : '#f3ead8');
  box(g, 10, b - 5, 10, 4, dirty ? '#6b5a4a' : ['#5a7fc0', '#c05a6a', '#4f9a7a'][v]);
  rect(g, 27, b - 9, 1, 9, '#5a4a40');
  box(g, 25, b - 12, 5, 3, '#f4d27a');
  if (dirty) {
    for (const [x, y] of [[21, 2], [23, 1], [7, 7], [14, 7], [17, 1]]) rect(g, x, b - y - 1, 3, 1, '#d8c8a0');
    box(g, 16, 2, 11, 8, '#e8b04a');
    rect(g, 18, 4, 7, 1, '#7a1f2a'); rect(g, 19, 6, 5, 1, '#7a1f2a'); rect(g, 20, 7, 3, 1, '#7a1f2a');
  }
});
const shop = (v: number) => room(64, WALL.shop, (g, b) => {
  const cs = [['#ff8fa8', '#ffd166', '#8fe0ff'], ['#a8e87a', '#ffb05e', '#f3ead8'], ['#c3b2ff', '#8fd0ff', '#ff9d5c']][v];
  lamp(g, 16, 2, 24); lamp(g, 48, 2, 24);
  for (let x = 0; x < 64; x += 8) { rect(g, x, 0, 4, 4, '#f7ecd8'); rect(g, x + 4, 0, 4, 4, ['#e05060', '#3f9a68', '#7a5ae0'][v]); }
  for (const y of [b - 12, b - 6]) {
    box(g, 5, y + 4, 32, 2, WOOD);
    for (let i = 0; i < 7; i++) box(g, 6 + i * 4 + (i % 2), y + (i % 3 ? 1 : 0), 3, i % 3 ? 3 : 4, cs[(i + v) % 3]);
  }
  box(g, 44, b - 7, 14, 7, '#8a5f44');
  box(g, 47, b - 11, 6, 4, '#2c3040');
  rect(g, 48, b - 10, 4, 2, '#a8ffd8');
});
const restaurant = () => room(80, WALL.restaurant, (g, b) => {
  for (const x of [14, 38, 62]) {
    lamp(g, x, 5, 18);
    rect(g, x, 0, 1, 4, '#2a1420');
    box(g, x - 2, 4, 5, 2, '#ffd98a');
    box(g, x - 6, b - 6, 13, 2, '#fff8ee');
    rect(g, x, b - 4, 1, 4, '#4a3038');
    rect(g, x + 3, b - 9, 1, 3, '#c8405a');
    rect(g, x - 3, b - 7, 2, 1, '#8fe0ff');
    box(g, x - 10, b - 7, 2, 7, WOOD);
    box(g, x + 9, b - 7, 2, 7, WOOD);
  }
  box(g, 23, 4, 6, 6, '#e8c890'); box(g, 48, 4, 6, 6, '#8fb0d0');
  plant(g, 75, b);
});
const cleaning = () => room(48, WALL.service, (g, b) => {
  lamp(g, 24, 2, 28);
  for (const x of [4, 15]) { box(g, x, b - 10, 9, 10, '#e8eef6'); disc(g, x + 4, b - 5, 3, '#5a86b8'); disc(g, x + 4, b - 5, 1, '#a8d8ff'); }
  box(g, 28, b - 5, 12, 3, '#d8a040');
  box(g, 29, b - 9, 4, 4, '#ffffff'); box(g, 34, b - 8, 5, 3, '#8fd0ff');
  disc(g, 30, b - 1, 1, '#1b1a3a'); disc(g, 38, b - 1, 1, '#1b1a3a');
  rect(g, 44, 5, 1, b - 7, '#b8875a'); box(g, 42, b - 3, 5, 3, '#f3ead8');
});
const security = () => room(48, '#3f4a72', (g, b) => {
  lamp(g, 40, 2, 20);
  for (let i = 0; i < 6; i++) { const x = 4 + (i % 3) * 9; const y = 2 + Math.floor(i / 3) * 6; box(g, x, y, 8, 5, '#1c2238'); rect(g, x + 1, y + 1, 6, 3, i % 2 ? '#6fd0a8' : '#6fb8e8'); }
  glow(g, 17, 7, 18, '#6fd0ff', 0.3);
  box(g, 3, b - 5, 27, 5, WOOD);
  box(g, 36, b - 11, 8, 8, '#e8c04a'); box(g, 38, b - 9, 4, 4, '#a87820');
});
const TALL = FLOOR * 2 - SLAB;
/** Kino: Leinwand mit wechselndem Bild, Sitzreihen, Projektorlicht */
const cinema = (v: number) => room(112, '#3a2352', (g, b) => {
  box(g, 6, 6, 50, 27, '#15143a');
  const [sky, hill, hero] = [['#ff9d5c', '#7c2f7c', '#ffe27a'], ['#8fd0ff', '#3f9a68', '#f3ead8'], ['#171348', '#5a7fc0', '#ff4a5a']][v];
  rect(g, 8, 8, 46, 23, sky);
  for (let i = 0; i < 46; i++) { const h = Math.round(6 + 4 * Math.sin(i / 6 + v)); rect(g, 8 + i, 31 - h, 1, h, hill); }
  disc(g, 40 - v * 6, 15, 4, hero);
  rect(g, 20 + v * 5, 21, 3, 6, '#17142e'); disc(g, 21 + v * 5, 19, 1, '#f2c9a0');
  glow(g, 31, 20, 34, sky, 0.4);
  g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.1; g.fillStyle = '#ffffff';
  g.beginPath(); g.moveTo(104, 8); g.lineTo(55, 8); g.lineTo(55, 31); g.fill(); g.restore();
  box(g, 101, 5, 8, 6, '#5a6e84');
  for (let i = 0; i < 8; i++) { const x = 14 + i * 11; box(g, x, b - 8, 6, 8, '#c83048'); box(g, x + 1, b - 9, 4, 2, '#ff6a7a'); }
  for (let x = 4; x < 108; x += 8) { rect(g, x, 2, 2, 1, '#ffe27a'); }
}, TALL);
const party = () => room(96, '#54306e', (g, b) => {
  for (const [x, c] of [[14, '#ff5a9a'], [48, '#ffd166'], [82, '#5fd8ff']] as const) glow(g, x, 12, 34, c, 0.45);
  rect(g, 48, 0, 1, 6, '#c3b2ff'); disc(g, 48, 10, 5, '#d8dcff');
  for (const [x, y] of [[46, 8], [50, 9], [47, 12], [51, 12]]) rect(g, x, y, 1, 1, '#ffffff');
  for (let x = 2, i = 0; x < 94; x += 6, i++) { const y = 3 + Math.round(3 * Math.sin((x / 94) * Math.PI)); rect(g, x, y, 4, 3, ['#ff8fa8', '#ffd166', '#8fe0ff', '#a8e87a'][i % 4]); rect(g, x + 1, y + 3, 2, 1, ['#ff8fa8', '#ffd166', '#8fe0ff', '#a8e87a'][i % 4]); }
  box(g, 4, b - 11, 24, 11, '#2c2050');
  box(g, 8, b - 17, 16, 6, '#1b1a3a'); disc(g, 12, b - 14, 2, '#ff5a9a'); disc(g, 20, b - 14, 2, '#5fd8ff');
  for (const x of [40, 60, 78]) { box(g, x, b - 8, 12, 2, '#fff8ee'); rect(g, x + 5, b - 6, 2, 6, '#4a3038'); rect(g, x + 2, b - 11, 1, 3, '#ffe27a'); rect(g, x + 8, b - 11, 1, 3, '#ff8fa8'); }
  for (const [x, c] of [[34, '#ff5a6a'], [38, '#ffd166'], [92, '#8fe0ff']] as const) { disc(g, x, b - 24, 3, c); rect(g, x, b - 21, 1, 9, '#c9c0ff'); }
}, TALL);
const clinic = () => room(64, '#5f9aa0', (g, b) => {
  lamp(g, 20, 2, 26); lamp(g, 50, 2, 22);
  box(g, 27, 3, 10, 9, '#ffffff'); rect(g, 31, 4, 2, 7, '#e03048'); rect(g, 28, 6, 8, 2, '#e03048');
  for (const x of [5, 43]) { box(g, x, b - 6, 15, 3, '#ffffff'); rect(g, x + 1, b - 3, 1, 3, '#d8e4ec'); rect(g, x + 13, b - 3, 1, 3, '#d8e4ec'); box(g, x, b - 8, 4, 2, '#a8d8ff'); box(g, x + 6, b - 7, 9, 3, '#6fc0b0'); }
  rect(g, 23, b - 13, 1, 13, '#d8e4ec'); box(g, 21, b - 14, 4, 4, '#a8ffd8');
});
const parking = (v: number) => room(96, '#4a4a5e', (g, b) => {
  for (const x of [16, 48, 80]) { rect(g, x - 6, 1, 12, 1, '#f4f8ff'); glow(g, x, 2, 20, '#cfe0ff', 0.45); }
  rect(g, 0, b - 2, 96, 2, '#34344a');
  for (const x of [1, 32, 63, 94]) rect(g, x, b - 3, 1, 3, '#ffe27a');
  box(g, 30, 3, 4, b - 5, '#6a6a80'); box(g, 61, 3, 4, b - 5, '#6a6a80');
  pixelText(g, 'P', 47, 11, '#8fd0ff');
  [4, 37, 68].forEach((x, i) => { if (v === 2 && i === 1) return;
    const c = ['#d84a4a', '#4a8ad8', '#e8b04a', '#5ab07a', '#d8dcec'][(v * 2 + i) % 5];
    box(g, x, b - 7, 23, 5, c); box(g, x + 5, b - 11, 12, 4, c); rect(g, x + 6, b - 10, 4, 3, '#bfe6ff'); rect(g, x + 12, b - 10, 4, 3, '#bfe6ff');
    disc(g, x + 5, b - 2, 2, '#15142a'); disc(g, x + 18, b - 2, 2, '#15142a'); rect(g, x + 22, b - 6, 1, 1, '#ffe27a'); });
});
const recycling = () => room(80, '#46604e', (g, b) => {
  lamp(g, 20, 2, 24); lamp(g, 60, 2, 24);
  [['#4a8ad8', 4], ['#e8b04a', 17], ['#5ab07a', 30]].forEach(([c, x]) => { box(g, x as number, b - 9, 10, 9, c as string); box(g, (x as number) - 1, b - 11, 12, 2, darker(c as string, 0.2)); rect(g, (x as number) + 3, b - 6, 4, 3, '#ffffff'); });
  box(g, 46, b - 6, 30, 3, '#2c3040'); for (let x = 48; x < 76; x += 6) disc(g, x, b - 2, 1, '#8a94b8');
  for (const [x, c] of [[48, '#d8c8a0'], [56, '#8fd0ff'], [64, '#d8c8a0']] as const) box(g, x, b - 10, 5, 4, c);
  box(g, 70, b - 16, 8, 10, '#7a8a94'); rect(g, 72, b - 14, 4, 2, '#a8ffd8');
});
const metro = (train: boolean) => room(128, '#50607e', (g, b) => {
  for (let x = 8; x < 128; x += 28) { rect(g, x - 5, 1, 14, 1, '#fff6d8'); glow(g, x + 2, 2, 20, '#fff0c0', 0.4); }
  for (let x = 0; x < 128; x += 6) for (let y = 4; y < 12; y += 4) rect(g, x + (y % 8 ? 0 : 3), y, 5, 3, '#5f7294');
  rect(g, 0, b - 2, 128, 2, '#d8c04a');
  if (train) {
    box(g, 6, b - 15, 116, 12, '#e04a4a'); rect(g, 6, b - 6, 116, 1, '#ffffff');
    for (let x = 12; x < 116; x += 13) { rect(g, x, b - 13, 8, 5, '#fff0b8'); }
    for (const x of [36, 75]) { rect(g, x, b - 14, 7, 10, '#8a94b8'); rect(g, x + 3, b - 14, 1, 10, '#2c3040'); }
    glow(g, 64, b - 9, 40, '#ffe2a0', 0.25);
  } else { rect(g, 0, b - 6, 128, 4, '#1b1a30'); rect(g, 0, b - 5, 128, 1, '#8a94b8'); box(g, 52, b - 15, 24, 8, '#2f5dee'); pixelText(g, 'U', 65, b - 7, '#ffffff'); }
});
const skylobby = () => room(64, '#b98a5a', (g, b) => {
  lamp(g, 16, 2, 28); lamp(g, 48, 2, 28);
  for (const x of [0, 28, 60]) box(g, x, 0, 4, ROOM_H, '#8a5f44');
  windowHole(g, 7, 3, 18, 8); windowHole(g, 37, 3, 18, 8);
  for (const x of [9, 40]) { box(g, x, b - 5, 13, 3, '#5a7fc0'); rect(g, x + 1, b - 2, 1, 2, '#4a3038'); rect(g, x + 11, b - 2, 1, 2, '#4a3038'); }
  plant(g, 24, b); plant(g, 56, b);
});
const observatory = (v: number) => room(96, '#1c2252', (g, b) => {
  for (let i = 0; i < 40; i++) rect(g, (i * 37 + v * 3) % 94 + 1, (i * 23) % 30 + 1, 1, 1, i % 4 ? '#8f9be0' : '#ffffff');
  glow(g, 24, 12, 26, '#8f6aff', 0.5); disc(g, 24, 12, 6, '#ffb070'); rect(g, 15, 12, 19, 1, '#ffe2b0');
  disc(g, 82, 9, 3, '#8fd0ff');
  for (let i = 0; i < 26; i++) box(g, 44 + i, 27 - Math.round(i * 0.7), 5, 6, i > 21 ? '#ffe27a' : '#c8d0ec');
  rect(g, 53, 27, 3, b - 27, '#7a86b0'); rect(g, 48, b - 3, 13, 3, '#7a86b0');
  glow(g, 72, 9, 16, '#ffe2a0', 0.5);
  for (let x = 0; x < 96; x += 4) rect(g, x, b - 6, 1, 5, '#e8b860'); rect(g, 0, b - 7, 96, 1, '#ffd98a');
}, TALL);
/** Flammen in drei Bildern, 8 Pixel breit */
const fire = (v: number) => make(8, 20, (g) => {
  for (let x = 0; x < 8; x++) {
    const h = 7 + Math.round(5 * Math.abs(Math.sin(x * 1.3 + v * 2.1)) + 4 * Math.abs(Math.sin(x * 0.7 + v)));
    rect(g, x, 20 - h, 1, h, '#ff4a2a'); rect(g, x, 20 - Math.round(h * 0.7), 1, h, '#ff9a2a'); rect(g, x, 20 - Math.round(h * 0.38), 1, h, '#ffe27a');
  }
});
const suitcase = (on: boolean) => make(9, 9, (g) => {
  rect(g, 3, 0, 3, 1, '#17142e'); rect(g, 2, 1, 1, 2, '#17142e'); rect(g, 6, 1, 1, 2, '#17142e');
  box(g, 0, 2, 9, 7, '#6a4028'); rect(g, 0, 5, 9, 1, '#2a1810');
  rect(g, 3, 4, 3, 3, on ? '#ff3a3a' : '#4a1010'); if (on) glow(g, 4, 5, 6, '#ff3a3a', 0.7);
});
const vacant = (w: number, label: string) => room(w, WALL.vacant, (g, b) => {
  windowHole(g, 5, 3, 9, 6);
  windowHole(g, w - 14, 3, 9, 6);
  box(g, w / 2 - 17, b - 11, 34, 9, '#e8b04a');
  pixelText(g, label, w / 2, b - 4, '#7a1f2a');
});
const lobbyTile = (v: number) => room(32, WALL.lobby, (g, b) => {
  lamp(g, 16, 2, 30);
  box(g, 2, 0, 4, ROOM_H, '#8a5f44');
  if (v === 0) plant(g, 22, b);
  if (v === 1) { box(g, 13, b - 6, 15, 6, WOOD); pixelText(g, 'INFO', 20, 9, '#ffe9b0'); }
  if (v === 2) { box(g, 11, 4, 6, 7, '#8fd0ff'); box(g, 21, 4, 6, 7, '#ff9d5c'); }
});
const emptyFloor = () => make(8, ROOM_H, (g) => {
  rect(g, 0, 0, 8, ROOM_H, '#2a2850');
  rect(g, 0, 0, 1, ROOM_H, '#232145');
  rect(g, 0, ROOM_H - 4, 8, 1, '#35325f');
});
const escalator = () => make(32, FLOOR * 2 - SLAB, (g) => {
  const H = FLOOR * 2 - SLAB;
  rect(g, 0, 0, 32, ROOM_H, '#2f3a66');
  rect(g, 0, FLOOR, 32, ROOM_H, '#384674');
  rect(g, 6, ROOM_H, 24, SLAB, '#2d2a5e');
  glow(g, 16, FLOOR + 4, 22, '#8fe0ff', 0.3);
  for (let i = 0; i < 24; i++) {
    rect(g, 4 + i, H - 3 - i, 3, 3, i % 3 ? '#8a94b8' : '#e4ecff');
    rect(g, 4 + i, H - 9 - i, 2, 1, '#5fd8ff');
    if (i % 2 === 0) rect(g, 4 + i, H - 8 - i, 1, 5, '#5a7fb0');
  }
});
const stairs = () => make(32, FLOOR * 2 - SLAB, (g) => {
  const H = FLOOR * 2 - SLAB;
  rect(g, 0, 0, 32, ROOM_H, '#34325f');
  rect(g, 0, FLOOR, 32, ROOM_H, '#3d3a6b');
  rect(g, 6, ROOM_H, 24, SLAB, '#2d2a5e');
  glow(g, 16, FLOOR + 6, 20, '#ffc870', 0.25);
  for (let i = 0; i < 12; i++) {
    const x = 4 + i * 2;
    const y = H - 2 - i * 2;
    rect(g, x, y, 4, 2, '#c9c0ff');
    rect(g, x, y + 1, 4, 1, '#6d66ad');
    if (i % 3 === 0) rect(g, x, y - 6, 1, 6, '#ff9a5a');
  }
  for (let i = 0; i < 24; i++) rect(g, 4 + i, H - 8 - i, 1, 1, '#ff9a5a');
});
const shaft = (service = false, express = false) => make(24, FLOOR, (g) => {
  rect(g, 0, 0, 24, FLOOR, service ? '#26303c' : express ? '#2a1238' : '#141330');
  if (express) { rect(g, 2, 0, 1, FLOOR, '#ff5aa8'); rect(g, 21, 0, 1, FLOOR, '#ff5aa8'); }
  rect(g, 0, 0, 24, 1, '#2d2a5e');
  rect(g, 11, 0, 1, FLOOR, '#3f3b78');
  rect(g, 0, 0, 1, FLOOR, '#2d2a5e');
  rect(g, 23, 0, 1, FLOOR, '#2d2a5e');
});
const serviceCar = (open: boolean) => make(20, ROOM_H, (g) => {
  rect(g, 0, 0, 20, ROOM_H, '#9fb4c8');
  rect(g, 1, 2, 18, ROOM_H - 3, '#5a6e84');
  glow(g, 10, 3, 12, '#cfe8ff', 0.4);
  if (!open) { rect(g, 1, 2, 2, ROOM_H - 3, '#8298ae'); rect(g, 17, 2, 2, ROOM_H - 3, '#8298ae'); }
});
const expressCar = (open: boolean) => make(20, ROOM_H, (g) => {
  rect(g, 0, 0, 20, ROOM_H, '#ffb0d8');
  rect(g, 0, 0, 20, 1, '#ffffff');
  rect(g, 1, 2, 18, ROOM_H - 3, '#7a3a78');
  glow(g, 10, 3, 14, '#ffc0e8', 0.5);
  if (!open) { rect(g, 1, 2, 2, ROOM_H - 3, '#e080b8'); rect(g, 17, 2, 2, ROOM_H - 3, '#e080b8'); }
});
const car = (open: boolean) => make(20, ROOM_H, (g) => {
  rect(g, 0, 0, 20, ROOM_H, '#ffd98a');
  rect(g, 0, 0, 20, 1, '#fff0c4');
  rect(g, 1, 2, 18, ROOM_H - 3, '#b9763f');
  glow(g, 10, 3, 14, '#ffd98a', 0.5);
  if (!open) { rect(g, 1, 2, 2, ROOM_H - 3, '#e0b060'); rect(g, 17, 2, 2, ROOM_H - 3, '#e0b060'); }
});

const SKIN = ['#f2c9a0', '#d59b6d', '#8d5a3b', '#f7d9bd'];
const HAIR = ['#3a2030', '#1c1424', '#7a4a2a', '#c99a4a'];
const SHIRT = ['#f3ead8', '#a9d6ff', '#c3b2ff', '#a8e8c8'];
const person = (look: number, mood: number, step: number) => make(5, 11, (g) => {
  // Aussehen 8 ist die Reinigung: türkis mit weißer Schürze
  // Aussehen 9 ist der VIP: goldener Anzug mit Hut
  const shirt = look === 9 ? '#ffd23f' : look === 8 ? '#2fb8b0' : mood === 2 ? '#ff4a5a' : mood === 1 ? '#ffab5e' : SHIRT[look % 4];
  rect(g, 1, 0, 3, 4, SKIN[(look * 7 + 1) % 4]);
  rect(g, 1, 0, 3, 1, HAIR[(look * 3) % 4]);
  rect(g, 0, 4, 5, 4, shirt);
  if (look === 9) { rect(g, 0, 1, 5, 1, '#17142e'); rect(g, 1, 0, 3, 1, '#17142e'); rect(g, 2, 4, 1, 3, '#ffffff'); }
  if (look === 8) rect(g, 1, 5, 3, 3, '#ffffff');
  rect(g, 1, 8, 3, 1, '#17142e');
  if (step) { rect(g, 0, 8, 1, 3, '#17142e'); rect(g, 4, 8, 1, 3, '#17142e'); } else { rect(g, 1, 8, 1, 3, '#17142e'); rect(g, 3, 8, 1, 3, '#17142e'); }
});
const bang = () => make(5, 8, (g) => {
  rect(g, 0, 0, 5, 8, '#ff4a5a');
  rect(g, 2, 1, 1, 4, '#ffffff');
  rect(g, 2, 6, 1, 1, '#ffffff');
});

/** Zeichen der Stress-Ansicht: Haken, ein oder zwei Ausrufezeichen */
const sign = (level: number) => make(11, 11, (g) => {
  disc(g, 5, 5, 5, ['#0b7d3c', '#a85a00', '#b01030'][level]);
  if (level === 0) for (const [x, y] of [[2, 5], [3, 6], [4, 7], [5, 6], [6, 5], [7, 4], [8, 3]]) rect(g, x, y, 1, 2, '#ffffff');
  else for (const x of level === 1 ? [5] : [3, 7]) { rect(g, x, 2, 1, 4, '#ffffff'); rect(g, x, 8, 1, 1, '#ffffff'); }
});

const SKY_W = 32;
export const SKY_H = 420;
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const sky = (cols: string[]) => make(SKY_W, SKY_H, (g) => {
  const n = cols.length - 1;
  for (let y = 0; y < SKY_H; y++) {
    const t = (y / SKY_H) * n;
    const i = Math.min(n - 1, Math.floor(t));
    for (let x = 0; x < SKY_W; x++) rect(g, x, y, 1, 1, cols[i + (t - i > (BAYER[y & 3][x & 3] + 0.5) / 16 ? 1 : 0)]);
  }
});

let seed = 7;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

const skyline = (max: number, lit: boolean, s: number) => {
  // Gleiche Zufallsfolge für Umriss und Lichter, damit beides zusammenpasst.
  seed = s;
  return make(640, 120, (g) => {
    for (let x = 0; x < 640;) {
      const w = 14 + Math.floor(rnd() * 22);
      const h = Math.floor(max * (0.4 + rnd() * 0.6));
      const antenna = rnd() < 0.3;
      if (!lit) {
        rect(g, x, 120 - h, w, h, '#ffffff');
        if (antenna) rect(g, x + w / 2, 111 - h, 1, 9, '#ffffff');
      }
      for (let j = 4; j < h - 3; j += 4) for (let i = 2; i < w - 3; i += 4) {
        const on = rnd() < 0.28;
        const c = ['#ffcf70', '#ff9d5c', '#8fd0ff'][Math.floor(rnd() * 3)];
        if (lit && on) rect(g, x + i, 120 - h + j, 2, 2, c);
      }
      x += w + 1;
    }
  });
};
const stars = () => {
  seed = 99;
  return make(256, 256, (g) => {
    for (let i = 0; i < 90; i++) rect(g, rnd() * 256, rnd() * 256, 1, 1, ['#ffffff', '#b9b5ff', '#7f79c9'][Math.floor(rnd() * 3)]);
  });
};
const moon = () => make(80, 80, (g) => {
  glow(g, 40, 40, 40, '#ffc98a', 0.35);
  disc(g, 40, 40, 13, '#ffeecb');
  disc(g, 36, 37, 3, '#ead3ad');
  disc(g, 44, 45, 2, '#ead3ad');
});
const cloud = () => make(54, 16, (g) => {
  rect(g, 5, 9, 44, 6, '#ffffff');
  rect(g, 0, 11, 54, 4, '#ffffff');
  rect(g, 13, 4, 24, 5, '#ffffff');
  rect(g, 19, 1, 10, 3, '#ffffff');
});
const ground = () => {
  seed = 5;
  return make(128, 96, (g) => {
    rect(g, 0, 0, 128, 96, '#2a2140');
    for (let i = 0; i < 90; i++) rect(g, rnd() * 124, 8 + rnd() * 86, 2 + rnd() * 5, 1, '#1f1833');
    rect(g, 0, 0, 128, 4, '#35586a');
    rect(g, 0, 0, 128, 1, '#4f7d85');
  });
};
const tree = () => make(17, 24, (g) => {
  rect(g, 7, 14, 2, 10, '#2a1c2a');
  disc(g, 8, 8, 7, '#1f4a50');
  disc(g, 6, 6, 5, '#2f6a62');
});
const fence = () => make(7, 19, (g) => {
  rect(g, 2, 0, 3, 19, '#e8e2f0');
  for (let y = 1; y < 19; y += 6) rect(g, 2, y, 3, 3, '#ff5a5a');
  rect(g, 0, 17, 7, 2, '#5a4a60');
});
const halo = () => make(64, 64, (g) => glow(g, 32, 32, 32, '#ffcf80', 1));
const roof = () => make(8, 3, (g) => { rect(g, 0, 0, 8, 3, '#1b1a3a'); rect(g, 0, 0, 8, 1, '#5a3a86'); });
const pixel = () => make(1, 1, (g) => rect(g, 0, 0, 1, 1, '#ffffff'));

export function createArt() {
  const three = <T>(f: (i: number) => T) => [0, 1, 2].map(f);
  return {
    office: three(office), condo: three(condo), food: [food()], hotel: three((v) => hotel(v)), hotelDirty: hotel(0, true), shop: three(shop),
    restaurant: [restaurant()], cleaning: [cleaning()], security: [security()], observatory: [observatory(0)], fire: three(fire), suitcase: [suitcase(false), suitcase(true)], cinema: three(cinema), party: [party()], clinic: [clinic()], parking: three(parking), recycling: [recycling()], metro: [metro(false), metro(true)], skylobby: [skylobby()],
    expressShaft: shaft(false, true), expressCar: [expressCar(false), expressCar(true)], escalator: escalator(), sign: three(sign),
    vacantOffice: vacant(48, 'FREI'), vacantCondo: vacant(64, 'FREI'),
    lobby: three(lobbyTile), empty: emptyFloor(), stairs: stairs(), shaft: shaft(), serviceShaft: shaft(true), serviceCar: [serviceCar(false), serviceCar(true)],
    car: [car(false), car(true)],
    people: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => three((m) => [person(l, m, 0), person(l, m, 1)])),
    bang: bang(),
    sky: {
      dawn: sky(['#2a2f6b', '#6a5aa8', '#e08a9a', '#ffc9a0', '#ffe6bd']),
      day: sky(['#3b78c9', '#5f9ade', '#93c3ee', '#cfe6f5']),
      dusk: sky(['#1b1650', '#3b2170', '#7c2f7c', '#d2566c', '#ff9a5a']),
      night: sky(['#08081f', '#0c0b2b', '#171348', '#2a1c5c']),
    },
    skylineBack: skyline(108, false, 21), skylineFront: skyline(62, false, 77), skylineLights: skyline(62, true, 77),
    stars: stars(), moon: moon(), cloud: cloud(), ground: ground(), tree: tree(), fence: fence(), halo: halo(), roof: roof(), pixel: pixel(),
  };
}
export type Art = ReturnType<typeof createArt>;
