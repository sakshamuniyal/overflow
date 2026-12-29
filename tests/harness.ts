/** Local chain running Meteora's real Presale program next to Overflow. */
import { BN, Program } from "@coral-xyz/anchor";
import { createInitializeProrataPresaleIx, createInitializeFcfsPresaleIx, derivePresale } from "@meteora-ag/presale";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMint2Instruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
  MINT_SIZE,
  TOKEN_PROGRAM_ID,
  unpackAccount,
} from "@solana/spl-token";
import {
  AccountInfo,
  Connection,
  Keypair,
  PublicKey,
  Signer,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  address,
  createNoopSigner,
  getTransactionDecoder,
  type Instruction,
  isSignerRole,
  isWritableRole,
  lamports,
} from "@solana/kit";
import * as overflow from "@overflow/client";
import { FailedTransactionMetadata, LiteSVM, TransactionMetadata } from "litesvm";
import path from "node:path";
import { deriveEscrow, OVERFLOW_PROGRAM_ID, PRESALE_PROGRAM_ID } from "./addresses";
import presaleIdl from "../fixtures/presale.idl.json";
import overflowIdl from "../target/idl/overflow.json";

export const USDC = 1_000_000;
export const usd = (n: number) => new BN(Math.round(n * USDC));
const root = path.join(__dirname, "..");

/**
 * LiteSVM 1.x speaks @solana/kit. The tests speak web3.js v1, so addresses and
 * transactions are converted here. 1.x is needed because devnet only accepts
 * SBPF v3 programs and LiteSVM 0.x cannot load them.
 */
const addr = (k: PublicKey) => address(k.toBase58());
const txDecoder = getTransactionDecoder();

/**
 * On x86-64, LiteSVM leaves the x87 register stack dirty, so the first
 * floating-point `%` after a transaction returns NaN and corrupts the next
 * BN.toString(). Spend that first `%` here. Harmless on Apple silicon.
 */
let fpuSink = 5.5;
function settleFpu() {
  fpuSink = (fpuSink % 2.25) + 5.5 || 5.5;
}

/**
 * Overflow's error names by number. Anchor programs log the name; the
 * Pinocchio build returns only the number. 6000 and up come from the IDL; the
 * rest are the account checks, which keep Anchor 0.31's numbers.
 */
export const ERROR_NAMES: Record<number, string> = {
  101: "InstructionFallbackNotFound",
  102: "InstructionDidNotDeserialize",
  1500: "EventInstructionStub",
  2000: "ConstraintMut",
  2001: "ConstraintHasOne",
  2003: "ConstraintRaw",
  2005: "ConstraintRentExempt",
  2006: "ConstraintSeeds",
  2009: "ConstraintAssociated",
  2012: "ConstraintAddress",
  2014: "ConstraintTokenMint",
  2015: "ConstraintTokenOwner",
  2023: "ConstraintAssociatedTokenTokenProgram",
  3001: "AccountDiscriminatorNotFound",
  3002: "AccountDiscriminatorMismatch",
  3003: "AccountDidNotDeserialize",
  3005: "AccountNotEnoughKeys",
  3007: "AccountOwnedByWrongProgram",
  3008: "InvalidProgramId",
  3009: "InvalidProgramExecutable",
  3010: "AccountNotSigner",
  3012: "AccountNotInitialized",
  3014: "AccountNotAssociatedTokenAccount",
  4100: "DeclaredProgramIdMismatch",
  4101: "TryingToInitPayerAsProgramAccount",
  ...Object.fromEntries(overflowIdl.errors.map((e) => [e.code, e.name])),
};

/** The Anchor build that is deployed now, kept to compare against. */
export const ANCHOR_BINARY = path.join(root, "tests/reference/overflow-anchor.so");

/**
 * The name of the error a failed transaction's logs end in. An Anchor
 * program, Meteora's included, logs "Error Code: Name". Otherwise the first
 * program to fail gave a number: Overflow's is named from ERROR_NAMES, and
 * anything else returns the logs whole.
 */
