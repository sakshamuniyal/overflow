/**
 * Glass bowls, the liquid in them and the streams between them, drawn as SVG
 * strings. Every page draws with these, on the server (the settled picture,
 * which shows without JavaScript) and in the browser, where an animation
 * writes a new picture into its own SVG element each frame, so React never
 * re-renders for it.
 *
 * Ported from the approved prototype, docs/design/refresh/overflow-ui-refresh.html.
 * A bowl holds a raise's cap. Pewter liquid is everyone else's money, amber is
 * the visitor's own. Fill is by area, so a bowl half full of money looks it.
 */

/** How flat the rim's ellipse is: the bowls are seen from a little above. */
export const K = 0.165;

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Smoothstep: eases in and out. */
export const smooth = (v: number) => {
  const x = clamp(v);
  return x * x * (3 - 2 * x);
};
export const easeOut = (v: number) => 1 - (1 - clamp(v)) ** 4;
/** How far something has fallen after `seconds`, in drawing units: gravity. */
export const fallen = (seconds: number) => Math.max(0, seconds) ** 2 * 900;

const ink = "#1A211E";
export const SLATE = "#59625D";
/** The visitor's own money, written as text: amber is too light to read (2.5:1); this is 5.6:1. */
export const DEEP = "#8A5300";
/** The same on the dark panel. */
export const GLOW = "#F0A83A";

/** Rounds every number in an SVG template to two decimals, so pictures stay small. */
function svg(parts: TemplateStringsArray, ...values: unknown[]): string {
  let out = parts[0];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    out += (typeof v === "number" ? String(Math.round(v * 100) / 100) : String(v ?? "")) + parts[i + 1];
  }
  return out;
}

const escape = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * What a drawing needs from where it is drawn: unique ids for the gradients
 * each stream makes, and the smallest font size, in drawing units, that is
 * still 14.5 CSS pixels on screen.
 */
export class Pen {
  private n = 0;
  floor = 0;
  constructor(private readonly prefix: string) {}
  /** Starts a new picture. `scale` is CSS pixels per drawing unit, if known. */
  begin(scale?: number) {
    this.n = 0;
    if (scale && Number.isFinite(scale) && scale > 0) this.floor = 14.5 / scale;
    return this;
  }
  id() {
    return `${this.prefix}${this.n++}`;
  }
}

/** Depth of liquid below the rim, as a share of the radius, when a half bowl holds `f` of its area. */
export function depth(f: number): number {
  const x = clamp(f);
  let a = 0;
  let b = 1;
  for (let i = 0; i < 22; i++) {
    const d = (a + b) / 2;
    if ((Math.acos(d) - d * Math.sqrt(1 - d * d)) / (Math.PI / 2) > x) a = d;
    else b = d;
  }
  return (a + b) / 2;
}

/** The height of the surface in a bowl at (y, r) holding `f`. */
export const surface = (y: number, r: number, f: number) => y + Math.max(depth(f) * r * 0.95, r * 0.045);

export interface BowlSpec {
  x: number;
  /** The rim's centre. */
  y: number;
  r: number;
  /** Share of the cap held by everyone else. */
  o?: number;
  /** Share of the cap held by the visitor. */
  m?: number;
  /** On the dark panel. */
  dark?: boolean;
  /** The liquid's tilt, in degrees, as it sloshes. */
  tip?: number;
  /** Ripples on the surface: a string from rings(). */
  rip?: string;
  op?: number;
  /** The raise's minimum, as a share of its cap: a small mark on the outside of the wall. */
  min?: number;
  /** How many times its cap a raise has been offered. Above 1, a full bowl domes over its rim and spills. */
  over?: number;
}

/** How far over its cap a raise is, from 0 (just over) to 1 (ten times over or more). */
export const overBy = (over: number) => (over > 1 ? clamp(Math.log(over) / Math.log(10)) : 0);

