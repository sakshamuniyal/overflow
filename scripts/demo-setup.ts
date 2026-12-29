/**
 * Stages the demo: a hot raise that is 10x oversubscribed, a quiet raise that
 * is short of its minimum, and one backer's route through both.
 *
 *   npm run demo:setup                       # A closes in 3 min, B in 8 min
 *   A_SECONDS=90 B_SECONDS=240 npm run demo:setup
 *
 * Uses test tokens only. Uses about 0.1 SOL.
 */
import { BN } from "@coral-xyz/anchor";
import { createInitializeProrataPresaleIx, derivePresale } from "@meteora-ag/presale";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMint2Instruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
  MINT_SIZE,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import fs from "node:fs";
import { deriveEscrow, deriveQuoteVault, deriveRoute, OverflowClient, PRESALE_PROGRAM_ID } from "../client";
import { chainNow, connection, DEMO_FILE, explorer, presaleProgram, send, wallet } from "./common";

const usd = (n: number) => new BN(n).mul(new BN(1_000_000));
const A_SECONDS = Number(process.env.A_SECONDS ?? 180);
const B_SECONDS = Number(process.env.B_SECONDS ?? 480);

async function createMint(admin: Keypair) {
  const mint = Keypair.generate();
  await send(
    [
      SystemProgram.createAccount({
        fromPubkey: admin.publicKey,
        newAccountPubkey: mint.publicKey,
        space: MINT_SIZE,
        lamports: await connection.getMinimumBalanceForRentExemption(MINT_SIZE),
        programId: TOKEN_PROGRAM_ID,
      }),
      createInitializeMint2Instruction(mint.publicKey, 6, admin.publicKey, null),
    ],
    [admin, mint]
  );
  return mint.publicKey;
}

const mintTo = (admin: PublicKey, mint: PublicKey, owner: PublicKey, amount: BN) => {
  const ata = getAssociatedTokenAddressSync(mint, owner, true);
  return [
    createAssociatedTokenAccountIdempotentInstruction(admin, ata, owner, mint),
    createMintToInstruction(mint, ata, admin, BigInt(amount.toString())),
  ];
};

async function createRaise(admin: Keypair, quoteMint: PublicKey, cap: BN, min: BN, start: number, end: number) {
  const baseMint = await createMint(admin);
  const supply = usd(1_000_000);
  await send(mintTo(admin.publicKey, baseMint, admin.publicKey, supply), [admin]);
  const base = Keypair.generate();
  const ix = await createInitializeProrataPresaleIx({
    program: presaleProgram as any,
    baseMintPubkey: baseMint,
    quoteMintPubkey: quoteMint,
    basePubkey: base.publicKey,
    creatorPubkey: admin.publicKey,
    feePayerPubkey: admin.publicKey,
    presaleArgs: {
      presaleMaximumCap: cap,
      presaleMinimumCap: min,
      presaleStartTime: new BN(start),
      presaleEndTime: new BN(end),
      whitelistMode: 0,
      unsoldTokenAction: 0,
      disableEarlierPresaleEndOnceCapReached: false,
    } as any,
    presaleRegistries: [
      {
        presaleSupply: supply,
        buyerMinimumDepositCap: usd(1),
        buyerMaximumDepositCap: cap, // Meteora rejects anything above the cap.
        depositFeeBps: new BN(0),
      },
    ],
  });
  await send([ix], [admin, base]);
  return { baseMint, presale: derivePresale(baseMint, quoteMint, base.publicKey, PRESALE_PROGRAM_ID) };
}

/** A backer who goes straight to Meteora. `payer` signs, so no extra SOL is needed. */
async function crowdDeposit(payer: Keypair, quoteMint: PublicKey, presale: PublicKey, amount: BN) {
  const owner = Keypair.generate().publicKey;
  const escrow = deriveEscrow(presale, owner);
  const m = presaleProgram.methods as any;
  await send(
    [
      await m
        .createPermissionlessEscrow()
        .accountsPartial({ presale, escrow, owner, payer: payer.publicKey })
        .instruction(),
      await m
        .deposit(amount, { slices: [] })
        .accountsPartial({
          presale,
          quoteTokenVault: deriveQuoteVault(presale),
          quoteMint,
          escrow,
          payerQuoteToken: getAssociatedTokenAddressSync(quoteMint, payer.publicKey),
          payer: payer.publicKey,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .instruction(),
    ],
    [payer]
  );
}

async function main() {
  const admin = wallet();
  const client = new OverflowClient(connection);
  console.log("Wallet", admin.publicKey.toBase58(), (await connection.getBalance(admin.publicKey)) / 1e9, "SOL");

  const quoteMint = await createMint(admin);
  await send(mintTo(admin.publicKey, quoteMint, admin.publicKey, usd(5_000_000)), [admin]);

  const now = await chainNow();
  const hot = await createRaise(admin, quoteMint, usd(100_000), usd(50_000), now, now + A_SECONDS);
  const quiet = await createRaise(admin, quoteMint, usd(50_000), usd(50_000), now, now + B_SECONDS);

  for (let i = 0; i < 10; i++) await crowdDeposit(admin, quoteMint, hot.presale, usd(100_000));
  await crowdDeposit(admin, quoteMint, quiet.presale, usd(40_000));
  console.log("Raise A: $1M offered for a $100K cap");
  console.log("Raise B: $40K offered, needs $50K or it fails");

  const id = Date.now();
  const route = deriveRoute(admin.publicKey, id);
  const signature = await send(
    [
      await client.openRoute({
        owner: admin.publicKey,
        id,
        quoteMint,
        amount: usd(20_000),
        presales: [hot.presale, quiet.presale],
      }),
      await client.enterLeg({
        cranker: admin.publicKey, route, quoteMint, presale: hot.presale,
      }),
    ],
    [admin]
  );
  console.log("Route opened with $20K:", explorer(signature));

  fs.writeFileSync(
    DEMO_FILE,
    JSON.stringify(
      {
        owner: admin.publicKey, route, quoteMint,
        raises: [
          { name: "Raise A", ...hot, endsAt: now + A_SECONDS },
          { name: "Raise B", ...quiet, endsAt: now + B_SECONDS },
        ],
      },
      null,
      2
    )
  );
  console.log(`Saved demo.json. Raise A closes in ${now + A_SECONDS - (await chainNow())}s.`);
  console.log("Now run: npm run demo:crank");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