export function errorName(logLines: string[]): string {
  const logs = logLines.join("\n");
  const named = logs.match(/Error Code: (\w+)/)?.[1];
  if (named) return named;
  const failed = logs.match(/^Program (\w+) failed: custom program error: 0x([0-9a-f]+)$/m);
  if (failed && failed[1] === OVERFLOW_PROGRAM_ID.toBase58()) {
    return ERROR_NAMES[parseInt(failed[2], 16)] ?? logs;
  }
  return logs;
}

/** A kit instruction as web3.js, for the web3.js transactions the tests build. */
export function toWeb3(ix: Instruction): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programAddress),
    keys: (ix.accounts ?? []).map((a) => ({
      pubkey: new PublicKey(a.address),
      isSigner: isSignerRole(a.role),
      isWritable: isWritableRole(a.role),
    })),
    data: Buffer.from(ix.data ?? new Uint8Array()),
  });
}

const kit = (k: PublicKey) => address(k.toBase58());
/** Marks an account as a signer in a built instruction; the tests sign with web3.js keypairs. */
const signer = (k: PublicKey) => createNoopSigner(kit(k));
const big = (n: BN | number) => BigInt(n.toString());

/**
 * The client in packages/client, taking and giving web3.js types. Every
 * instruction the tests send to Overflow is built by it.
 */
export class TestClient {
  openRoute(p: { owner: PublicKey; id: BN | number; quoteMint: PublicKey; amount: BN; presales: PublicKey[] }) {
    return overflow
      .openRoute({ owner: signer(p.owner), id: big(p.id), quoteMint: kit(p.quoteMint), amount: big(p.amount), presales: p.presales.map(kit) })
      .then(toWeb3);
  }
  enterLeg(p: { cranker: PublicKey; route: PublicKey; quoteMint: PublicKey; presale: PublicKey }) {
    return overflow
      .enterLeg({ cranker: signer(p.cranker), route: kit(p.route), quoteMint: kit(p.quoteMint), presale: kit(p.presale) })
      .then(toWeb3);
  }
  roll(p: { route: PublicKey; quoteMint: PublicKey; presale: PublicKey }) {
    return overflow.roll({ route: kit(p.route), quoteMint: kit(p.quoteMint), presale: kit(p.presale) }).then(toWeb3);
  }
  async rollInto(p: { cranker: PublicKey; route: PublicKey; quoteMint: PublicKey; from: PublicKey; to: PublicKey }) {
    const ixs = await overflow.rollInto({
      cranker: signer(p.cranker), route: kit(p.route), quoteMint: kit(p.quoteMint), from: kit(p.from), to: kit(p.to),
    });
    return ixs.map(toWeb3);
  }
  skipLeg(p: { route: PublicKey; quoteMint: PublicKey; presale: PublicKey }) {
    return overflow.skipLeg({ route: kit(p.route), quoteMint: kit(p.quoteMint), presale: kit(p.presale) }).then(toWeb3);
  }
  async claim(p: { payer: PublicKey; owner: PublicKey; route: PublicKey; presale: PublicKey; baseMint: PublicKey; leg: number }) {
    const ixs = await overflow.claim({
      payer: signer(p.payer), owner: kit(p.owner), route: kit(p.route), presale: kit(p.presale), baseMint: kit(p.baseMint), leg: p.leg,
    });
    return ixs.map(toWeb3);
  }
  stop(p: { owner: PublicKey; route: PublicKey; quoteMint: PublicKey; presale: PublicKey }) {
    return overflow
      .stop({ owner: signer(p.owner), route: kit(p.route), quoteMint: kit(p.quoteMint), presale: kit(p.presale) })
      .then(toWeb3);
  }
  sweep(p: { owner: PublicKey; route: PublicKey; quoteMint: PublicKey }) {
    return overflow.sweep({ owner: kit(p.owner), route: kit(p.route), quoteMint: kit(p.quoteMint) }).then(toWeb3);
  }
  /** The generated decoder's route, with web3.js keys in place of kit addresses. */
  decodeRoute(data: Buffer) {
    const r = overflow.getRouteDecoder().decode(data);
    return {
      ...r,
      owner: new PublicKey(r.owner),
      quoteMint: new PublicKey(r.quoteMint),
      legs: r.legs.map((leg) => ({ ...leg, presale: new PublicKey(leg.presale) })),
    };
  }
}

