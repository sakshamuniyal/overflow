/**
 * Why a transaction failed, in plain words. The programs only return numbers,
 * so the ones a visitor can meet are written out here; anything else is
 * reported with its number so it can be looked up.
 */
import type { Instruction } from "@solana/kit";
import { OVERFLOW_PROGRAM_ADDRESS, overflowErrorName, PRESALE_PROGRAM_ADDRESS, TOKEN_PROGRAM_ADDRESS } from "@overflow/client";

const OVERFLOW: Record<string, string> = {
  BAD_LEG_COUNT: "Pick between one and three raises.",
  LEGS_NOT_STAGGERED: "Each pick has to close after the one before it, so a refund can roll forward.",
  PRESALE_ENDED: "One of those raises has already closed. Pick again.",
  PRESALE_NOT_OPEN: "That raise isn't open for deposits yet.",
  PRESALE_STILL_OPEN: "That raise is still open. Its refund can move once it closes.",
  ZERO_AMOUNT: "Enter an amount above zero.",
  OUTSIDE_BUYER_LIMITS: "That amount is outside what the first raise accepts from one backer.",
  WRONG_LEG_STATUS: "That step has already happened. The page will catch up in a moment.",
  ROUTE_STOPPED: "These picks were stopped, so nothing more can go into a raise.",
  ROUTE_NOT_FINISHED: "Your picks aren't finished yet, so there's nothing to send home.",
  ROLL_FIRST: "The closed raise's refund has to move first. Try again in a moment.",
  NOT_AN_ESCROW: "That deposit account isn't this route's own, so the program refused it.",
};

const METEORA: Record<number, string> = {
  6012: "That raise isn't taking deposits right now.",
  6016: "That raise has already closed.",
  6019: "That amount is outside what the raise accepts from one backer.",
  6017: "The raise's tokens can't be claimed yet.",
};

/** SPL Token's own error numbers. */
const TOKEN: Record<number, string> = {
  1: "Your wallet doesn't hold enough test dollars for that. Get more test money and try again.",
};

export function explainFailure(err: unknown, instructions: readonly Instruction[], logs: readonly string[]): string {
  if (logs.some((l) => /insufficient lamports|no record of a prior credit/i.test(l)) || err === "AccountNotFound" || JSON.stringify(err).includes("InsufficientFundsForRent")) {
    return "Your wallet needs a little devnet SOL to pay the network fee. Get test money and try again.";
  }
  const failed = (err as { InstructionError?: [unknown, unknown] } | null)?.InstructionError;
  if (Array.isArray(failed)) {
    const [index, inner] = failed;
    const program = instructions[Number(index)]?.programAddress;
    const custom = (inner as { Custom?: unknown } | null)?.Custom;
    if (custom !== undefined) {
      const code = Number(custom);
      if (program === OVERFLOW_PROGRAM_ADDRESS) {
        const name = overflowErrorName(code);
        return (name && OVERFLOW[name]) ?? `Overflow refused it (error ${code}${name ? `, ${name}` : ""}).`;
      }
      if (program === PRESALE_PROGRAM_ADDRESS) return METEORA[code] ?? `Meteora's raise program refused it (error ${code}).`;
      if (program === TOKEN_PROGRAM_ADDRESS) return TOKEN[code] ?? `The token program refused it (error ${code}).`;
      // An Overflow step that calls Meteora or the token program reports their numbers through its own instruction.
      if (TOKEN[code] && logs.some((l) => l.includes("insufficient funds"))) return TOKEN[code];
      return METEORA[code] ?? `It was refused (error ${code}).`;
    }
    return `It was refused: ${typeof inner === "string" ? inner : JSON.stringify(inner)}.`;
  }
  return `It was refused: ${typeof err === "string" ? err : JSON.stringify(err, (_, v) => (typeof v === "bigint" ? String(v) : v))}.`;
}