/** A glass bowl seen from slightly above, with its liquid, its shadow and the light on it. */
export function bowl({ x, y, r, o = 0, m = 0, dark = false, tip = 0, rip = "", op = 1, min = 0, over = 0 }: BowlSpec): string {
  const R = r * 0.95;
  const top = clamp(o + m);
  const level = (f: number): [number, number] => {
    const h = Math.max(depth(f) * R, r * 0.045);
    return [y + h, Math.sqrt(R * R - h * h)];
  };
  const body = (f1: number, f2: number) => {
    const [yt, wt] = level(f2);
    if (f1 <= 0.001) return svg`M${x - wt} ${yt}A${R} ${R} 0 0 0 ${x + wt} ${yt}Z`;
    const [yb, wb] = level(f1);
    return svg`M${x - wt} ${yt}A${R} ${R} 0 0 0 ${x - wb} ${yb}A${wb} ${wb * K} 0 0 0 ${x + wb} ${yb}A${R} ${R} 0 0 0 ${x + wt} ${yt}Z`;
  };
  const [ys, ws] = level(top);
  const edge = dark ? "#C9D1CB" : "#7F8B84";
  const at = (q: number, k: number) => [x + Math.cos(q) * r * k, y + Math.sin(q) * r * k];
  const shine = (a: number, b: number, k: number, w: number, p: number) => {
    const [c, d] = at(a, k);
    const [e, f] = at(b, k);
    return svg`<path d="M${c} ${d}A${r * k} ${r * k} 0 0 0 ${e} ${f}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" opacity="${p}"/>`;
  };
  const glass = dark ? "g-gd" : "g-gl";
  let out = svg`<g opacity="${op}"><ellipse cx="${x + r * 0.1}" cy="${y + r}" rx="${r * 0.86}" ry="${r * 0.15}" fill="url(#g-sh)"/>`;
  if (m > 0.02 && !dark) out += svg`<ellipse cx="${x + r * 0.2}" cy="${y + r * 1.02}" rx="${r * 0.5}" ry="${r * 0.075}" fill="url(#g-ca)" opacity="${clamp(m * 2.2)}"/>`;
  out += svg`<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * K}" fill="url(#${glass})"/><path d="M${x - r} ${y}A${r} ${r} 0 0 0 ${x + r} ${y}Z" fill="url(#${glass})"/>`;
  if (top > 0.004) {
    out += svg`<g transform="rotate(${tip} ${x} ${ys})">`;
    if (o > 0.004) out += svg`<path d="${body(0, clamp(o))}" fill="url(#g-pw)"/>`;
    if (m > 0.001) out += svg`<path d="${body(clamp(o), top)}" fill="url(#g-am)"/>`;
    out += svg`<ellipse cx="${x}" cy="${ys}" rx="${ws}" ry="${ws * K}" fill="url(#${m > 0.001 ? "g-ams" : "g-pws"})"/>`;
    out += svg`<path d="M${x - ws} ${ys}A${ws} ${ws * K} 0 0 0 ${x + ws} ${ys}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="${Math.max(1, r * 0.008)}"/>${rip}</g>`;
  }
  if (min > 0 && min < 1) {
    const [a] = level(min);
    out += svg`<path d="M${x + Math.sqrt(Math.max(r * r - (a - y) ** 2, 0)) + 4} ${a}h${r * 0.1}" stroke="${edge}" stroke-width="1.6"/>`;
  }
  out += svg`<path d="M${x - r} ${y}A${r} ${r} 0 0 0 ${x + r} ${y}" fill="none" stroke="${edge}" stroke-width="${Math.max(1.3, r * 0.011)}"/>`;
  out += svg`<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * K}" fill="none" stroke="${edge}" stroke-width="${Math.max(1.1, r * 0.009)}"/>`;
  const front = svg`<path d="M${x - r} ${y}A${r} ${r * K} 0 0 0 ${x + r} ${y}" fill="none" stroke="#fff" stroke-width="${Math.max(1.2, r * 0.012)}" opacity=".85"/>`;
  const brim = over > 1 && top >= 0.999 ? overBy(over) : -1;
  if (brim >= 0) {
    // Offered more than it can take: the liquid stands domed above the rim, in front of the glass behind it.
    // Small bowls (the rows on Rank your raises) get a taller dome, so it still shows.
    const d = r * (r < 80 ? 0.17 + 0.2 * brim : 0.12 + 0.16 * brim);
    const lw = Math.max(1, r * 0.008);
    out += svg`<g transform="rotate(${tip} ${x} ${ys})"><path d="M${x - ws} ${ys}A${ws} ${d} 0 0 1 ${x + ws} ${ys}A${ws} ${ws * K} 0 0 1 ${x - ws} ${ys}Z" fill="url(#g-dm)"/>`;
    out += svg`<path d="M${x - ws} ${ys}A${ws} ${d} 0 0 1 ${x + ws} ${ys}" fill="none" stroke="${edge}" stroke-opacity=".5" stroke-width="${Math.max(1, r * 0.009)}"/>`;
    out += svg`<path d="M${x - ws * 0.97} ${ys - d * 0.06}A${ws * 0.97} ${d * 0.94} 0 0 1 ${x + ws * 0.97} ${ys - d * 0.06}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="${lw}"/>`;
    out += svg`<path d="M${x - ws * 0.72} ${ys - d * 0.66}A${ws} ${d} 0 0 1 ${x - ws * 0.16} ${ys - d * 0.98}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="${lw * 2.4}" stroke-linecap="round"/></g>`;
    out += svg`<path d="M${x - r} ${y}A${r} ${r * K} 0 0 0 ${x + r} ${y}" fill="none" stroke="${edge}" stroke-width="${Math.max(1.1, r * 0.009)}"/>`;
  }
  out += front;
  out += shine(2.86, 2.3, 0.86, r * 0.05, dark ? 0.3 : 0.6) + shine(2.2, 2.08, 0.86, r * 0.045, dark ? 0.2 : 0.45) + shine(0.62, 0.36, 0.9, r * 0.022, dark ? 0.22 : 0.5);
  if (brim >= 0) out += spill(x, y, r, ys, ws, brim);
  return out + "</g>";
}

