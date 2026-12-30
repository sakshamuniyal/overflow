import { refundOf, simulate } from "@overflow/math";
import type { RaiseView } from "./chain";
import { duration, money, when } from "./format";

export type Phase = "upcoming" | "open" | "closed";

export const phaseOf = (r: RaiseView, now: number): Phase => (now < r.start ? "upcoming" : now < r.end ? "open" : "closed");

export const raiseName = (r: Pick<RaiseView, "number">) => `Raise ${r.number}`;

/** "4" for four times over the cap, "1.6" for 1.6 times. */
export function times(offered: bigint, cap: bigint): string {
  const tenths = Number((offered * 10n) / cap);
  return tenths % 10 === 0 ? String(tenths / 10) : (tenths / 10).toFixed(1);
}

/** Cents a raise would keep of each dollar if it closed with `offered` in it. */
const keepsOfEachDollar = (r: RaiseView) => Number((r.cap * 100n) / r.offered);

/** Where a raise stands, in a sentence, with its figures in full. */
export function standing(r: RaiseView, phase: Phase): string {
  const offered = money(r.offered, { short: true });
  const cap = money(r.cap, { short: true });
  const minimum = money(r.minimum, { short: true });
  if (phase === "closed") {
    // Shown under the "Closed" heading, so it doesn't say "closed" again.
    if (r.offered < r.minimum) return `${offered} offered, short of its ${minimum} minimum, so every deposit came back.`;
    if (r.offered > r.cap)
      return `${offered} offered for a ${cap} cap, so it kept ${keepsOfEachDollar(r)} cents of each dollar and sent the rest back.`;
    return `${offered} offered, within its cap, so it kept every deposit.`;
  }
  if (r.offered > r.cap)
    return `${offered} offered for a ${cap} cap, ${times(r.offered, r.cap)} times over. If it closed now, it would keep ${keepsOfEachDollar(r)} cents of each dollar and send the rest back.`;
  if (r.offered < r.minimum)
    return `${offered} of the ${minimum} it needs. If it closed short, every deposit would come back.`;
  return `${offered} offered for a ${cap} cap. It has reached its ${minimum} minimum.`;
}

/** What this raise would send back from `deposit` if it closed as it stands, with the deposit in. */
export const refundIfClosedNow = (r: RaiseView, deposit: bigint) =>
  refundOf({ cap: r.cap, minimum: r.minimum, others: r.offered }, deposit);

/** What to say when no raise is open: when the next one opens, or plainly that none is on its way yet. */
export function noneOpen(raises: RaiseView[], now: number): string {
  const next = raises.filter((r) => phaseOf(r, now) === "upcoming").sort((a, b) => a.start - b.start)[0];
  return next
    ? `No raise is open right now. The next one, ${raiseName(next)}, opens ${when(next.start)}, in ${duration(next.start - now)}.`
    : "No raise is open right now, and none is waiting to open. New test raises open automatically every 30 minutes or so, so check back soon.";
}

/** A shorter standing, for the smaller bowls and the list. */
export function brief(r: RaiseView, phase: Phase): string {
  if (phase === "closed") return standing(r, phase);
  const min = money(r.minimum, { short: true });
  if (r.offered > r.cap) return `${times(r.offered, r.cap)} times over. It would keep ${keepsOfEachDollar(r)} cents of each dollar.`;
  if (r.offered < r.minimum) return `${money(r.minimum - r.offered, { short: true })} to go. It has ${money(r.offered, { short: true })} of the ${min} it needs.`;
  return `It has reached its ${min} goal, with room for ${money(r.cap - r.offered, { short: true })} more.`;
}

/** One line for a row in Rank your raises. */
export function offeredLine(r: RaiseView): string {
  const offered = money(r.offered, { short: true });
  const cap = money(r.cap, { short: true });
  const min = money(r.minimum, { short: true });
  if (r.offered > r.cap) return `${offered} offered for a ${cap} cap, ${times(r.offered, r.cap)} times over.`;
  if (r.offered < r.minimum) return `${offered} of the ${min} it needs.`;
  return `${offered} offered for a ${cap} cap, past its ${min} goal.`;
}

/** The first of a starter pair needs this long left: time to read, connect and sign. */
const STARTER_LEAD = 5 * 60;
const asMath = (r: RaiseView) => ({ cap: r.cap, minimum: r.minimum, others: r.offered });

/**
 * Two raises to try for someone new: the open raise over its cap that closes
 * soonest, with at least five minutes left, then the next to close after it
 * that is short of its minimum and would reach it once this deposit's refund
 * rolls in, worked out with simulate(). Undefined when no pair fits.
 */
export function starterPair(open: RaiseView[], now: number, deposit: bigint | null): [RaiseView, RaiseView] | undefined {
  if (deposit === null || deposit <= 0n) return undefined;
  const byClose = [...open].sort((a, b) => a.end - b.end);
  const first = byClose.find((r) => r.offered > r.cap && r.end - now >= STARTER_LEAD);
  if (!first) return undefined;
  const second = byClose.find(
    (r) => r.end > first.end && r.offered < r.minimum && simulate(deposit, [asMath(first), asMath(r)], true).steps[1].outcome !== "failed"
  );
  return second ? [first, second] : undefined;
}
