/**
 * The home page's pour: the devnet test run of Tue 29 Dec 2026, worked out by
 * simulate(). A $20,000 deposit goes into Raise A, ten times over its cap; what
 * it can't take rolls into Raise B, which reaches its goal; the trickle left
 * over falls the length of the page into the "Back to you" bowl.
 *
 * Everything is a function of time `t` in seconds, so the server can draw the
 * settled picture and the browser any moment of the pour.
 */
import { simulate, toDollars } from "@overflow/math";
import { bead, bowl, cents, clamp, DEEP, drop, fallen, type Line, mix, Pen, pour, rings, smooth, stack, surface, text, textWidth, whole } from "./glass";

/** The roll itself, on Solana Explorer. */
export const HERO_ROLL = "https://explorer.solana.com/tx/5i71DBg7etBmT6Rs49Xy8EZEUDVH4Qrw7xURaEaVd9nHnbWcV21wPsM3BcjhQLrMBhJbUcndj5jgQcDwFGTYZhLf?cluster=devnet";

const usd = (n: number) => BigInt(n) * 1_000_000n;
export const RUN = {
  deposit: usd(20_000),
  raises: [
    { cap: usd(100_000), minimum: usd(50_000), others: usd(1_000_000) },
    { cap: usd(50_000), minimum: usd(50_000), others: usd(40_000) },
  ],
};
const result = simulate(RUN.deposit, RUN.raises, true);
const [stepA, stepB] = result.steps;

export const HERO = {
  deposit: toDollars(RUN.deposit),
  othersA: toDollars(stepA.raise.others),
  capA: toDollars(stepA.raise.cap),
  keptA: toDollars(stepA.invested),
  rolled: toDollars(stepA.refund),
  othersB: toDollars(stepB.raise.others),
  capB: toDollars(stepB.raise.cap),
  minimumB: toDollars(stepB.raise.minimum),
  keptB: toDollars(stepB.invested),
  home: toDollars(result.home),
  /** Raise B's bowl at the end: shares of its cap held by others and by the visitor. */
  endB: { o: toDollars(stepB.raise.others) / toDollars(stepB.total), m: toDollars(stepB.deposit) / toDollars(stepB.total) },
  timesA: Math.floor(toDollars(stepA.total) / toDollars(stepA.raise.cap)),
};

/** A plain sentence of the whole run, for screen readers. */
export const HERO_STORY = `Your ${cents(HERO.deposit)} goes into Raise A, which is ${HERO.timesA} times over its cap and keeps ${cents(HERO.keptA)}. The other ${cents(HERO.rolled)} rolls into Raise B, which reaches its ${whole(HERO.minimumB)} goal and keeps ${cents(HERO.keptB)}. ${cents(HERO.home)} comes back to you.`;

const A = { x: 228, y: 128, r: 172 };
const B = { x: 514, y: 344, r: 172 };
/** When the trickle leaves Raise B: the stream down the page starts here. */
export const TRICKLE_AT = 3.5;
/** After this the pour is still, apart from springs and fading ripples. */
export const HERO_END = 6.2;
/** Where the stream down the page leaves the drawing, in its units. */
export const HERO_LIP = { x: B.x + B.r + 5, y: B.y + 60 };
const TRICKLE_HEAD_START = 20;
export const trickleHasReachedLip = (elapsed: number) => fallen(elapsed) + TRICKLE_HEAD_START >= HERO_LIP.y - B.y;

export type HeroLayout = "wide" | "narrow";
export const HERO_VIEWBOX: Record<HeroLayout, string> = { wide: "0 0 760 590", narrow: "40 0 640 590" };
export const HERO_WIDTH: Record<HeroLayout, number> = { wide: 760, narrow: 640 };

/** Four still moments, for "Show each step" with reduced motion. */
export const HERO_STEPS = [
  { t: 0.92, name: "Everyone else’s money is in" },
  { t: 1.95, name: `Your ${whole(HERO.deposit)} goes into Raise A` },
  { t: 3.3, name: "Its overflow fills Raise B" },
  { t: 99, name: "What is left comes home" },
];

export interface Tilt {
  a: number;
  b: number;
}

