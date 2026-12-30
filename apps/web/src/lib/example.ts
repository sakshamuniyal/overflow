/**
 * My picks before a wallet is connected: the devnet test run of Tue 29 Dec 2026
 * (the home page's pour), drawn the way My picks draws finished picks and shown
 * as an example.
 */
import { cents, clamp, DEEP, type Line, SLATE } from "./glass";
import { HERO } from "./hero";
import type { Picture } from "./picture";

const INK = "#1A211E";
const head = (words: string): Line => ({ words, size: 25, w: 560, c: INK });
const soft = (words: string): Line => ({ words, size: 19, c: SLATE });
const mine = (words: string): Line => ({ words, size: 20, w: 560, c: DEEP });

export const EXAMPLE = {
  deposit: HERO.deposit,
  reached: HERO.keptA + HERO.keptB,
  keptA: HERO.keptA,
  rolled: HERO.rolled,
  keptB: HERO.keptB,
  home: HERO.home,
  timesA: HERO.timesA,
  minimumB: HERO.minimumB,
};

export const EXAMPLE_PICTURE: Picture = {
  legs: [
    {
      o: 1 - HERO.keptA / HERO.capA,
      m: HERO.keptA / HERO.capA,
      passed: true,
      lines: (k, short) => [
        head("Raise A"),
        soft(short ? `${HERO.timesA} times over` : `${HERO.timesA} times over its cap`),
        mine(`Kept ${cents(HERO.keptA)}`),
        mine(`${cents(HERO.rolled * k)} rolled on`),
      ],
    },
    {
      o: 1 - HERO.keptB / HERO.capB,
      m: HERO.keptB / HERO.capB,
      passed: true,
      lines: (k, short) => [
        head("Raise B"),
        soft(short ? "Reached its goal" : `Reached its $${HERO.minimumB.toLocaleString("en-US")} goal`),
        mine(`Kept ${cents(HERO.keptB)}`),
        mine(`${cents(HERO.home * k)} came back`),
      ],
    },
  ],
  home: {
    m: clamp((HERO.home / HERO.deposit) * 0.85, 0, 0.9),
    op: 1,
    lines: (k) => [
      { words: "Back to you", size: 22, w: 560, c: INK },
      { words: cents(HERO.home * k), size: 21, w: 520, c: DEEP },
    ],
  },
};
