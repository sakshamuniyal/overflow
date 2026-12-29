/**
 * The exact refund maths, shared by the website, the bot and the tests.
 *
 * Amounts are bigints in millionths of a dollar, like the 6-decimal test token,
 * and division rounds down, as the on-chain program does. Plain floating point
 * gets the second reference refund in docs/WEB.md wrong in its last digit, so
 * keep this in bigint. Checked by tests/sim-math.test.ts against the real
 * program and against settle() in web/index.html.
 */

export const DECIMALS = 6;
export const ONE_DOLLAR = 10n ** BigInt(DECIMALS);

export interface Raise {
  /** The most the raise accepts. */
  cap: bigint;
  /** Below this the raise fails and everyone gets their money back. */
  minimum: bigint;
  /** Offered by everyone else. */
  others: bigint;
}

export type Outcome = "failed" | "filled" | "oversubscribed";

export function outcomeOf(raise: Raise, total: bigint): Outcome {
  if (total < raise.minimum) return "failed";
  return total > raise.cap ? "oversubscribed" : "filled";
}

/** What comes back to a backer who put `deposit` into `raise`. */
export function refundOf(raise: Raise, deposit: bigint): bigint {
  const total = raise.others + deposit; // total includes this backer's deposit
  if (total < raise.minimum) return deposit; // raise failed
  if (total > raise.cap) return (deposit * (total - raise.cap)) / total;
  return 0n;
}

export interface Step {
  raise: Raise;
  /** What this backer put in: 0 if their money never reached this raise. */
  deposit: bigint;
  /** Everything offered, this backer included. */
  total: bigint;
  outcome: Outcome;
  refund: bigint;
  /** What this backer bought: deposit minus refund. */
  invested: bigint;
}

export interface Result {
  steps: Step[];
  invested: bigint;
  /** Back in the backer's wallet at the end. */
  home: bigint;
}

/**
 * Today: the deposit goes into the first raise and its refund goes home.
 * With Overflow: each refund goes into the next raise, and the last goes home.
 */
export function simulate(deposit: bigint, raises: Raise[], overflow: boolean): Result {
  let carry = deposit;
  const steps = raises.map((raise, i): Step => {
    const put = i === 0 || overflow ? carry : 0n;
    const refund = refundOf(raise, put);
    if (put > 0n) carry = refund;
    const total = raise.others + put;
    return { raise, deposit: put, total, outcome: outcomeOf(raise, total), refund, invested: put - refund };
  });
  return { steps, invested: deposit - carry, home: carry };
}

/**
 * Reads what someone typed: "20,000", "$1.5k", "7.9m". Exact, rounded down to
 * a millionth of a dollar. Returns null if it is not an amount.
 */
export function parseDollars(text: string): bigint | null {
  const m = /^(\d*)(?:\.(\d*))?([km])?$/.exec(text.trim().toLowerCase().replace(/[$,_\s]/g, ""));
  if (!m) return null;
  const [, whole, frac = "", suffix] = m;
  if (!whole && !frac) return null;
  const scale = suffix === "m" ? 1_000_000n : suffix === "k" ? 1_000n : 1n;
  return (BigInt((whole || "0") + frac) * scale * ONE_DOLLAR) / 10n ** BigInt(frac.length);
}

/** For display and animation only. Never feed this back into the maths. */
export const toDollars = (units: bigint) => Number(units) / Number(ONE_DOLLAR);