/**
 * What a raise over its cap can't hold, running over the right lip and down
 * the outside, in grey: the further over, the wider and longer the spill.
 */
function spill(x: number, y: number, r: number, ys: number, ws: number, s: number): string {
  const w = Math.max(3.5, r * (0.06 + 0.05 * s));
  const a = x + r + 0.5;
  const b = a + w;
  const yb = y + r * (0.3 + 0.5 * s);
  let out = svg`<path d="M${x + ws - w * 1.8} ${ys}C${x + r - w * 0.9} ${y - w * 0.45} ${x + r + w * 0.1} ${y - w * 0.8} ${x + r + w * 0.6} ${y - w * 0.7}C${b} ${y - w * 0.55} ${b} ${y - w * 0.1} ${b} ${y + w * 0.6}H${a}C${a} ${y + w * 0.25} ${x + r - w * 0.2} ${y + w * 0.1} ${x + ws - w * 0.6} ${ys + w * 0.2}Z" fill="url(#g-pws)"/>`;
  out += svg`<path d="M${a} ${y + w * 0.2}H${b}V${yb}Q${(a + b) / 2} ${yb + w * 0.95} ${a} ${yb}Z" fill="url(#g-sp)"/>`;
  out += svg`<path d="M${a + w * 0.3} ${y + w * 0.5}V${yb - w * 0.2}" stroke="#fff" stroke-opacity=".55" stroke-width="${Math.max(0.8, w * 0.16)}" stroke-linecap="round"/>`;
  // A drop falling free below the spill, on bowls big enough for it to read as one.
  if (s > 0.4 && r >= 80) out += svg`<ellipse cx="${(a + b) / 2}" cy="${yb + w * 2.4}" rx="${w * 0.42}" ry="${w * 0.52}" fill="url(#g-sp)"/>`;
  return out;
}

/** Ripples spreading from where a stream lands. `t` is seconds; `energy` fades them out once the pour has settled. */
export function rings(x: number, y: number, w: number, t: number, energy = 1): string {
  if (energy <= 0.01) return "";
  return [0, 0.5]
    .map((d) => {
      const u = (t * 0.9 + d) % 1;
      const s = w * (1.2 + u * 4.2);
      return svg`<ellipse cx="${x}" cy="${y}" rx="${s}" ry="${s * K}" fill="none" stroke="#fff" stroke-width="1.5" opacity="${(1 - u) * 0.7 * clamp(energy)}"/>`;
    })
    .join("");
}

