/**
 * The hero's pour, as a function of time.
 *
 * Every amount comes from simulate() in @overflow/math, run on the numbers of
 * the devnet test run. This file only decides when each dollar moves; what
 * moves, and where it ends up, is the maths.
 */
import { simulate, toDollars, type Raise } from "@overflow/math";
import type { Bowl } from "./vessel";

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

/**
 * Drawing coordinates, in the SVG's own units. The bowls step down and to the
 * right as in the logo: the second bowl's centre sits under the first one's
 * lip. On a wide screen the figures sit in the space to the right (`labels`);
 * on a narrow one the drawing is cropped to `narrowWidth` and they go below.
 */
export const VIEW = { width: 560, narrowWidth: 392, height: 520 };
export const BOWLS: [Bowl, Bowl] = [
  { cx: 128, rim: 86, r: 118, gap: 4 },
  { cx: 246, rim: 86 + 1.56 * 118, r: 118, gap: 4 },
];
export const GROUND = 500;
/** Top-left corner of each set of figures on a wide screen. */
export const LABELS = {
  a: { x: 270, y: 64 },
  b: { x: 378, y: BOWLS[1].rim - 22 },
  home: { x: 378, y: GROUND - 34 },
};
/** Width of a stream carrying the whole deposit. */
const FULL_STREAM = 15;

/** Gravity and the speed a stream leaves its lip at, in units per second. */
export const FALL = { g: 2600, v0: 700 };
export function fallTime(height: number): number {
  const { g, v0 } = FALL;
  return (-v0 + Math.sqrt(v0 * v0 + 2 * g * Math.max(height, 0))) / g;
}

const A = result.steps[0];
const B = result.steps[1];
const dollars = {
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
export { dollars };

/** Room left in Raise B before the backer's money arrives. */
const roomB = Math.max(dollars.capB - dollars.othersB, 0);
/** Of what arrives after B is full: the share B keeps, and the share that runs home. */
const extraB = dollars.rolled - roomB;
const keepShare = extraB > 0 ? (dollars.keptB - roomB) / extraB : 0;
const homeShare = extraB > 0 ? dollars.home / extraB : 0;

/** Dollars per second while the backer's money is moving. */
const RATE = dollars.deposit / 1.5;

const easeInOut = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const between = (t: number, start: number, length: number) =>
  Math.min(Math.max((t - start) / length, 0), 1);

/** One stream: where it leaves, where it lands, when, and how wide. */
export interface Stream {
  x: number;
  from: number;
  to: number;
  start: number;
  end: number;
  width: number;
  /** Which bowl it lands in, or "ground". */
  into: 0 | 1 | "ground";
}

// When things happen, in seconds from the start.
const fillStart = 0.15;
const fillLength = 1.0;
const depositLeaves = 1.35;
const depositFrom = -12;
const depositLands = depositLeaves + fallTime(BOWLS[0].rim - depositFrom);
const depositLength = dollars.deposit / RATE;
/** A keeps the first dollars that arrive; after that, A overflows. */
const overflowAStarts = depositLands + dollars.keptA / RATE;
const overflowAEnds = depositLands + depositLength;
const fallAB = fallTime(BOWLS[1].rim + 6 - BOWLS[0].rim);
const intoB = overflowAStarts + fallAB;
const bFullAt = intoB + roomB / RATE;
const intoBEnds = overflowAEnds + fallAB;
const fallHome = fallTime(GROUND - BOWLS[1].rim);

export const STREAMS: Stream[] = [
  {
    x: BOWLS[0].cx - 44,
    from: depositFrom,
    to: BOWLS[0].rim,
    start: depositLeaves,
    end: depositLeaves + depositLength,
    width: FULL_STREAM,
    into: 0,
  },
  {
    x: BOWLS[0].cx + BOWLS[0].r - FULL_STREAM / 2,
    from: BOWLS[0].rim - 1,
    to: BOWLS[1].rim,
    start: overflowAStarts,
    end: overflowAEnds,
    width: FULL_STREAM,
    into: 1,
  },
  {
    x: BOWLS[1].cx + BOWLS[1].r - (FULL_STREAM * homeShare) / 2,
    from: BOWLS[1].rim - 1,
    to: GROUND,
    start: bFullAt,
    end: intoBEnds,
    width: FULL_STREAM * homeShare,
    into: "ground",
  },
];

/** When the last drop lands. The loop runs on until the surfaces are calm. */
export const DURATION = intoBEnds + fallHome;

/** Where the money is at time `t`. Fractions are of each bowl's cap. */
export interface Moment {
  /** Everyone else's money, and the backer's, in each bowl. */
  others: [number, number];
  yours: [number, number];
  /** The backer's dollars: put into A, kept by A, rolled on, kept by B, home. */
  figures: { inA: number; keptA: number; rolled: number; inB: number; keptB: number; home: number };
  /** Has Raise B reached the minimum it needs? */
  bReached: boolean;
}

const reachedB = (t: number) => Math.min(Math.max((t - intoB) * RATE, 0), dollars.rolled);

export function momentAt(t: number): Moment {
  const fill = easeInOut(between(t, fillStart, fillLength));

  const inA = dollars.deposit * between(t, depositLands, depositLength);
  const keptA = Math.min(inA, dollars.keptA);
  const rolled = Math.max(inA - dollars.keptA, 0);

  // What has reached B: the overflow from A, a fall later.
  const inB = reachedB(t);
  const beforeFull = Math.min(inB, roomB);
  const afterFull = Math.max(inB - roomB, 0);
  const keptB = beforeFull + afterFull * keepShare;
  // What has reached home: B's overflow, a fall later.
  const home = Math.max(reachedB(t - fallHome) - roomB, 0) * homeShare;

  // Bowl A is brim-full from the start: others are ten times over its cap.
  // As the backer's kept dollars settle in, everyone else's share shrinks to match.
  const othersA = fill * (1 - keptA / dollars.capA);
  const othersB = (fill * dollars.othersB - afterFull * keepShare) / dollars.capB;

  return {
    others: [othersA, Math.max(othersB, 0)],
    yours: [keptA / dollars.capA, keptB / dollars.capB],
    figures: { inA, keptA, rolled, inB, keptB, home },
    bReached: dollars.othersB + inB >= dollars.minimumB - 0.005,
  };
}

/** The settled state, for the server render, for no JavaScript and for reduced motion. */
export const SETTLED = momentAt(DURATION + 1);

/** The still frames shown one at a time when motion is reduced. */
export const STEPS = [fillStart + fillLength + 0.1, depositLands + 0.6, bFullAt + 0.35, DURATION + 1];

/** Is Raise A over its cap at time `t`? It is from the moment others' money is in. */
export const aOverCap = (t: number) => t >= fillStart + fillLength * 0.6;
