import type { Sim } from '../sim/sim';
import type { View } from '../render/view';
import { ghostAt } from './place';
import type { UI } from './ui';

/** Ein Finger schiebt, zwei Finger zoomen, Tippen wählt aus. Beim Bauen zieht man das Bauteil. */
export function bindInput(el: HTMLElement, view: View, ui: UI, getSim: () => Sim) {
  const pts = new Map<number, { x: number; y: number }>();
  let moved = 0;
  let drag: { dx: number; dy: number } | null = null;
  let multi = false;

  const setGhost = (sx: number, sy: number) => {
    const g = view.ghost;
    if (!g) return;
    const t = view.tileAt(sx, sy);
    const n = ghostAt(getSim(), g.type, t.f, t.x);
    if (n.f === g.f && n.x === g.x) return;
    view.ghost = n;
    ui.render(true);
  };

  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size > 1) { multi = true; drag = null; return; }
    moved = 0;
    multi = false;
    const r = view.ghostRect();
    const pad = 22;
    if (r && e.clientX > r.x - pad && e.clientX < r.x + r.w + pad && e.clientY > r.y - pad && e.clientY < r.y + r.h + pad) {
      const oneFloor = !['stairs', 'escalator', 'elevator', 'service', 'express', 'cinema', 'party', 'observatory'].includes(view.ghost!.type);
      drag = { dx: r.x + r.w / 2 - e.clientX, dy: oneFloor ? r.y + r.h / 2 - e.clientY : r.y + r.h - 12 * view.cam.z - e.clientY };
    } else drag = null;
  });
  el.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const n = { x: e.clientX, y: e.clientY };
    if (pts.size === 2) {
      const o = [...pts.entries()].find(([id]) => id !== e.pointerId)![1];
      const d0 = Math.hypot(p.x - o.x, p.y - o.y);
      const d1 = Math.hypot(n.x - o.x, n.y - o.y);
      view.pan((n.x - p.x) / 2, (n.y - p.y) / 2);
      if (d0 > 10) view.zoomAt((n.x + o.x) / 2, (n.y + o.y) / 2, d1 / d0);
    } else if (pts.size === 1) {
      moved += Math.hypot(n.x - p.x, n.y - p.y);
      if (drag) setGhost(n.x + drag.dx, n.y + drag.dy);
      else if (moved > 6) view.pan(n.x - p.x, n.y - p.y);
    }
    pts.set(e.pointerId, n);
  });
  const up = (e: PointerEvent) => {
    if (!pts.delete(e.pointerId) || pts.size) return;
    if (e.type === 'pointerup' && !multi && moved <= 6) {
      if (view.ghost) { if (!drag) setGhost(e.clientX, e.clientY); } else ui.tapWorld(e.clientX, e.clientY);
    }
    drag = null;
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => { e.preventDefault(); view.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
}
