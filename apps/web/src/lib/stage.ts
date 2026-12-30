/**
 * A route drawn as a cascade of bowls: each pick, then the bowl for what comes
 * back. The simulator, Rank your raises and My picks draw with it. Amounts come
 * from simulate() in @overflow/math, so the drawing is exact to the cent.
 */
import { simulate, toDollars } from "@overflow/math";
import {
  animate,
  bowl,
  cents,
  clamp,
  DEEP,
  GLOW,
  type Line,
  measure,
  mix,
  Pen,
  pour,
  reducedMotion,
  rings,
  scaleOf,
  SLATE,
  Spring,
  stack,
  surface,
} from "./glass";

export interface StageRaise {
  name: string;
  cap: bigint;
  minimum: bigint;
  /** Offered by everyone else. */
  others: bigint;
}

/** One pick, in dollars, for drawing. */
export interface StageLeg {
  name: string;
  cap: number;
  min: number;
  others: number;
  /** What reaches this raise. */
  in: number;
  /** Everything offered, the visitor's part included. */
  off: number;
  ok: boolean;
  kept: number;
  out: number;
  /** Shares of the cap the bowl shows: everyone else's, and the visitor's. */
  so: number;
  sm: number;
  /** The visitor's money is what takes it to its goal. */
  reaches: boolean;
}

export interface StageRoute {
  deposit: number;
  legs: StageLeg[];
  home: number;
}

export function routeOf(deposit: bigint, raises: StageRaise[]): StageRoute {
  const run = simulate(deposit, raises, true);
  const legs = run.steps.map((s, i): StageLeg => {
    const cap = toDollars(s.raise.cap);
    const others = toDollars(s.raise.others);
    const off = toDollars(s.total);
    const inn = toDollars(s.deposit);
    const min = toDollars(s.raise.minimum);
    const ok = s.outcome !== "failed";
    const full = Math.min(1, off / cap);
    return {
      name: raises[i].name,
      cap,
      min,
      others,
      in: inn,
      off,
      ok,
      kept: toDollars(s.invested),
      out: toDollars(s.refund),
      so: ok ? (off > 0 ? (others / off) * full : 0) : others / cap,
      sm: ok && off > 0 ? (inn / off) * full : 0,
      reaches: ok && inn > 0 && min > others,
    };
  });
  return { deposit: toDollars(deposit), legs, home: toDollars(run.home) };
}

export interface Spot {
  x: number;
  y: number;
  r: number;
  /** Its label sits left of the bowl, not right. */
  left?: boolean;
}

/** The design of a cascade: its width, and its bowls at full size. */
export interface Cascade {
  W: number;
  r: number;
  dy: number;
  home: number;
  top: number;
  pad: number;
  dx?: number;
  /** How far labels may run past the right edge, into the space around the drawing. */
  overhang?: number;
  /** After the first, a pick's label goes left of its bowl where it fits there, so the bowls can stay bigger. */
  alternate?: boolean;
}

export interface Layout {
  spots: Spot[];
  H: number;
}

/** What the bowls of a cascade say. */
export interface Labels {
  /** A pick's label; `q` is the size factor for the bowl's size. */
  leg(i: number, q: number): Line[];
  home(): Line[];
  /** The narrowest a pick's label is taken to be, so bowls keep their size as amounts change. */
  least?: number;
  gap?: number;
}

export const LABEL_GAP = 15;
/** Labels are a little smaller beside smaller bowls. */
export const labelScale = (r: number) => (r > 110 ? 1 : 0.86);

/** Where a pick's label starts, and how it is anchored. */
export function labelAt(b: Spot, stream: number): { x: number; y: number; a: "start" | "end" } {
  return b.left ? { x: b.x - b.r - LABEL_GAP, y: b.y + b.r * 0.62, a: "end" } : { x: b.x + b.r + (stream > 1 ? stream + LABEL_GAP : 17), y: b.y + 4, a: "start" };
}

/** What a pick's label says. */
function legLines(l: StageLeg, q: number, dark: boolean): Line[] {
  const ink = dark ? "#F1F2F0" : "#1A211E";
  const soft = dark ? "#A9B3AD" : SLATE;
  const mine = dark ? GLOW : DEEP;
  const lines: Line[] = [{ words: l.name, size: 21 * q + 1, w: 560, c: ink }];
  if (l.in <= 0) lines.push({ words: "nothing reaches it", size: 20 * q + 1, w: 520, c: soft });
  else if (!l.ok) lines.push({ words: "misses its goal", size: 20 * q + 1, w: 520, c: soft });
  else lines.push({ words: `keeps ${cents(l.kept)}`, size: 20 * q + 1, w: 520, c: mine });
  if (l.reaches) lines.push({ words: "reaches its goal", size: 17 * q + 1, c: soft });
  return lines;
}

function homeLines(home: number, dark: boolean): Line[] {
  return [
    { words: "Back to you", size: 22, w: 560, c: dark ? "#F1F2F0" : "#1A211E" },
    { words: cents(home), size: 21, w: 520, c: dark ? GLOW : DEEP },
  ];
}

