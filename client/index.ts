/**
 * Client for the Overflow program. Builds instructions only: signing and
 * sending are up to the caller, so it works in a browser, a bot or a test.
 */
import { AnchorProvider, BN, Program } from "@coral-xyz/anchor";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
} from "@solana/web3.js";
import idl from "../target/idl/overflow.json";
import type { Overflow } from "../target/types/overflow";

export const OVERFLOW_PROGRAM_ID = new PublicKey(idl.address);
export const PRESALE_PROGRAM_ID = new PublicKey(
  "presSVxnf9UU8jMxhgSMqaRwNiT36qeBdNeTRKjTdbj"
);
export const PRESALE_AUTHORITY = new PublicKey(
  "4Xgt6XKZiowAGNdPWngVAwpYbSwAmbBnRBPtCFXhrypc"
);
export const MEMO_PROGRAM_ID = new PublicKey(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
);

/** A roll plus the next entry used about 158k units in tests. */
export const ROLL_COMPUTE_UNITS = 250_000;

const seed = (s: string) => Buffer.from(s);
const u64 = (n: BN | number) => new BN(n).toArrayLike(Buffer, "le", 8);
const presalePda = (...seeds: Buffer[]) =>
  PublicKey.findProgramAddressSync(seeds, PRESALE_PROGRAM_ID)[0];

export const deriveRoute = (owner: PublicKey, id: BN | number) =>
  PublicKey.findProgramAddressSync(
    [seed("route"), owner.toBuffer(), u64(id)],
    OVERFLOW_PROGRAM_ID
  )[0];
export const deriveQuoteVault = (presale: PublicKey) =>
  presalePda(seed("quote_vault"), presale.toBuffer());
export const deriveBaseVault = (presale: PublicKey) =>
  presalePda(seed("base_vault"), presale.toBuffer());
export const deriveEscrow = (presale: PublicKey, owner: PublicKey) =>
  presalePda(seed("escrow"), presale.toBuffer(), owner.toBuffer(), Buffer.from([0]));
export const PRESALE_EVENT_AUTHORITY = presalePda(seed("__event_authority"));

export type RouteAccount = Awaited<
  ReturnType<Program<Overflow>["account"]["route"]["fetch"]>
>;

export class OverflowClient {
  readonly program: Program<Overflow>;

  constructor(connection: Connection) {
    this.program = new Program(idl as Overflow, { connection } as AnchorProvider);
  }

  private ata(mint: PublicKey, owner: PublicKey) {
    return getAssociatedTokenAddressSync(mint, owner, true);
  }

  private refundAccounts(route: PublicKey, quoteMint: PublicKey, presale: PublicKey) {
    return {
      route,
      routeVault: this.ata(quoteMint, route),
      quoteMint,
      presale,
      presaleQuoteVault: deriveQuoteVault(presale),
      presaleAuthority: PRESALE_AUTHORITY,
      escrow: deriveEscrow(presale, route),
      eventAuthority: PRESALE_EVENT_AUTHORITY,
      presaleProgram: PRESALE_PROGRAM_ID,
      memoProgram: MEMO_PROGRAM_ID,
      tokenProgram: TOKEN_PROGRAM_ID,
    };
  }

