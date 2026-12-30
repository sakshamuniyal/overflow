/**
 * The transactions behind a route, for the timeline on My picks: which step
 * each one was, for which pick, and when. Each transaction is read once and
 * kept in this browser, so a busy devnet only delays the links, never the page.
 */
import { AccountRole, type Address, getBase58Encoder, type Signature } from "@solana/kit";
import {
  identifyOverflowInstruction,
  OVERFLOW_PROGRAM_ADDRESS,
  OverflowInstruction,
  parseClaimInstruction,
  parseEnterLegInstruction,
  parseRollInstruction,
  parseSkipLegInstruction,
  parseStopInstruction,
  type Route,
} from "@overflow/client";
import { rpc } from "./chain";

export type StepKind = "open" | "enter" | "roll" | "skip" | "claim" | "stop" | "sweep";

export interface Step {
  kind: StepKind;
  /** The pick it was for, if it was for one. */
  leg?: number;
  signature: Signature;
  /** Unix seconds. */
  time: number;
}

const KIND: Record<OverflowInstruction, StepKind> = {
  [OverflowInstruction.OpenRoute]: "open",
  [OverflowInstruction.EnterLeg]: "enter",
  [OverflowInstruction.Roll]: "roll",
  [OverflowInstruction.SkipLeg]: "skip",
  [OverflowInstruction.Claim]: "claim",
  [OverflowInstruction.Stop]: "stop",
  [OverflowInstruction.Sweep]: "sweep",
};

const STORE = "overflow:steps:v1";
type Stored = Record<string, { k: StepKind; l?: number }[]>;

function stored(): Stored {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "{}") as Stored;
  } catch {
    return {};
  }
}

function keep(signature: string, steps: { k: StepKind; l?: number }[]) {
  try {
    const all = stored();
    all[signature] = steps;
    localStorage.setItem(STORE, JSON.stringify(all));
  } catch {
    // Private windows may refuse storage; the transaction is read again next time.
  }
}

/** What one transaction did to this route, by reading it from devnet. */
async function classify(signature: Signature, route: Route): Promise<{ k: StepKind; l?: number }[]> {
  const tx = await rpc.getTransaction(signature, { commitment: "confirmed", encoding: "json", maxSupportedTransactionVersion: 0 }).send();
  if (!tx) throw new Error("not found yet");
  const loaded = tx.meta?.loadedAddresses;
  const keys: Address[] = [...tx.transaction.message.accountKeys, ...(loaded?.writable ?? []), ...(loaded?.readonly ?? [])];
  const legOf = (presale: Address) => {
    const i = route.legs.slice(0, route.legCount).findIndex((l) => l.presale === presale);
    return i >= 0 ? i : undefined;
  };
  const out: { k: StepKind; l?: number }[] = [];
  for (const ix of tx.transaction.message.instructions) {
    if (keys[ix.programIdIndex] !== OVERFLOW_PROGRAM_ADDRESS) continue;
    const instruction = {
      programAddress: OVERFLOW_PROGRAM_ADDRESS,
      accounts: ix.accounts.map((i) => ({ address: keys[i], role: AccountRole.READONLY })),
      data: getBase58Encoder().encode(ix.data),
    };
    let kind: OverflowInstruction;
    try {
      kind = identifyOverflowInstruction(instruction.data);
    } catch {
      continue;
    }
    try {
      switch (kind) {
        case OverflowInstruction.EnterLeg:
          out.push({ k: "enter", l: legOf(parseEnterLegInstruction(instruction).accounts.presale.address) });
          break;
        case OverflowInstruction.Roll:
          out.push({ k: "roll", l: legOf(parseRollInstruction(instruction).accounts.presale.address) });
          break;
        case OverflowInstruction.SkipLeg:
          out.push({ k: "skip", l: legOf(parseSkipLegInstruction(instruction).accounts.presale.address) });
          break;
        case OverflowInstruction.Stop:
          out.push({ k: "stop", l: legOf(parseStopInstruction(instruction).accounts.presale.address) });
          break;
        case OverflowInstruction.Claim:
          out.push({ k: "claim", l: parseClaimInstruction(instruction).data.leg });
          break;
        default:
          out.push({ k: KIND[kind] });
      }
    } catch {
      out.push({ k: KIND[kind] });
    }
  }
  return out;
}

/**
 * Every step taken on a route, oldest first. A failed transaction is left
 * out. A transaction this browser has not read yet is read now; one that
 * can't be read is left for the next call.
 */
export async function stepsOf(address: Address, route: Route): Promise<Step[]> {
  const list = await rpc.getSignaturesForAddress(address, { commitment: "confirmed", limit: 100 }).send();
  const known = stored();
  const ordered = [...list].reverse().filter((s) => !s.err);
  // New transactions are read a few at a time: public devnet refuses bursts.
  const missing = ordered.filter((s) => !known[s.signature]);
  for (let i = 0; i < missing.length; i += 4) {
    await Promise.all(
      missing.slice(i, i + 4).map(async (s) => {
        try {
          known[s.signature] = await classify(s.signature, route);
          keep(s.signature, known[s.signature]);
        } catch {
          // Left for the next call.
        }
      })
    );
  }
  const steps: Step[] = [];
  for (const s of ordered) {
    for (const f of known[s.signature] ?? []) steps.push({ kind: f.k, leg: f.l, signature: s.signature, time: Number(s.blockTime ?? 0) });
  }
  return steps;
}

/** Changes whenever a step changes the route, so the list is read again only then. */
export const fingerprint = (route: Route, vault: bigint) =>
  [route.current, route.stopped, vault, ...route.legs.slice(0, route.legCount).map((l) => `${l.status}:${l.deposited}:${l.refunded}`)].join("|");
