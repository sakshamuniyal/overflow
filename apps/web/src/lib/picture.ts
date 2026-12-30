/**
 * My picks, drawn: each pick's bowl as it stands on devnet, a dotted trail
 * where money has moved on, and the wallet. When the page sees a refund roll,
 * the drawing plays the roll from what it showed before to what is true now.
 */
import {
  animate,
  bowl,
  clamp,
  DEEP,
  fallen,
  type Line,
  mix,
  Pen,
  pour,
  reducedMotion,
  rings,
  smooth,
  Spring,
  stack,
  surface,
  textWidth,
} from "./glass";
import { type Cascade, labelAt, labelScale, type Layout, place, type Spot } from "./stage";

export interface PickBowl {
  /** Shares of the cap: everyone else's, and the backer's. */
  o: number;
  m: number;
  /** The label. `k` runs from 0 to 1 as money arrives, for amounts that count up. */
  lines: (k: number, short: boolean) => Line[];
  /** Money has gone on from here, to the next pick or home. */
  passed: boolean;
}

export interface Picture {
  legs: PickBowl[];
  home: { m: number; op: number; lines: (k: number, short: boolean) => Line[] };
}

/** A refund moving from one pick to the next, or home when `to` is the number of picks. */
export interface Roll {
  before: Picture;
  from: number;
  to: number;
}

export const PICKS_DESIGN: { wide: Cascade; narrow: Cascade } = {
  wide: { W: 760, r: 184, dy: 252, home: 62, top: 66, pad: 22, dx: 1.49, alternate: true },
  narrow: { W: 440, r: 112, dy: 160, home: 44, top: 40, pad: 6, dx: 1.6, alternate: true, overhang: 14 },
};

const GAP = 28;
const stream = (r: number) => r * 0.15;
/** Seconds the roll takes before the drawing rests. */
const ROLL_SECONDS = 4.3;

interface Frame {
  o: number[];
  m: number[];
  tip: number[];
  home: { m: number; op: number };
  t: number;
  roll?: Roll;
}

function layoutOf(pen: Pen, c: Cascade, pictures: Picture[], short: boolean): Layout {
  const n = pictures[0].legs.length;
  return place(c, pen, n, {
    // The widest label any of the pictures gives each pick, so nothing moves mid-roll.
    leg: (i, q) => mergeWidest(pictures.map((p) => p.legs[i].lines(1, short))).map((l) => ({ ...l, size: l.size * q })),
    home: () => mergeWidest(pictures.map((p) => p.home.lines(1, short))),
    gap: GAP,
  });
}

/** Line by line, the longest of several labels, so a layout leaves room for each. */
function mergeWidest(labels: Line[][]): Line[] {
  const n = Math.max(...labels.map((l) => l.length));
  return Array.from({ length: n }, (_, i) =>
    labels
      .map((l) => l[i])
      .filter(Boolean)
      .reduce((a, b) => (textWidth(b.words, b.size) > textWidth(a.words, a.size) ? b : a))
  );
}