  /** Backer signs once: creates the route, funds it and ranks the raises. */
  openRoute(p: {
    owner: PublicKey;
    id: BN | number;
    quoteMint: PublicKey;
    amount: BN;
    /** Best choice first. Each must end later than the one before. */
    presales: PublicKey[];
  }): Promise<TransactionInstruction> {
    const route = deriveRoute(p.owner, p.id);
    return this.program.methods
      .openRoute(new BN(p.id), p.amount)
      .accountsPartial({
        owner: p.owner,
        route,
        quoteMint: p.quoteMint,
        routeVault: this.ata(p.quoteMint, route),
        ownerQuote: this.ata(p.quoteMint, p.owner),
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .remainingAccounts(
        p.presales.map((pubkey) => ({ pubkey, isSigner: false, isWritable: false }))
      )
      .instruction();
  }

  /** Anyone can call. */
  enterLeg(p: {
    cranker: PublicKey;
    route: PublicKey;
    quoteMint: PublicKey;
    presale: PublicKey;
  }): Promise<TransactionInstruction> {
    return this.program.methods
      .enterLeg()
      .accountsPartial({
        cranker: p.cranker,
        route: p.route,
        routeVault: this.ata(p.quoteMint, p.route),
        quoteMint: p.quoteMint,
        presale: p.presale,
        presaleQuoteVault: deriveQuoteVault(p.presale),
        escrow: deriveEscrow(p.presale, p.route),
        eventAuthority: PRESALE_EVENT_AUTHORITY,
        presaleProgram: PRESALE_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
  }

  /** Anyone can call, once the raise has ended. */
  roll(p: { route: PublicKey; quoteMint: PublicKey; presale: PublicKey }) {
    return this.program.methods
      .roll()
      .accountsPartial(this.refundAccounts(p.route, p.quoteMint, p.presale))
      .instruction();
  }

  /** The automatic refund: collect from one raise and enter the next. */
  async rollInto(p: {
    cranker: PublicKey;
    route: PublicKey;
    quoteMint: PublicKey;
    from: PublicKey;
    to: PublicKey;
  }): Promise<TransactionInstruction[]> {
    return [
      ComputeBudgetProgram.setComputeUnitLimit({ units: ROLL_COMPUTE_UNITS }),
      await this.roll({ ...p, presale: p.from }),
      await this.enterLeg({ ...p, presale: p.to }),
    ];
  }

  /** Anyone can call, if the raise closed first or the balance is too small. */
  skipLeg(p: { route: PublicKey; quoteMint: PublicKey; presale: PublicKey }) {
    return this.program.methods
      .skipLeg()
      .accountsPartial({
        route: p.route,
        routeVault: this.ata(p.quoteMint, p.route),
        presale: p.presale,
      })
      .instruction();
  }

  /** Anyone can call. Tokens go to the route owner's wallet. */
  async claim(p: {
    payer: PublicKey;
    owner: PublicKey;
    route: PublicKey;
    presale: PublicKey;
    baseMint: PublicKey;
    leg: number;
  }): Promise<TransactionInstruction[]> {
    const ownerBase = this.ata(p.baseMint, p.owner);
    return [
      createAssociatedTokenAccountIdempotentInstruction(
        p.payer,
        ownerBase,
        p.owner,
        p.baseMint
      ),
      await this.program.methods
        .claim(p.leg)
        .accountsPartial({
          route: p.route,
          baseMint: p.baseMint,
          ownerBase,
          presale: p.presale,
          presaleBaseVault: deriveBaseVault(p.presale),
          presaleAuthority: PRESALE_AUTHORITY,
          escrow: deriveEscrow(p.presale, p.route),
          eventAuthority: PRESALE_EVENT_AUTHORITY,
          presaleProgram: PRESALE_PROGRAM_ID,
          memoProgram: MEMO_PROGRAM_ID,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .instruction(),
    ];
  }

  /** Owner only. Pass the current raise, or the last one if finished. */
  stop(p: {
    owner: PublicKey;
    route: PublicKey;
    quoteMint: PublicKey;
    presale: PublicKey;
  }): Promise<TransactionInstruction> {
    return this.program.methods
      .stop()
      .accountsPartial({
        owner: p.owner,
        ownerQuote: this.ata(p.quoteMint, p.owner),
        refund: this.refundAccounts(p.route, p.quoteMint, p.presale),
      })
      .instruction();
  }

  /** Anyone can call once finished. Leftovers go to the route owner. */
  sweep(p: { owner: PublicKey; route: PublicKey; quoteMint: PublicKey }) {
    return this.program.methods
      .sweep()
      .accountsPartial({
        route: p.route,
        routeVault: this.ata(p.quoteMint, p.route),
        ownerQuote: this.ata(p.quoteMint, p.owner),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction();
  }

  decodeRoute(data: Buffer): RouteAccount {
    return this.program.coder.accounts.decode("route", data);
  }
}

export type LegStatusName =
  | "pending" | "active" | "settled" | "failed" | "skipped" | "withdrawn";
export const legStatus = (leg: RouteAccount["legs"][number]) =>
  Object.keys(leg.status)[0] as LegStatusName;

/** The presale fields needed to decide what a route should do next. */
export interface PresaleTimes {
  start: number;
  end: number;
  buyerMinimum: BN;
}

export type NextAction =
  | { kind: "wait"; until: number }
  | { kind: "enter" | "skip" | "roll"; leg: number }
  | { kind: "rollInto"; leg: number; next: number }
  | { kind: "sweep" }
  | { kind: "done" };

/**
 * What should happen to a route right now? Pure, so the bot and the web page
 * give the same answer. `presales` lines up with `route.legs`.
 */
export function nextAction(
  route: RouteAccount,
  presales: PresaleTimes[],
  vaultBalance: BN,
  now: number
): NextAction {
  if (route.stopped || route.current >= route.legCount) {
    return vaultBalance.isZero() ? { kind: "done" } : { kind: "sweep" };
  }
  const leg = route.current;
  const raise = presales[leg];
  if (legStatus(route.legs[leg]) === "active") {
    if (now < raise.end) return { kind: "wait", until: raise.end };
    const next = leg + 1;
    const canEnterNext =
      next < route.legCount && now >= presales[next].start && now < presales[next].end;
    return canEnterNext ? { kind: "rollInto", leg, next } : { kind: "roll", leg };
  }
  if (now >= raise.end || vaultBalance.isZero() || vaultBalance.lt(raise.buyerMinimum)) {
    return { kind: "skip", leg };
  }
  return now < raise.start ? { kind: "wait", until: raise.start } : { kind: "enter", leg };
}