/** The picture at time `t`. `ripple` fades the ripples once the pour is over. */
export function heroFrame(pen: Pen, t: number, layout: HeroLayout, tilt: Tilt = { a: 0, b: 0 }, ripple = 1): string {
  const narrow = layout === "narrow";
  const fa = smooth(t / 0.9);
  const fb = (HERO.othersB / HERO.capB) * smooth((t - 0.1) / 0.9);
  const d0 = 1.25;
  const d1 = 2.75;
  const pa = smooth((t - 1.5) / 1.2);
  const o0 = 1.95;
  const pb = smooth((t - 2.3) / 1.6);
  const startB = HERO.othersB / HERO.capB;
  const bs = mix(startB, HERO.endB.o, pb) * (startB ? fb / startB : 0);
  const bm = HERO.endB.m * pb;
  const am = (HERO.keptA / HERO.capA) * pa;
  const ao = (1 - am) * fa;
  const sA = surface(A.y, A.r, 1);
  const sB = surface(B.y, B.r, clamp(bs + bm));
  const w = 23;
  const lx = A.x + A.r + 1.5 + w / 2;
  const late = clamp((HERO_END - 0.6 - t) / 1.2) * ripple;

  let into = "";
  if (t < d0) {
    const g = smooth((t - 0.8) / 0.35);
    if (g > 0.01) into = bead(A.x, -6 + 4 * smooth((t - 0.95) / 0.3), g);
  } else if (t < d1 + 0.5) into = drop(pen, A.x, t < d1 ? -10 : -10 + fallen(t - d1), Math.min(sA, -10 + fallen(t - d0)), w);
  const out = t > o0 ? pour(pen, A.x, A.y, A.r, sB, w, fallen(t - o0) + 30) : "";
  const trickle = t > TRICKLE_AT ? pour(pen, B.x, B.y, B.r, B.y + 66, 7, fallen(t - TRICKLE_AT) + TRICKLE_HEAD_START) : "";
  const seen = (at: number) => smooth((t - at) / 0.5);

  const reached = pb > 0.55;
  const aLines: Line[] = narrow
    ? [
        { words: "Raise A", size: 31, w: 560, o: seen(0.3) },
        { words: `${HERO.timesA} times over`, size: 27, c: "#59625D", o: seen(0.4) },
        { words: `Keeps ${cents(HERO.keptA * pa)}`, size: 28, w: 560, c: DEEP, o: seen(1.4) },
      ]
    : [
        { words: "Raise A", size: 25, w: 560, o: seen(0.3) },
        { words: `${whole(HERO.othersA)} for a ${whole(HERO.capA)} cap`, size: 19, c: "#59625D", o: seen(0.4) },
        { words: `Keeps ${cents(HERO.keptA * pa)} of yours`, size: 20, w: 560, c: DEEP, o: seen(1.4) },
      ];
  const bLines: Line[] = narrow
    ? [
        { words: "Raise B", size: 31, w: 560, o: seen(0.5) },
        { words: reached ? "Goal reached" : `${whole(HERO.minimumB - HERO.othersB)} to go`, size: 27, c: "#59625D", o: seen(0.6) },
        { words: `Keeps ${cents(HERO.keptB * pb)}`, size: 28, w: 560, c: DEEP, o: seen(2.6) },
      ]
    : [
        { words: "Raise B", size: 25, w: 560, o: seen(0.5) },
        { words: reached ? `Reached its ${whole(HERO.minimumB)} goal` : `${whole(HERO.othersB)} of ${whole(HERO.minimumB)}`, size: 19, c: "#59625D", o: seen(0.6) },
        { words: `Keeps ${cents(HERO.keptB * pb)} of yours`, size: 20, w: 560, c: DEEP, o: seen(2.6) },
      ];
  const rolled = cents(HERO.rolled * pb);
  // On a narrow phone the line may not fit at a readable size: then it breaks in two.
  const oneLine = `${cents(HERO.rolled)} rolls on`;
  const fits = lx + 22 + textWidth(oneLine, Math.max(narrow ? 28 : 22, pen.floor)) < (narrow ? 676 : 756);
  const rollsOn = !fits
    ? stack(pen, lx + 22, 238, [
        { words: rolled, size: 28, w: 560, c: DEEP, o: seen(2.2) },
        { words: "rolls on", size: 28, w: 560, c: DEEP, o: seen(2.2) },
      ])
    : text(pen, lx + 22, 238, narrow ? 28 : 22, `${rolled} rolls on`, { c: DEEP, w: 560, o: seen(2.2) });

  return (
    bowl({ ...A, o: ao, m: am, tip: tilt.a, rip: t > 1.6 && t < d1 + 0.4 ? rings(A.x, sA, w * 0.6, t) : "" }) +
    into +
    bowl({ ...B, o: bs, m: bm, tip: tilt.b, rip: t > 2.3 ? rings(lx, sB, w * 0.5, t, late) : "" }) +
    out +
    trickle +
    stack(pen, narrow ? 436 : 452, narrow ? 52 : 62, aLines, { gap: narrow ? 36 : 28 }) +
    rollsOn +
    stack(pen, narrow ? 330 : 322, narrow ? 452 : 446, bLines, { a: "end", gap: narrow ? 36 : 28 })
  );
}

/** The bowl the trickle lands in at the foot of the page. `fill` is 0 to 1, `x` where the stream lands, in its units. */
export const DISH = { W: 440, H: 300, y: 132 };
export const dishRadius = (layout: HeroLayout) => (layout === "narrow" ? 78 : 128);

export function dishFrame(pen: Pen, layout: HeroLayout, x: number, fill: number, tip = 0, t = 0, ripple = 0, shown = fill): string {
  const r = dishRadius(layout);
  const bx = x - (layout === "narrow" ? r * 0.8 : 22);
  const l = clamp(fill, 0, 1.2);
  return (
    bowl({ x: bx, y: DISH.y, r, m: 0.3 * l, tip, rip: l > 0.02 && ripple > 0.01 ? rings(x, surface(DISH.y, r, 0.3 * l), 5, t, ripple) : "" }) +
    stack(
      pen,
      bx - r - 22,
      186,
      [
        { words: "Back to you", size: 25, w: 560 },
        { words: cents(HERO.home * clamp(shown)), size: 22, w: 560, c: DEEP },
      ],
      { a: "end", gap: 32 }
    )
  );
}

/** Where the stream lands in the dish by default, before the page has been measured. */
export const DISH_X: Record<HeroLayout, number> = { wide: 374, narrow: 448 };