function draw(pen: Pen, layout: Layout, pic: Picture, f: Frame, short: boolean): string {
  const n = pic.legs.length;
  const spots = layout.spots;
  const homeSpot = spots[n];
  const at = (i: number): Spot => spots[i];
  const level = (i: number) => (i === n ? clamp(f.home.m) : clamp(f.o[i] + f.m[i]));
  const surf = (i: number) => surface(at(i).y, at(i).r, level(i));
  const roll = f.roll;
  const t = f.t;
  let art = "";
  let words = "";
  let over = "";

  // Where a stream leaves a bowl: just past its right lip.
  const lip = (b: Spot) => b.x + b.r + 1.5 + stream(b.r) / 2;

  pic.legs.forEach((leg, i) => {
    const b = at(i);
    const into = roll && roll.to === i;
    const rip = into && t > 2 && t < 3.7 ? rings(lip(at(roll.from)), surf(i), stream(b.r) * 0.55, t) : "";
    art += bowl({ x: b.x, y: b.y, r: b.r, o: clamp(f.o[i]), m: clamp(f.m[i]), tip: f.tip[i], rip });
    // The label: before the roll reaches it, the old one.
    const q = labelScale(b.r);
    let lines: Line[];
    if (roll && roll.from === i) lines = t < 1.7 ? roll.before.legs[i].lines(1, short) : leg.lines(smooth((t - 1.95) / 1.5), short);
    else if (roll && roll.to === i) {
      const k = smooth((t - 1.95) / 1.5);
      lines = k < 0.02 ? roll.before.legs[i].lines(1, short) : leg.lines(k, short);
    } else lines = leg.lines(1, short);
    const spot = labelAt(b, stream(b.r));
    words += stack(
      pen,
      spot.x,
      spot.y,
      lines.map((l) => ({ ...l, size: l.size * q })),
      { gap: GAP * q, a: spot.a }
    );
  });

  // The wallet.
  const into = roll && roll.to === n;
  const last = at(n - 1);
  art += bowl({
    x: homeSpot.x,
    y: homeSpot.y,
    r: homeSpot.r,
    m: clamp(f.home.m),
    op: f.home.op,
    tip: f.tip[n],
    rip: into && t > 2 && t < 3.7 ? rings(lip(last), surf(n), stream(last.r) * 0.45, t) : "",
  });
  const homeLines = into && smooth((t - 1.95) / 1.5) < 0.02 ? roll.before.home.lines(1, short) : pic.home.lines(into ? smooth((t - 1.95) / 1.5) : 1, short);
  words += stack(pen, homeSpot.x - homeSpot.r - 16, homeSpot.y + 36, homeLines, { a: "end", gap: 26 });

  // Trails where money has gone on, and the stream while a roll plays.
  pic.legs.forEach((leg, i) => {
    if (!leg.passed) return;
    const b = at(i);
    const x = lip(b);
    const playing = roll && roll.from === i;
    const o = playing ? smooth((t - 3.6) / 0.5) : 1;
    if (o > 0.01) over += `<path d="M${x} ${b.y + 26}V${surf(i + 1) - 16}" stroke="${DEEP}" stroke-width="2" stroke-dasharray=".1 9" stroke-linecap="round" opacity="${o}"/>`;
  });
  if (roll) {
    const b = at(roll.from);
    const st = t - 1.45;
    const en = t - 3.0;
    if (st > 0 && en < 0.6) over += pour(pen, b.x, b.y, b.r, surf(roll.to), stream(b.r), fallen(st) + 24, en > 0 ? fallen(en) + 1 : 0);
  }
  return art + over + words;
}

/** The drawing on My picks, written straight into its SVG element. */
export class PicksArt {
  private pen: Pen;
  private pic?: Picture;
  private roll?: Roll;
  private stop?: () => void;
  private t = ROLL_SECONDS;
  private tips: Spring[] = [0, 1, 2, 3].map(() => new Spring(0, 55, 5));
  private kicked = 0;
  private drawn = "";
  private fit?: { pic: Picture; before?: Picture; short: boolean; layout: Layout };

  constructor(
    private el: SVGSVGElement,
    id: string
  ) {
    this.pen = new Pen(id);
  }

  private get narrow() {
    return window.matchMedia("(max-width: 900px)").matches;
  }

  private design() {
    return this.narrow ? PICKS_DESIGN.narrow : PICKS_DESIGN.wide;
  }

  /** Shows a picture at rest. */
  show(pic: Picture) {
    this.pic = pic;
    if (this.stop) return; // A roll is playing; it ends on this picture.
    this.roll = undefined;
    this.t = ROLL_SECONDS;
    this.paint();
  }