/**
 * Places the bowls: each pick down and to the right of the last, as in the
 * logo, with its label beside it. Bowls shrink until every label fits inside
 * the drawing at the size the pen allows, so nothing runs off a phone.
 */
export function place(c: Cascade, pen: Pen, n: number, labels: Labels): Layout {
  const dxk = c.dx ?? 1.36;
  if (n === 0) return { spots: [], H: 0 };
  const q0 = labelScale(c.r);
  const gap = labels.gap ?? 26;
  const widths = Array.from({ length: n }, (_, i) => Math.max(labels.least ?? 0, measure(pen, labels.leg(i, q0)).w));
  const right = c.W + (c.overhang ?? 0);
  // The bowl for what comes back sits right of the last pick's lip.
  const byHome = (c.W - c.pad - 28 - c.home) / (2 + dxk * (n - 1));
  const left = widths.map((_, i) => Boolean(c.alternate) && i > 0);
  let r = c.r;
  for (let pass = 0; pass <= n; pass++) {
    r = Math.min(c.r, byHome);
    widths.forEach((w, i) => {
      if (!left[i]) r = Math.min(r, (right - c.pad - LABEL_GAP - 4 - w) / (2 + dxk * i + 0.15));
    });
    r = Math.max(r, c.r * 0.3);
    // A label goes left of its bowl only where it fits between the bowl and the edge.
    const misfit = left.findIndex((l, i) => l && dxk * r * i - LABEL_GAP + c.pad < widths[i]);
    if (misfit < 0) break;
    left[misfit] = false;
  }
  const s = r / c.r;
  const rh = c.home * Math.max(s, 0.8);
  const q = labelScale(r);
  const heights = Array.from({ length: n }, (_, i) => (left[i] ? 0 : measure(pen, labels.leg(i, q), gap * q).h));
  const lineTop = pen.floor ? Math.max(21 * q + 1, pen.floor) * 0.75 : 16;
  const dy = Math.max(c.dy * s, Math.max(...heights) + lineTop + 14 + r * 0.165 + 8);
  const spots: Spot[] = widths.map((_, i) => ({ x: c.pad + r + dxk * r * i, y: c.top + dy * i, r, left: left[i] }));
  const last = spots[n - 1];
  const homeLabel = measure(pen, labels.home(), 26);
  const home = { x: last.x + r + 24, y: last.y + dy + 6, r: rh };
  const lowest = Math.max(...spots.map((b, i) => (b.left ? b.y + b.r * 0.62 + measure(pen, labels.leg(i, q), gap * q).h + 14 : 0)));
  const H = Math.max(home.y + rh + 24, home.y + 34 + homeLabel.h + 14, lowest);
  return { spots: [...spots, home], H };
}

/** The cascade for a forecast, as the simulator and Rank your raises draw it. */
export function cascade(c: Cascade, pen: Pen, route: StageRoute, dark: boolean): Layout {
  // A wide label sample, so the bowls don't change size as amounts change.
  const least = measure(pen, [{ words: "keeps $00,000.00", size: 20 * labelScale(c.r) + 1 }]).w;
  return place(c, pen, route.legs.length, { leg: (i, q) => legLines(route.legs[i], q, dark), home: () => homeLines(route.home, dark), least });
}

interface Slot {
  o: Spring;
  m: Spring;
  op: Spring;
  w: Spring;
  tip: Spring;
  x: Spring;
  y: Spring;
  r: Spring;
}

const slot = (): Slot => ({
  o: new Spring(0),
  m: new Spring(0),
  op: new Spring(0, 90, 19),
  w: new Spring(0, 90, 17),
  tip: new Spring(0, 55, 5),
  x: new Spring(0, 90, 17),
  y: new Spring(0, 90, 17),
  r: new Spring(60, 90, 17),
});

interface Frame {
  o: number;
  m: number;
  op: number;
  w: number;
  tip: number;
  x: number;
  y: number;
  r: number;
}

/** One picture of a route: bowls, streams between them, and labels. */
export function drawStage(pen: Pen, frames: Frame[], route: StageRoute, dark: boolean, t = 0, energy = 0): string {
  const n = route.legs.length;
  let s = "";
  let tx = "";
  frames.forEach((b, i) => {
    const op = clamp(b.op);
    if (op < 0.02) return;
    const pv = frames[i - 1];
    const level = clamp(b.o + b.m);
    s += bowl({
      x: b.x,
      y: b.y,
      r: b.r,
      o: clamp(b.o),
      m: clamp(b.m),
      tip: b.tip,
      dark,
      op,
      rip: i && pv.w > 1 ? rings(pv.x + pv.r + pv.w / 2, surface(b.y, b.r, level), pv.w * 0.6, t, energy) : "",
    });
    const l = route.legs[i];
    const q = labelScale(b.r);
    if (l) {
      const at = labelAt(b, b.w);
      tx += stack(
        pen,
        at.x,
        at.y,
        legLines(l, q, dark).map((line) => ({ ...line, o: op })),
        { gap: 26 * q, a: at.a }
      );
    } else if (i === n && n > 0) {
      tx += stack(
        pen,
        b.x - b.r - 15,
        b.y + 34,
        homeLines(route.home, dark).map((line) => ({ ...line, o: op })),
        { a: "end", gap: 26 }
      );
    }
  });
  for (let i = 0; i < n; i++) {
    const b = frames[i];
    const c = frames[i + 1];
    if (b.w > 1 && c) s += `<g opacity="${Math.round(clamp(b.op) * 100) / 100}">${pour(pen, b.x, b.y, b.r, surface(c.y, c.r, clamp(c.o + c.m)) || c.y + 2, b.w)}</g>`;
  }
  return s + tx;
}