/** A stream's light: brighter down its left middle, as on a glass rod. */
function lit(pen: Pen, a: number, b: number): [string, string] {
  const id = pen.id();
  return [
    svg`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${a}" x2="${b}" y1="0" y2="0"><stop offset="0" stop-color="#E89D28"/><stop offset=".34" stop-color="#FAD08A"/><stop offset=".62" stop-color="#E0920F"/><stop offset="1" stop-color="#BF7204"/></linearGradient>`,
    `url(#${id})`,
  ];
}

/**
 * Liquid running over the right lip of the bowl at (x, y, r) and falling to
 * `y2`, `w` wide. `head` is how far its front has fallen; `tail`, once the
 * flow has stopped, how far its back has.
 */
export function pour(pen: Pen, x: number, y: number, r: number, y2: number, w: number, head = 1e9, tail = 0): string {
  const a = x + r + 1.5;
  const yb = Math.min(y2, y + head);
  const L = y + w * 1.1;
  if (yb < y + 2) return "";
  const b = a + w;
  const t = w * 0.1 * clamp((yb - L) / 260);
  const [def, fill] = lit(pen, a, b);
  if (tail > 0) {
    const ya = y + tail;
    if (ya >= yb - w) return "";
    return svg`<path d="M${a + w * 0.5} ${ya - w * 1.6}Q${b} ${ya - w * 0.2} ${b} ${ya + w}V${yb}H${a + t}V${ya + w}Q${a} ${ya - w * 0.2} ${a + w * 0.5} ${ya - w * 1.6}Z" fill="${fill}"/>${def}`;
  }
  const k = x + r - w * 3.2 - 10;
  const yy = y + r * 0.045;
  return svg`<path d="M${k} ${yy}C${x + r - w * 1.3} ${yy - w * 0.1} ${x + r - w * 0.55} ${y - w * 0.5} ${x + r + 1} ${y - w * 0.5}C${x + r + w * 0.8} ${y - w * 0.5} ${b} ${y + w * 0.1} ${b} ${L}L${b - t} ${yb}Q${(a + b) / 2} ${yb + (yb < y2 ? w * 0.9 : w * 0.3)} ${a + t} ${yb}L${a} ${L}C${a} ${y + w * 0.72} ${x + r + 1} ${y + w * 0.42} ${x + r - w * 0.5} ${y + w * 0.42}Z" fill="${fill}"/>${def}`;
}

/** A column of liquid falling straight down, from y1 to y2. */
export function drop(pen: Pen, x: number, y1: number, y2: number, w: number): string {
  if (y2 <= y1) return "";
  const [def, fill] = lit(pen, x - w / 2, x + w / 2);
  return svg`<path d="M${x - w / 2} ${y1}H${x + w / 2}V${y2}Q${x} ${y2 + w * 0.6} ${x - w / 2} ${y2}Z" fill="${fill}"/>${def}`;
}

/** A drop gathering before it falls. */
export const bead = (x: number, y: number, s: number) => svg`<ellipse cx="${x}" cy="${y}" rx="${11 * s}" ry="${13 * s}" fill="url(#g-st)"/>`;

export interface TextStyle {
  w?: number;
  c?: string;
  a?: "start" | "middle" | "end";
  o?: number;
}

/** A label in a drawing, never under the pen's floor. */
export function text(pen: Pen, x: number, y: number, size: number, words: string, { w = 450, c = ink, a = "start", o = 1 }: TextStyle = {}): string {
  if (o <= 0.01) return "";
  return svg`<text x="${x}" y="${y}" font-size="${Math.max(size, pen.floor)}" font-weight="${w}" fill="${c}" text-anchor="${a}" opacity="${o}">${escape(words)}</text>`;
}

