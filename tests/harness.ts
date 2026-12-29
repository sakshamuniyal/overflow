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
import { address, getTransactionDecoder, lamports } from "@solana/kit";
import { FailedTransactionMetadata, LiteSVM, TransactionMetadata } from "litesvm";
import path from "node:path";
import { deriveEscrow, OVERFLOW_PROGRAM_ID, OverflowClient, PRESALE_PROGRAM_ID } from "../client";
import presaleIdl from "../fixtures/presale.idl.json";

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

export class World {
  svm = new LiteSVM();
  admin = Keypair.generate();
  quoteMint!: PublicKey;
  client: OverflowClient;
  presaleProgram: Program<any>;
  /** Unix time the test clock starts at. */
  t0 = 1_800_000_000;

  constructor() {
    this.svm.addProgramFromFile(addr(PRESALE_PROGRAM_ID), path.join(root, "fixtures/presale.so"));
    this.svm.addProgramFromFile(addr(OVERFLOW_PROGRAM_ID), path.join(root, "target/deploy/overflow.so"));
    const connection = {
      getMultipleAccountsInfo: async (keys: PublicKey[]) => keys.map((k) => this.info(k)),
      getAccountInfo: async (k: PublicKey) => this.info(k),
    } as unknown as Connection;
    this.client = new OverflowClient(connection);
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
    const logs = result.meta().logs().join("\n");
    return logs.match(/Error Code: (\w+)/)?.[1] ?? logs;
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
