/** Reading Meteora presales for the decisions in `nextAction`. */
import type { Presale } from "./generated/presale";
import type { PresaleTimes } from "./next-action";

/** Start, end and per-buyer minimum, from a decoded presale account. */
export function presaleTimes(presale: Presale): PresaleTimes {
  return {
    start: Number(presale.presaleStartTime),
    end: Number(presale.presaleEndTime),
    buyerMinimum: presale.presaleRegistries[0].buyerMinimumDepositCap,
  };
}
