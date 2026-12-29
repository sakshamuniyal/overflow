/**
 * The hero’s pour, as a function of time.
 *
 * Every amount comes from simulate() in @overflow/math, run on the numbers of
 * the devnet test run. This file only decides where the vessels sit and when
 * each dollar moves; what moves, and where it ends up, is the maths.
 */
import { simulate, toDollars, type Raise } from "@overflow/math";
import { bowl, dish, rimHalf, surfaceY, type Vessel } from "./vessel";

const usd = (n: number) => BigInt(n) * 1_000_000n;

/** The devnet test run of 29 Dec 2026 (scripts/demo-setup.ts). Test money. */
export const RUN = {
  deposit: usd(20_000),
  raises: [
    { cap: usd(100_000), minimum: usd(50_000), others: usd(1_000_000) },
    { cap: usd(50_000), minimum: usd(50_000), others: usd(40_000) },
  ] satisfies Raise[],
};

export const result = simulate(RUN.deposit, RUN.raises, true);

const A = result.steps[0];
const B = result.steps[1];
export const dollars = {
  deposit: toDollars(RUN.deposit),
  keptA: toDollars(A.invested),
  rolled: toDollars(A.refund),
  othersA: toDollars(A.raise.others),
  capA: toDollars(A.raise.cap),
  othersB: toDollars(B.raise.others),
  capB: toDollars(B.raise.cap),
  minimumB: toDollars(B.raise.minimum),
  keptB: toDollars(B.invested),
  home: toDollars(result.home),
};

/** Room left in Raise B before the backer’s money arrives. */
const roomB = Math.max(dollars.capB - dollars.othersB, 0);
/** Of what arrives after B is full: the share B keeps, and the share that runs home. */
const extraB = dollars.rolled - roomB;
const keepShare = extraB > 0 ? (dollars.keptB - roomB) / extraB : 0;
const homeShare = extraB > 0 ? dollars.home / extraB : 0;

/** Dollars per second while the backer’s money is moving. */
const RATE = dollars.deposit / 1.5;

/** Gravity and the speed a stream leaves its lip at, in drawing units (about a pixel) per second. */
export const FALL = { g: 2600, v0: 700 };
export function fallTime(height: number): number {
  const { g, v0 } = FALL;
  return (-v0 + Math.sqrt(v0 * v0 + 2 * g * Math.max(height, 0))) / g;
}

const easeInOut = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const between = (t: number, start: number, length: number) =>
  Math.min(Math.max((t - start) / length, 0), 1);

// When things happen, in seconds from the start, whatever the layout.
const FILL_START = 0.15;
const FILL_LENGTH = 1.0;
const DEPOSIT_LEAVES = 1.35;
const DEPOSIT_FROM = -12;
const DEPOSIT_LENGTH = dollars.deposit / RATE;

/** Is Raise A over its cap at time `t`? It is from the moment others' money is in. */
export const aOverCap = (t: number) => t >= FILL_START + FILL_LENGTH * 0.6;

/** One stream: where it leaves, when, how wide, and which vessel it lands in. */
export interface Stream {
  /** Its centre line. */
  x: number;
  /** Where it starts falling. */
  from: number;
  start: number;
  end: number;
  width: number;
  into: 0 | 1 | 2;
  /** For an overflow: the top of the wall it spills over, how far it clears it, and how thick it is there. */
  lip?: { x: number; y: number; clear: number; sheet: number };
}

/** Where the money is at time `t`. */
export interface Moment {
  /** Everyone else’s money in each raise, as a fraction of its cap. */
  others: [number, number];
  /** The backer’s money in each raise, as a fraction of its cap, and in the dish, as a fraction of the deposit. */
  yours: [number, number, number];
  /** The backer’s dollars: put into A, kept by A, rolled on, kept by B, home. */
  figures: { inA: number; keptA: number; rolled: number; inB: number; keptB: number; home: number };
  /** Has Raise B reached the minimum it needs? */
  bReached: boolean;
}

export interface Point {
  x: number;
  y: number;
}

export interface Layout {
  view: { width: number; height: number };
  /** Raise A, Raise B, and the dish that money comes home to. */
  vessels: [Vessel, Vessel, Vessel];
  /** The deposit into A, A’s overflow into B, B’s overflow home. */
  streams: [Stream, Stream, Stream];
  /** Top-left corner of each set of figures, beside its vessel. */
  labels: { a: Point; b: Point; home: Point };
  /** When the last drop lands. The loop runs on until the surfaces are calm. */
  duration: number;
  /** The still frames shown one at a time when motion is reduced. */
  steps: number[];
  momentAt(t: number): Moment;
  /** The settled state, for the server render, for no JavaScript and for reduced motion. */
  settled: Moment;
}

/** What a layout decides: sizes and heights. Everything else follows from the money. */
interface Plan {
  view: { width: number; height: number };
  /** Radius of each raise’s bowl, and the gap between its wall and the liquid. */
  r: number;
  gap: number;
  /** Rim heights of Raise A, Raise B and the dish. */
  rims: [number, number, number];
  dish: { half: number; depth: number; gap: number };
  /** Width of a stream carrying the whole deposit. */
  stream: number;
  /** Space between the top of a wall and the stream spilling over it. */
  clear: number;
  /** Space between a stream or vessel and the figures beside it. */
  labelGap: number;
  /** How far the figures' first line starts above the rim. */
  labelRise: number;
}