/** Meteora's presale binary. By default the build from their SDK repo in
 * `fixtures/`; `PRESALE_SO` names another, such as the live build dumped from
 * devnet into `tests/reference/presale-devnet.so`. */
export const PRESALE_SO = path.resolve(root, process.env.PRESALE_SO ?? "fixtures/presale.so");

export class World {
  svm = new LiteSVM();
  admin = Keypair.generate();
  quoteMint!: PublicKey;
  client = new TestClient();
  presaleProgram: Program<any>;
  /** Unix time the test clock starts at. */
  t0 = 1_800_000_000;

  /** `program` is the Overflow binary to load; the current build by default. */
  constructor(program = path.join(root, "target/deploy/overflow.so")) {
    this.svm.addProgramFromFile(addr(PRESALE_PROGRAM_ID), PRESALE_SO);
    this.svm.addProgramFromFile(addr(OVERFLOW_PROGRAM_ID), program);
    const connection = {
      getMultipleAccountsInfo: async (keys: PublicKey[]) => keys.map((k) => this.info(k)),
      getAccountInfo: async (k: PublicKey) => this.info(k),
    } as unknown as Connection;
    this.presaleProgram = new Program(presaleIdl as any, { connection } as any);
    this.setTime(0);
    this.svm.airdrop(addr(this.admin.publicKey), lamports(1_000_000_000_000n));
    this.quoteMint = this.mint();
  }

  info(k: PublicKey): AccountInfo<Buffer> | null {
    const a = this.svm.getAccount(addr(k));
    if (!a.exists) return null;
    return {
      data: Buffer.from(a.data),
      owner: new PublicKey(a.programAddress),
      lamports: Number(a.lamports),
      executable: a.executable,
      rentEpoch: 0,
    };
  }

  /** Seconds after t0. */
  setTime(seconds: number) {
    const clock = this.svm.getClock();
    clock.unixTimestamp = BigInt(this.t0 + seconds);
    clock.slot += 1n;
    this.svm.setClock(clock);
  }

  send(ixs: TransactionInstruction[], signers: Signer[] = [this.admin]): TransactionMetadata {
    const result = this.trySend(ixs, signers);
    if (result instanceof FailedTransactionMetadata) {
      throw new Error(result.err().toString() + "\n" + result.meta().logs().join("\n"));
    }
    return result;
  }

  trySend(ixs: TransactionInstruction[], signers: Signer[] = [this.admin]) {
    this.svm.expireBlockhash();
    const tx = new Transaction().add(...ixs);
    tx.recentBlockhash = this.svm.latestBlockhash();
    tx.feePayer = signers[0].publicKey;
    tx.sign(...signers);
    const result = this.svm.sendTransaction(txDecoder.decode(tx.serialize()));
    settleFpu();
    return result;
  }

  /** Runs the instructions and returns the name of the error they fail with. */
  failure(ixs: TransactionInstruction[], signers?: Signer[]): string {
    const result = this.trySend(ixs, signers);
    if (!(result instanceof FailedTransactionMetadata)) return "succeeded";
    return errorName(result.meta().logs());
  }

  mint(): PublicKey {
    const kp = Keypair.generate();
    this.send(
      [
        SystemProgram.createAccount({
          fromPubkey: this.admin.publicKey,
          newAccountPubkey: kp.publicKey,
          space: MINT_SIZE,
          lamports: Number(this.svm.minimumBalanceForRentExemption(BigInt(MINT_SIZE))),
          programId: TOKEN_PROGRAM_ID,
        }),
        createInitializeMint2Instruction(kp.publicKey, 6, this.admin.publicKey, null),
      ],
      [this.admin, kp]
    );
    return kp.publicKey;
  }