/** Where each bowl's springs come to rest for a route. */
function targets(route: StageRoute, layout: Layout): Frame[] {
  const n = route.legs.length;
  return [0, 1, 2, 3].map((i) => {
    const l = route.legs[i];
    const home = i === n && n > 0;
    const g = layout.spots[i];
    const m = l ? l.sm : home && route.deposit ? clamp((route.home / route.deposit) * 0.85, 0, 0.9) : 0;
    return {
      o: l ? l.so : 0,
      m,
      op: l || home ? 1 : 0,
      w: l && l.out > 1 && g ? mix(4, g.r * 0.15, Math.sqrt(clamp(l.out / route.deposit))) : 0,
      tip: 0,
      x: g?.x ?? 0,
      y: g?.y ?? 0,
      r: g?.r ?? 60,
    };
  });
}

/** The settled picture, for the server and for reduced motion. */
export function stillStage(pen: Pen, route: StageRoute, c: Cascade, dark: boolean): { svg: string; H: number } {
  const layout = cascade(c, pen, route, dark);
  return { svg: drawStage(pen, targets(route, layout).slice(0, route.legs.length + 1), route, dark), H: layout.H };
}

/** A drawing that moves on springs from one route to the next, written straight into its SVG element. */
export class Stage {
  private slots = [slot(), slot(), slot(), slot()];
  private route: StageRoute = { deposit: 0, legs: [], home: 0 };
  private pen: Pen;
  private stop?: () => void;
  private t = 0;
  private calm = 0;
  private H = 0;
  private wantH = 0;

  constructor(
    private el: SVGSVGElement,
    private design: (n: number) => Cascade,
    private dark: boolean,
    id: string
  ) {
    this.pen = new Pen(id);
  }

  set(route: StageRoute, first = false) {
    this.route = route;
    this.pen.begin(scaleOf(this.el));
    const layout = cascade(this.design(route.legs.length), this.pen, route, this.dark);
    const goal = targets(route, layout);
    this.slots.forEach((b, i) => {
      const g = goal[i];
      b.op.t = g.op;
      if (layout.spots[i]) {
        b.x.t = g.x;
        b.y.t = g.y;
        b.r.t = g.r;
        if (b.op.x < 0.02 || first) {
          b.x.snap();
          b.y.x = g.y - (first ? 0 : 26);
          b.y.v = 0;
          b.r.snap();
        }
      }
      b.o.t = g.o;
      if (Math.abs(g.m - b.m.t) > 0.004 && !first) b.tip.v += (i % 2 ? -1 : 1) * 22;
      b.m.t = g.m;
      b.w.t = g.w;
    });
    this.wantH = layout.H;
    if (this.wantH > this.H || first) this.size(this.wantH);
    if (first || reducedMotion()) {
      this.slots.forEach((b) => Object.values(b).forEach((sp: Spring) => sp.snap()));
      this.size(this.wantH);
      this.draw(0);
      return;
    }
    this.calm = 1;
    if (!this.stop)
      this.stop = animate((dt) => {
        this.t += dt;
        let moving = false;
        this.slots.forEach((b) => Object.values(b).forEach((sp: Spring) => (moving = sp.step(dt) || moving)));
        this.calm = moving ? 1 : Math.max(0, this.calm - dt / 1.4);
        this.draw(this.calm);
        const go = (moving || this.calm > 0.01) && this.el.isConnected && this.el.getClientRects().length > 0;
        if (!go) {
          this.stop = undefined;
          this.draw(0);
        }
        return go;
      });
  }

  /** Redraw at a new width: the pen's floor changes, so the layout may too. */
  resize() {
    this.set(this.route, true);
  }

  dispose() {
    this.stop?.();
    this.stop = undefined;
  }

  private size(H: number) {
    this.H = H;
    this.el.setAttribute("viewBox", `0 0 ${this.design(this.route.legs.length).W} ${Math.max(H, 1)}`);
  }

  private draw(energy: number) {
    // A shorter picture waits until the bowls below it have faded.
    if (this.wantH < this.H && this.slots.every((b, i) => b.op.x < 0.02 || this.slotBottom(i) <= this.wantH)) this.size(this.wantH);
    const frames = this.slots.map((b) => ({ o: b.o.x, m: b.m.x, op: b.op.x, w: b.w.x, tip: b.tip.x, x: b.x.x, y: b.y.x, r: b.r.x }));
    this.pen.begin();
    this.el.innerHTML = drawStage(this.pen, frames, this.route, this.dark, this.t, energy);
  }

  private slotBottom(i: number) {
    const b = this.slots[i];
    return b.y.x + b.r.x * 1.2;
  }
}