  /** Plays a refund moving from `roll.from` to `roll.to`, ending on `pic`. */
  play(pic: Picture, roll: Roll) {
    this.pic = pic;
    this.roll = roll;
    this.t = 0;
    this.kicked = 0;
    this.tips.forEach((s) => s.snap());
    if (reducedMotion() || !this.visible()) {
      this.t = ROLL_SECONDS;
      this.roll = undefined;
      this.paint();
      return;
    }
    this.stop?.();
    this.stop = animate((dt) => {
      this.t += dt;
      const r = this.roll;
      if (r && this.t > 1.5 && this.kicked < 1) {
        this.kicked = 1;
        this.tips[r.from].v = 24;
      }
      if (r && this.t > 2 && this.kicked < 2) {
        this.kicked = 2;
        this.tips[Math.min(r.to, 3)].v = -40;
      }
      let moving = false;
      this.tips.forEach((s) => (moving = s.step(dt) || moving));
      const go = (this.t < ROLL_SECONDS || moving) && this.el.isConnected && this.visible();
      if (!go) {
        this.stop = undefined;
        this.roll = undefined;
        this.t = ROLL_SECONDS;
        this.tips.forEach((s) => s.snap());
      }
      this.paint();
      return go;
    });
  }

  resize() {
    this.fit = undefined;
    if (!this.stop) this.paint();
  }

  dispose() {
    this.stop?.();
    this.stop = undefined;
  }

  private visible() {
    const box = this.el.getBoundingClientRect();
    return box.width > 0 && box.bottom > 0 && box.top < window.innerHeight;
  }

  private paint() {
    const pic = this.pic;
    if (!pic || pic.legs.length === 0) {
      this.el.innerHTML = this.drawn = "";
      return;
    }
    const roll = this.roll;
    // The layout holds still through a roll: it is worked out once, not every frame.
    let fit = this.fit;
    if (!fit || fit.pic !== pic || fit.before !== roll?.before) {
      const c = this.design();
      const short = this.narrow;
      const width = this.el.getBoundingClientRect().width;
      this.pen.begin(width > 0 ? width / c.W : undefined);
      fit = this.fit = { pic, before: roll?.before, short, layout: layoutOf(this.pen, c, roll ? [pic, roll.before] : [pic], short) };
      const box = `0 0 ${c.W} ${Math.ceil(fit.layout.H)}`;
      if (this.el.getAttribute("viewBox") !== box) this.el.setAttribute("viewBox", box);
    }
    const { layout, short } = fit;
    const t = this.t;
    const n = pic.legs.length;
    const f: Frame = { o: [], m: [], tip: [], home: { m: pic.home.m, op: pic.home.op }, t, roll };
    pic.legs.forEach((leg, i) => {
      let o = leg.o;
      let m = leg.m;
      if (roll && (roll.from === i || roll.to === i)) {
        const was = roll.before.legs[i];
        const k = roll.from === i ? smooth((t - 1.7) / 1.5) : smooth((t - 1.95) / 1.5);
        o = mix(was.o, leg.o, k);
        m = mix(was.m, leg.m, k);
        // A raise that was over its cap looks it, until the extra has poured out.
        if (roll.from === i && was.o + was.m > 0.995) {
          const extra = 0.12 * (1 - smooth((t - 1.6) / 1.4));
          o -= extra;
          m += extra;
        }
      }
      f.o.push(o);
      f.m.push(m);
      const lean = roll && roll.from === i && t > 1.1 && t < 1.5 ? -2.2 * Math.sin((Math.PI * (t - 1.1)) / 0.4) : 0;
      f.tip.push(this.tips[i].x + lean);
    });
    f.tip.push(this.tips[Math.min(n, 3)].x);
    if (roll && roll.to === n) {
      const k = smooth((t - 1.95) / 1.5);
      f.home = { m: mix(roll.before.home.m, pic.home.m, k), op: mix(roll.before.home.op, pic.home.op, k) };
    }
    this.pen.begin();
    const html = draw(this.pen, layout, pic, f, short);
    // A read that changed nothing leaves the drawing alone.
    if (html !== this.drawn) this.el.innerHTML = this.drawn = html;
  }
}