  fund(mint: PublicKey, owner: PublicKey, amount: BN) {
    const ata = getAssociatedTokenAddressSync(mint, owner, true);
    this.send([
      createAssociatedTokenAccountIdempotentInstruction(this.admin.publicKey, ata, owner, mint),
      createMintToInstruction(mint, ata, this.admin.publicKey, BigInt(amount.toString())),
    ]);
  }

  balance(mint: PublicKey, owner: PublicKey): number {
    const ata = getAssociatedTokenAddressSync(mint, owner, true);
    const info = this.info(ata);
    return info ? Number(unpackAccount(ata, info).amount) / USDC : 0;
  }

  backer(amount: number): Keypair {
    const kp = Keypair.generate();
    this.svm.airdrop(addr(kp.publicKey), lamports(10_000_000_000n));
    this.fund(this.quoteMint, kp.publicKey, usd(amount));
    return kp;
  }

  async presale(p: {
    cap: number;
    min?: number;
    start?: number;
    end: number;
    supply?: number;
    feeBps?: number;
    buyerMin?: number;
    buyerMax?: number;
    fcfs?: boolean;
    quoteMint?: PublicKey;
  }) {
    const baseMint = this.mint();
    const supply = usd(p.supply ?? 1_000_000);
    const quoteMint = p.quoteMint ?? this.quoteMint;
    this.fund(baseMint, this.admin.publicKey, supply);
    const base = Keypair.generate();
    const build = p.fcfs ? createInitializeFcfsPresaleIx : createInitializeProrataPresaleIx;
    const ix = await build({
      program: this.presaleProgram as any,
      baseMintPubkey: baseMint,
      quoteMintPubkey: quoteMint,
      basePubkey: base.publicKey,
      creatorPubkey: this.admin.publicKey,
      feePayerPubkey: this.admin.publicKey,
      presaleArgs: {
        presaleMaximumCap: usd(p.cap),
        presaleMinimumCap: usd(p.min ?? p.cap / 2),
        presaleStartTime: new BN(this.t0 + (p.start ?? 0)),
        presaleEndTime: new BN(this.t0 + p.end),
        whitelistMode: 0,
        unsoldTokenAction: 0,
        disableEarlierPresaleEndOnceCapReached: false,
      } as any,
      presaleRegistries: [
        {
          presaleSupply: supply,
          buyerMinimumDepositCap: usd(p.buyerMin ?? 1),
          // Meteora rejects a per-buyer limit above the raise cap.
          buyerMaximumDepositCap: usd(p.buyerMax ?? p.cap),
          depositFeeBps: new BN(p.feeBps ?? 0),
        },
      ],
    });
    this.send([ix], [this.admin, base]);
    return {
      baseMint,
      supply: supply.toNumber() / USDC,
      address: derivePresale(baseMint, quoteMint, base.publicKey, PRESALE_PROGRAM_ID),
    };
  }

  /** An ordinary backer depositing directly with Meteora, not via Overflow. */
  async direct(presale: PublicKey, amount: number, who = this.backer(amount)) {
    const escrow = deriveEscrow(presale, who.publicKey);
    const account: any = this.decodePresale(presale);
    const m = this.presaleProgram.methods as any;
    this.send(
      [
        await m
          .createPermissionlessEscrow()
          .accountsPartial({ presale, escrow, owner: who.publicKey, payer: who.publicKey })
          .instruction(),
        await m
          .deposit(usd(amount), { slices: [] })
          .accountsPartial({
            presale,
            quoteTokenVault: account.quoteTokenVault,
            quoteMint: account.quoteMint,
            escrow,
            payerQuoteToken: getAssociatedTokenAddressSync(account.quoteMint, who.publicKey),
            payer: who.publicKey,
            tokenProgram: TOKEN_PROGRAM_ID,
          })
          .instruction(),
      ],
      [who]
    );
    return who;
  }

  decodePresale(presale: PublicKey): any {
    return this.presaleProgram.coder.accounts.decode("presale", this.info(presale)!.data);
  }

  route(address: PublicKey) {
    return this.client.decodeRoute(this.info(address)!.data);
  }
}
