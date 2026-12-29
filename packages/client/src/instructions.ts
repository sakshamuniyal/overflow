/**
 * The Overflow instructions with every address filled in. They only build
 * instructions: signing and sending are up to the caller, so the same code
 * runs in the browser, the bot and the tests.
 */
import { type Address, type Instruction, type TransactionSigner, AccountRole } from "@solana/kit";
import { getSetComputeUnitLimitInstruction } from "@solana-program/compute-budget";
import {
  ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
  getCreateAssociatedTokenIdempotentInstruction,
} from "@solana-program/token";
import {
  findBaseVault,
  findEscrow,
  findPresaleEventAuthority,
  findQuoteVault,
  findRoute,
  findTokenAccount,
  MEMO_PROGRAM_ADDRESS,
  PRESALE_AUTHORITY,
  PRESALE_PROGRAM_ADDRESS,
} from "./addresses";
import {
  getClaimInstruction,
  getEnterLegInstruction,
  getOpenRouteInstruction,
  getRollInstruction,
  getSkipLegInstruction,
  getStopInstruction,
  getSweepInstruction,
} from "./generated/overflow";
import type { NextAction } from "./next-action";

/** A roll plus the next entry measured 121,073 units in the tests. */
export const ROLL_COMPUTE_UNITS = 250_000;

/** The eleven accounts `roll` and `stop` share. */
async function refundAccounts(route: Address, quoteMint: Address, presale: Address) {
  return {
    route,
    routeVault: await findTokenAccount(quoteMint, route),
    quoteMint,
    presale,
    presaleQuoteVault: await findQuoteVault(presale),
    presaleAuthority: PRESALE_AUTHORITY,
    escrow: await findEscrow(presale, route),
    eventAuthority: await findPresaleEventAuthority(),
    presaleProgram: PRESALE_PROGRAM_ADDRESS,
    memoProgram: MEMO_PROGRAM_ADDRESS,
  };
}

/** The backer signs once: creates the route, funds it and ranks the raises. */
export async function openRoute(p: {
  owner: TransactionSigner;
  id: bigint | number;
  quoteMint: Address;
  amount: bigint;
  /** Best choice first. Each must end later than the one before. */
  presales: Address[];
}): Promise<Instruction> {
  const route = await findRoute(p.owner.address, p.id);
  const ix = getOpenRouteInstruction({
    owner: p.owner,
    route,
    quoteMint: p.quoteMint,
    routeVault: await findTokenAccount(p.quoteMint, route),
    ownerQuote: await findTokenAccount(p.quoteMint, p.owner.address),
    associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
    routeId: BigInt(p.id),
    amount: p.amount,
  });
  // The ranked raises go after the named accounts, read-only.
  return { ...ix, accounts: [...ix.accounts, ...p.presales.map((address) => ({ address, role: AccountRole.READONLY }))] };
}

/** Anyone can call. The cranker pays rent for the route's escrow the first time. */
export async function enterLeg(p: {
  cranker: TransactionSigner;
  route: Address;
  quoteMint: Address;
  presale: Address;
}): Promise<Instruction> {
  return getEnterLegInstruction({
    cranker: p.cranker,
    route: p.route,
    routeVault: await findTokenAccount(p.quoteMint, p.route),
    quoteMint: p.quoteMint,
    presale: p.presale,
    presaleQuoteVault: await findQuoteVault(p.presale),
    escrow: await findEscrow(p.presale, p.route),
    eventAuthority: await findPresaleEventAuthority(),
    presaleProgram: PRESALE_PROGRAM_ADDRESS,
  });
}

/** Anyone can call, once the raise has ended. */
export async function roll(p: { route: Address; quoteMint: Address; presale: Address }): Promise<Instruction> {
  return getRollInstruction(await refundAccounts(p.route, p.quoteMint, p.presale));
}

/** The automatic refund: collect from one raise and enter the next, in one transaction. */
export async function rollInto(p: {
  cranker: TransactionSigner;
  route: Address;
  quoteMint: Address;
  from: Address;
  to: Address;
}): Promise<Instruction[]> {
  return [
    getSetComputeUnitLimitInstruction({ units: ROLL_COMPUTE_UNITS }),
    await roll({ ...p, presale: p.from }),
    await enterLeg({ ...p, presale: p.to }),
  ];
}