function build(p: Plan): Layout {
  // The vessels step down and to the right, as in the logo. Each overflow
  // falls just outside its raise’s rim and lands left of the next one’s centre.
  const a = bowl(p.r + 1, p.rims[0], p.r, p.gap);
  const xAB = a.cx + p.r + p.clear + p.stream / 2;
  const b = bowl(xAB + 0.2 * p.r, p.rims[1], p.r, p.gap);
  const homeWidth = p.stream * homeShare;
  const xHome = b.cx + p.r + p.clear + homeWidth / 2;
  const d = dish(xHome - 0.25 * p.dish.half, p.rims[2], p.dish.half, p.dish.depth, p.dish.gap);
  const sheet = (w: number) => Math.min(Math.max(w * 0.3, 1.2), 2.5);

  const depositLands = DEPOSIT_LEAVES + fallTime(a.rim - DEPOSIT_FROM);
  /** A keeps the first dollars that arrive; after that, A overflows. */
  const overflowAStarts = depositLands + dollars.keptA / RATE;
  const overflowAEnds = depositLands + DEPOSIT_LENGTH;
  const fallAB = fallTime(surfaceY(b, dollars.othersB / dollars.capB) - a.rim);
  const intoB = overflowAStarts + fallAB;
  const bFullAt = intoB + roomB / RATE;
  const intoBEnds = overflowAEnds + fallAB;
  const fallHome = fallTime(surfaceY(d, 0) - b.rim);
  const duration = intoBEnds + fallHome;

  const streams: Layout["streams"] = [
    {
      x: a.cx - 0.37 * p.r,
      from: DEPOSIT_FROM,
      start: DEPOSIT_LEAVES,
      end: DEPOSIT_LEAVES + DEPOSIT_LENGTH,
      width: p.stream,
      into: 0,
    },
    {
      x: xAB,
      from: a.rim,
      start: overflowAStarts,
      end: overflowAEnds,
      width: p.stream,
      into: 1,
      lip: { x: a.cx + rimHalf(a), y: a.rim, clear: p.clear, sheet: sheet(p.stream) },
    },
    {
      x: xHome,
      from: b.rim,
      start: bFullAt,
      end: intoBEnds,
      width: homeWidth,
      into: 2,
      lip: { x: b.cx + rimHalf(b), y: b.rim, clear: p.clear, sheet: sheet(homeWidth) },
    },
  ];

  const reachedB = (t: number) => Math.min(Math.max((t - intoB) * RATE, 0), dollars.rolled);

  function momentAt(t: number): Moment {
    const fill = easeInOut(between(t, FILL_START, FILL_LENGTH));

    const inA = dollars.deposit * between(t, depositLands, DEPOSIT_LENGTH);
    const keptA = Math.min(inA, dollars.keptA);
    const rolled = Math.max(inA - dollars.keptA, 0);

    // What has reached B: the overflow from A, a fall later.
    const inB = reachedB(t);
    const beforeFull = Math.min(inB, roomB);
    const afterFull = Math.max(inB - roomB, 0);
    const keptB = beforeFull + afterFull * keepShare;
    // What has reached home: B’s overflow, a fall later.
    const home = Math.max(reachedB(t - fallHome) - roomB, 0) * homeShare;

    // Bowl A is brim-full from the start: others are ten times over its cap.
    // As the backer’s kept dollars settle in, everyone else’s share shrinks to match.
    const othersA = fill * (1 - keptA / dollars.capA);
    const othersB = (fill * dollars.othersB - afterFull * keepShare) / dollars.capB;

    return {
      others: [othersA, Math.max(othersB, 0)],
      // The dish holds the whole deposit, so what comes home fills it by its share of that.
      yours: [keptA / dollars.capA, keptB / dollars.capB, home / dollars.deposit],
      figures: { inA, keptA, rolled, inB, keptB, home },
      bReached: dollars.othersB + inB >= dollars.minimumB - 0.005,
    };
  }

  const label = (x: number, rim: number): Point => ({ x, y: rim - p.labelRise });
  return {
    view: p.view,
    vessels: [a, b, d],
    streams,
    labels: {
      a: label(xAB + p.stream / 2 + p.labelGap, a.rim),
      b: label(xHome + homeWidth / 2 + p.labelGap, b.rim),
      home: label(d.cx + rimHalf(d) + p.labelGap, d.rim),
    },
    duration,
    steps: [FILL_START + FILL_LENGTH + 0.1, depositLands + 0.6, bFullAt + 0.35, duration + 1],
    momentAt,
    settled: momentAt(duration + 1),
  };
}

/**
 * Two drawings of the same pour, in units of about a pixel at the width each
 * is drawn for. On a phone the figures beside each vessel wrap onto more
 * lines, so the vessels are smaller and sit further apart; from 32rem the
 * wide one takes over. The heights leave room for the figures down to a
 * 360-pixel screen.
 */
export const NARROW = build({
  view: { width: 342, height: 412 },
  r: 56,
  gap: 3,
  rims: [46, 224, 376],
  dish: { half: 32, depth: 14, gap: 2 },
  stream: 9,
  clear: 2.5,
  labelGap: 13,
  labelRise: 22,
});

export const WIDE = build({
  view: { width: 640, height: 462 },
  r: 128,
  gap: 4,
  rims: [58, 244, 420],
  dish: { half: 76, depth: 26, gap: 3 },
  stream: 14,
  clear: 3,
  labelGap: 20,
  labelRise: 26,
});
