/**
 * Das Blatt am unteren Rand. Es folgt dem Finger direkt über `transform`, das der Browser
 * ohne neues Layout verschiebt. Der Inhalt wird währenddessen nicht angefasst.
 */
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.2,.8,.3,1)';

export class SheetMotion {
  dragging = false;
  private open = false;
  private anim: Animation | null = null;
  private y = 0;
  private from: { x: number; y: number; t: number } | null = null;
  private last = { y: 0, t: 0, v: 0 };
  private y0 = 0;
  private t0 = 0;
  private swallow = false;

  constructor(private el: HTMLElement, private body: HTMLElement, private onDismiss: () => void) {
    // Touch: erst entscheiden, ob gescrollt oder gezogen wird, dann dabei bleiben.
    el.addEventListener('touchstart', (e) => {
      if (e.touches.length > 1 || (e.target as HTMLElement).closest('textarea')) { this.from = null; if (this.dragging) this.release(e.timeStamp); return; }
      this.begin(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp);
    }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (this.move(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp, e.target as Node, e.cancelable) && e.cancelable) e.preventDefault();
    }, { passive: false });
    for (const n of ['touchend', 'touchcancel'] as const) el.addEventListener(n, (e) => this.release(e.timeStamp));
    // Maus
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button || (e.target as HTMLElement).closest('textarea')) return;
      this.begin(e.clientX, e.clientY, e.timeStamp);
      const mv = (m: PointerEvent) => { this.move(m.clientX, m.clientY, m.timeStamp, m.target as Node, true); };
      const up = (m: PointerEvent) => {
        removeEventListener('pointermove', mv);
        removeEventListener('pointerup', up);
        if (this.dragging) { this.swallow = true; setTimeout(() => (this.swallow = false), 50); }
        this.release(m.timeStamp);
      };
      addEventListener('pointermove', mv);
      addEventListener('pointerup', up);
    });
    el.addEventListener('click', (e) => { if (this.swallow) { e.stopPropagation(); e.preventDefault(); } }, true);
  }

  private begin(x: number, y: number, t: number) {
    if (!this.open) return;
    this.from = { x, y, t };
    this.last = { y, t, v: 0 };
    this.y0 = y;
    this.t0 = t;
  }
  private move(x: number, y: number, t: number, target: Node, can: boolean): boolean {
    if (!this.from) return false;
    const dy = y - this.from.y;
    if (!this.dragging) {
      if (Math.abs(dy) < 4 && Math.abs(x - this.from.x) < 4) return false;
      const scrolled = this.body.contains(target) && this.body.scrollTop > 0;
      if (dy <= 0 || scrolled || !can || Math.abs(x - this.from.x) > dy) { this.from = null; return false; }
      this.dragging = true;
      // Läuft das Blatt gerade noch herein, geht es genau an dieser Stelle weiter.
      const at = new DOMMatrix(getComputedStyle(this.el).transform).m42;
      this.stop();
      this.from.y = y - at;
    }
    // Ab der Stelle ziehen, an der die Bewegung erkannt wurde. So gibt es keinen Sprung am Anfang.
    const dt = t - this.last.t;
    if (dt > 0) this.last = { y, t, v: this.last.v * 0.4 + ((y - this.last.y) / dt) * 0.6 };
    this.y = Math.max(0, y - this.from.y);
    this.el.style.transform = `translate3d(0,${this.y}px,0)`;
    return true;
  }
  private release(t: number) {
    this.from = null;
    if (!this.dragging) return;
    this.dragging = false;
    // Kurzer, schneller Wisch zählt auch dann, wenn das Handy nur wenige Zwischenschritte meldet.
    const quick = t - this.t0 < 280 && this.last.y - this.y0 > 40 ? (this.last.y - this.y0) / (t - this.t0) : 0;
    const v = Math.max(quick, t - this.last.t > 90 ? 0 : this.last.v);
    if (v > 0.45 || quick || (this.y > this.el.offsetHeight * 0.35 && v > -0.2)) {
      this.hide(v);
      this.onDismiss();
    } else this.slide(this.y, 0, 220);
  }

  private stop() {
    this.anim?.cancel();
    this.anim = null;
  }
  private slide(a: number, b: number, ms: number, done?: () => void) {
    this.stop();
    this.el.style.transform = b ? `translate3d(0,${b}px,0)` : '';
    this.y = b;
    if (calm()) { done?.(); return; }
    const an = this.el.animate([{ transform: `translate3d(0,${a}px,0)` }, { transform: `translate3d(0,${b}px,0)` }], { duration: ms, easing: EASE });
    this.anim = an;
    an.onfinish = () => { if (this.anim === an) { this.anim = null; done?.(); } };
  }

  show(fresh: boolean) {
    const was = this.open;
    this.open = true;
    this.el.hidden = false;
    this.el.style.pointerEvents = '';
    if (!was) this.slide(this.y || this.el.offsetHeight, 0, 260);
    else if (fresh) this.slide(24, 0, 180);
  }
  /** Schiebt das Blatt hinaus. Es bleibt bis zum Ende sichtbar, damit nichts springt. */
  hide(v = 0) {
    if (!this.open) return;
    this.open = false;
    this.from = null;
    this.dragging = false;
    this.el.style.pointerEvents = 'none';
    const h = this.el.offsetHeight + 30;
    const ms = v > 0.45 ? Math.max(110, Math.min(260, ((h - this.y) / v) * 1.4)) : 220;
    this.slide(this.y, h, ms, () => { this.el.hidden = true; this.el.style.transform = ''; this.y = 0; });
  }
}