/** Anyone can call, if the raise closed first or the balance is too small for it. */
export async function skipLeg(p: { route: Address; quoteMint: Address; presale: Address }): Promise<Instruction> {
  return getSkipLegInstruction({
    route: p.route,
    routeVault: await findTokenAccount(p.quoteMint, p.route),
    presale: p.presale,
  });
}

/** Anyone can call. The bought tokens go to the route owner's own token account, created if needed. */
export async function claim(p: {
  payer: TransactionSigner;
  owner: Address;
  route: Address;
  presale: Address;
  baseMint: Address;
  leg: number;
}): Promise<Instruction[]> {
  const ownerBase = await findTokenAccount(p.baseMint, p.owner);
  return [
    getCreateAssociatedTokenIdempotentInstruction({ payer: p.payer, ata: ownerBase, owner: p.owner, mint: p.baseMint }),
    getClaimInstruction({
      route: p.route,
      baseMint: p.baseMint,
      ownerBase,
      presale: p.presale,
      presaleBaseVault: await findBaseVault(p.presale),
      presaleAuthority: PRESALE_AUTHORITY,
      escrow: await findEscrow(p.presale, p.route),
      eventAuthority: await findPresaleEventAuthority(),
      presaleProgram: PRESALE_PROGRAM_ADDRESS,
      memoProgram: MEMO_PROGRAM_ADDRESS,
      leg: p.leg,
    }),
  ];
}

/** Owner only. Pass the current raise, or the last one if the route is finished. */
export async function stop(p: {
  owner: TransactionSigner;
  route: Address;
  quoteMint: Address;
  presale: Address;
}): Promise<Instruction> {
  return getStopInstruction({
    owner: p.owner,
    ownerQuote: await findTokenAccount(p.quoteMint, p.owner.address),
    ...(await refundAccounts(p.route, p.quoteMint, p.presale)),
  });
}

/** Anyone can call once the route is finished. Leftovers go to the route owner. */
export async function sweep(p: { owner: Address; route: Address; quoteMint: Address }): Promise<Instruction> {
  return getSweepInstruction({
    route: p.route,
    routeVault: await findTokenAccount(p.quoteMint, p.route),
    ownerQuote: await findTokenAccount(p.quoteMint, p.owner),
  });
}

/** Creates the owner's quote token account if needed, then sweeps into it. */
export async function sweepHome(p: {
  payer: TransactionSigner;
  owner: Address;
  route: Address;
  quoteMint: Address;
}): Promise<Instruction[]> {
  return [
    getCreateAssociatedTokenIdempotentInstruction({
      payer: p.payer,
      ata: await findTokenAccount(p.quoteMint, p.owner),
      owner: p.owner,
      mint: p.quoteMint,
    }),
    await sweep(p),
  ];
}

/**
 * The instructions that carry out `action`, or none for "wait" and "done".
 * The bot and the web pages both send these, so a step means the same thing
 * wherever it starts. `presales` lines up with the route's legs.
 */
export async function stepInstructions(
  action: NextAction,
  p: { cranker: TransactionSigner; route: Address; owner: Address; quoteMint: Address; presales: readonly Address[] }
): Promise<Instruction[]> {
  const common = { cranker: p.cranker, route: p.route, quoteMint: p.quoteMint };
  switch (action.kind) {
    case "wait":
    case "done":
      return [];
    case "enter":
      return [await enterLeg({ ...common, presale: p.presales[action.leg] })];
    case "rollInto":
      return rollInto({ ...common, from: p.presales[action.leg], to: p.presales[action.next] });
    case "roll":
      return [await roll({ ...common, presale: p.presales[action.leg] })];
    case "skip":
      return [await skipLeg({ ...common, presale: p.presales[action.leg] })];
    case "sweep":
      return sweepHome({ payer: p.cranker, owner: p.owner, route: p.route, quoteMint: p.quoteMint });
  }
}