/** A damped spring: a little overshoot, then rest. `step` says whether it is still moving. */
export class Spring {
  x: number;
  t: number;
  v = 0;
  constructor(
    x: number,
    public k = 70,
    public c = 11.5
  ) {
    this.x = this.t = x;
  }
  step(dt: number): boolean {
    // Small steps keep a stiff spring steady when frames are slow.
    for (let left = dt; left > 1e-6; left -= 1 / 120) {
      const d = Math.min(left, 1 / 120);
      this.v += (-this.k * (this.x - this.t) - this.c * this.v) * d;
      this.x += this.v * d;
    }
    return Math.abs(this.x - this.t) + Math.abs(this.v) > 0.0004;
  }
  snap() {
    this.x = this.t;
    this.v = 0;
  }
}

/**
 * Calls `frame` once per animation frame with the seconds since the last one,
 * until it returns false or the returned function is called. A long gap, such
 * as a tab in the background, counts as a thirtieth of a second.
 */
export function animate(frame: (dt: number) => boolean): () => void {
  let id = 0;
  let last = 0;
  let live = true;
  const tick = (now: number) => {
    if (!live) return;
    const dt = last ? Math.min((now - last) / 1000, 0.033) : 1 / 60;
    last = now;
    if (frame(dt)) id = requestAnimationFrame(tick);
    else live = false;
  };
  id = requestAnimationFrame(tick);
  return () => {
    live = false;
    cancelAnimationFrame(id);
  };
}

/** CSS pixels per drawing unit for an SVG element with a viewBox. */
export function scaleOf(el: SVGSVGElement): number {
  const vb = el.viewBox.baseVal;
  const w = el.getBoundingClientRect().width;
  return vb && vb.width ? w / vb.width : 1;
}

export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Dollars to the cent, for labels: "$1,960.78". */
export const cents = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Whole dollars: "$1,000,000". */
export const whole = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

/**
 * Advance widths of Ysabeau's printable ASCII characters at 100 px, with
 * tabular figures, measured in Chromium. Widths barely change with weight.
 * Lets a drawing fit its labels the same way on the server and in the browser.
 */
const WIDTHS = [
  25, 28, 45, 63, 52, 67, 69, 26, 38, 38, 47, 55, 28, 38, 26, 39, 52, 52, 52, 52, 52, 52, 52, 52, 52, 52, 26, 28, 54, 55, 54, 37, 88, 68, 59, 65,
  74, 58, 54, 72, 77, 31, 32, 62, 55, 92, 77, 79, 59, 79, 68, 52, 63, 73, 68, 99, 63, 63, 61, 36, 39, 35, 43, 55, 27, 46, 53, 44, 53, 46, 35, 48,
  54, 26, 26, 46, 25, 79, 53, 52, 53, 52, 37, 38, 38, 52, 45, 73, 45, 47, 42, 41, 39, 41, 55,
];

/** How wide `words` is at `size`, in the same units. */
export function textWidth(words: string, size: number): number {
  let w = 0;
  for (const ch of words) {
    const c = ch.charCodeAt(0);
    w += c >= 32 && c < 127 ? WIDTHS[c - 32] : ch === "’" ? 26 : 55;
  }
  return (w / 100) * size;
}

export interface Line {
  words: string;
  size: number;
  w?: number;
  c?: string;
  o?: number;
}

/** The size a line is drawn at: its own, or the pen's floor. */
export const sized = (pen: Pen, size: number) => Math.max(size, pen.floor);

/** Lines of a label stacked from the baseline `y`, each at least `gap` below the last, and never tighter than their size allows. */
export function stack(pen: Pen, x: number, y: number, lines: Line[], { a = "start", gap = 0 }: { a?: "start" | "middle" | "end"; gap?: number } = {}): string {
  let at = y;
  return lines
    .map((l, i) => {
      if (i > 0) at += Math.max(gap, sized(pen, l.size) * 1.22);
      return text(pen, x, at, l.size, l.words, { w: l.w, c: l.c, a, o: l.o });
    })
    .join("");
}

/** The width and height a stack of lines takes. */
export function measure(pen: Pen, lines: Line[], gap = 0): { w: number; h: number } {
  let h = 0;
  let w = 0;
  lines.forEach((l, i) => {
    const s = sized(pen, l.size);
    if (i > 0) h += Math.max(gap, s * 1.22);
    w = Math.max(w, textWidth(l.words, s));
  });
  return { w, h };
}
