/**
 * Test raises on devnet, for the site to list.
 *
 *   pnpm --filter @overflow/bot showcase setup    # once: the test-dollar token, and SOL for the faucet
 *   pnpm --filter @overflow/bot showcase raises   # a batch of raises, all open now, ending one after another
 *   pnpm --filter @overflow/bot showcase keep     # the scheduled job: keeps raises open, usually one closing within the hour
 *
 * The raises take turns. A hot one is already four times over its cap, so
 * most of what a backer puts in comes back as a refund. A quiet one is
 * $10,000 short of its minimum, so a refund rolling in can push it over.
 * Every amount is test dollars, and the other backers are made up here.
 *
 *   COUNT=8 FIRST_MINUTES=20 EVERY_MINUTES=20   # 8 raises, ending 20, 40, ... 160 minutes from now
 *   FAUCET_SOL=0.5                              # setup tops the faucet up to this much devnet SOL
 *   KEEP_OPEN=8 KEEP_EVERY_MINUTES=30           # keep: at least 8 open, closing about 30 minutes apart
 *   DRY_RUN=1                                   # keep: say what it would open, send nothing
 *   KEEP_UNTIL=2027-01-15T23:59:59+05:30        # keep: open nothing after this
 *
 * Either wallet in RAISE_CREATORS may make raises: the deploy wallet on the
 * owner's machine, or the demo wallet in the scheduled job.
 */
import {
  AccountRole,
  type Address,
  type Base58EncodedBytes,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  generateKeyPairSigner,
  getAddressDecoder,
  getAddressEncoder,
  getBase64Encoder,
  getProgramDerivedAddress,
  type Instruction,
  type KeyPairSigner,
  address,
  lamports,
} from "@solana/kit";
import { getCreateAccountInstruction, getTransferSolInstruction } from "@solana-program/system";
import {
  getCloseAccountInstruction,
  getCreateAssociatedTokenIdempotentInstruction,
  getInitializeMint2Instruction,
  getMintSize,
  getMintToInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import {
  FAUCET,
  findBaseVault,
  findEscrow,
  findPresaleEventAuthority,
  findQuoteVault,
  findTokenAccount,
  presale,
  PRESALE_AUTHORITY,
  PRESALE_PROGRAM_ADDRESS,
  RAISE_CREATORS,
  TEST_DOLLAR_DECIMALS,
  TEST_DOLLARS,
} from "@overflow/client";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { assertNotMainnet, chainNow, send, withRetry, type Rpc } from "./chain";
import { config } from "./config";
import { log } from "./log";
import { plan } from "./plan";

const home = (file: string) => path.join(os.homedir(), ".config/solana", file);
const settings = {
  faucetWallet: process.env.FAUCET_WALLET ?? home("overflow-faucet.json"),
  mintKey: process.env.MINT_KEY ?? home("overflow-test-dollars-mint.json"),
  faucetSol: Number(process.env.FAUCET_SOL ?? 0.5),
  count: Number(process.env.COUNT ?? 8),
  firstMinutes: Number(process.env.FIRST_MINUTES ?? 20),
  everyMinutes: Number(process.env.EVERY_MINUTES ?? 20),
  keepOpen: Number(process.env.KEEP_OPEN ?? 8),
  keepEveryMinutes: Number(process.env.KEEP_EVERY_MINUTES ?? 30),
  dryRun: Boolean(process.env.DRY_RUN),
  /** After this time, keep opens no more raises; the bot still sends what is due. */
  keepUntil: process.env.KEEP_UNTIL ? Date.parse(process.env.KEEP_UNTIL) / 1000 : Infinity,
};

const usd = (dollars: number) => BigInt(dollars) * 10n ** BigInt(TEST_DOLLAR_DECIMALS);
const sol = (n: bigint) => (Number(n) / 1e9).toFixed(4);
const METAPLEX = address("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const SUPPLY = 1_000_000n * 10n ** 6n; // what each raise sells, in a made-up token
const bytes = getAddressEncoder();

type Kind = { name: "hot" | "quiet"; cap: bigint; minimum: bigint; crowd: bigint[] };
const HOT: Kind = { name: "hot", cap: usd(25_000), minimum: usd(10_000), crowd: [1, 2, 3, 4].map(() => usd(25_000)) };
const QUIET: Kind = { name: "quiet", cap: usd(50_000), minimum: usd(50_000), crowd: [usd(40_000)] };

async function loadSigner(file: string): Promise<KeyPairSigner> {
  return createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(file, "utf8"))));
}

async function balance(rpc: Rpc, who: Address): Promise<bigint> {
  const { value } = await withRetry("getBalance", () => rpc.getBalance(who, { commitment: "confirmed" }).send());
  return value;
}

async function exists(rpc: Rpc, account: Address): Promise<boolean> {
  const { value } = await withRetry("getAccountInfo", () =>
    rpc.getAccountInfo(account, { commitment: "confirmed", encoding: "base64" }).send()
  );
  return value !== null;
}

async function mustSend(rpc: Rpc, payer: KeyPairSigner, what: string, ixs: Instruction[]) {
  const sent = await send(rpc, payer, ixs);
  if (!sent.ok) {
    log("error", `${what} failed`, { reason: sent.reason, logs: sent.logs?.slice(-6) });
    throw new Error(`${what} failed: ${sent.reason}`);
  }
  log("info", what, { signature: sent.signature });
  return sent.signature;
}

/** A new SPL token. */
async function createMint(rpc: Rpc, payer: KeyPairSigner, mint: KeyPairSigner, authority: Address): Promise<Instruction[]> {
  const space = BigInt(getMintSize());
  const rent = await withRetry("rent", () => rpc.getMinimumBalanceForRentExemption(space).send());
  return [
    getCreateAccountInstruction({ payer, newAccount: mint, lamports: rent, space, programAddress: TOKEN_PROGRAM_ADDRESS }),
    getInitializeMint2Instruction({ mint: mint.address, decimals: TEST_DOLLAR_DECIMALS, mintAuthority: authority }),
  ];
}

/** Once: the test-dollar token, owned by the faucet, and devnet SOL for the faucet to hand out. */
async function setup(rpc: Rpc, creator: KeyPairSigner) {
  if (await exists(rpc, TEST_DOLLARS)) {
    log("info", "test dollars already exist", { mint: TEST_DOLLARS });
  } else {
    const mint = await loadSigner(settings.mintKey);
    if (mint.address !== TEST_DOLLARS) throw new Error(`${settings.mintKey} is not the key of ${TEST_DOLLARS}`);
    await mustSend(rpc, creator, "test dollars created", await createMint(rpc, creator, mint, FAUCET));
  }
  const want = BigInt(Math.round(settings.faucetSol * 1e9));
  const has = await balance(rpc, FAUCET);
  if (has >= want) {
    log("info", "faucet has enough SOL", { sol: sol(has) });
    return;
  }
  await mustSend(rpc, creator, `faucet topped up to ${settings.faucetSol} SOL`, [
    getTransferSolInstruction({ source: creator, destination: FAUCET, amount: lamports(want - has) }),
  ]);
}

/** A pro rata Meteora raise that opens now and ends at `end`, bought with test dollars. */
async function createRaise(rpc: Rpc, creator: KeyPairSigner, baseMint: Address, kind: Kind, end: number) {
  const base = await generateKeyPairSigner();
  const [address] = await getProgramDerivedAddress({
    programAddress: PRESALE_PROGRAM_ADDRESS,
    seeds: ["presale", bytes.encode(base.address), bytes.encode(baseMint), bytes.encode(TEST_DOLLARS)],
  });
  const [metadata] = await getProgramDerivedAddress({
    programAddress: METAPLEX,
    seeds: ["metadata", bytes.encode(METAPLEX), bytes.encode(baseMint)],
  });
  const creatorBase = await findTokenAccount(baseMint, creator.address);
  const eventAuthority = await findPresaleEventAuthority();
  const start = await chainNow(rpc);

  const init = presale.getInitializePresaleInstruction({
    presaleMint: baseMint,
    presale: address,
    presaleAuthority: PRESALE_AUTHORITY,
    quoteTokenMint: TEST_DOLLARS,
    presaleVault: await findBaseVault(address),
    quoteTokenVault: await findQuoteVault(address),
    payerPresaleToken: creatorBase,
    creator: creator.address,
    base,
    payer: creator,
    baseTokenProgram: TOKEN_PROGRAM_ADDRESS,
    quoteTokenProgram: TOKEN_PROGRAM_ADDRESS,
    eventAuthority,
    program: PRESALE_PROGRAM_ADDRESS,
    presaleParams: {
      presaleMaximumCap: kind.cap,
      presaleMinimumCap: kind.minimum,
      presaleStartTime: start,
      presaleEndTime: end,
      whitelistMode: 0, // anyone can join
      presaleMode: 1, // pro rata
      unsoldTokenAction: 0,
      disableEarlierPresaleEndOnceCapReached: 0,
      padding: new Uint8Array(30),
    },
    lockedVestingParams: {
      immediatelyReleaseBps: 0,
      lockDuration: 0,
      vestDuration: 0,
      immediateReleaseTimestamp: 0,
      padding: new Uint8Array(24),
    },
    padding: new Uint8Array(32),
    presaleRegistries: [
      {
        buyerMinimumDepositCap: usd(1),
        buyerMaximumDepositCap: kind.cap, // Meteora refuses anything above the cap
        presaleSupply: SUPPLY,
        depositFeeBps: 0,
        padding: new Uint8Array(32),
      },
    ],
    remainingAccountInfo: { slices: [] },
  });
  // Meteora reads the token's Metaplex metadata account, as its own SDK passes it.
  const withMetadata: Instruction = { ...init, accounts: [...init.accounts, { address: metadata, role: AccountRole.READONLY }] };

  await mustSend(rpc, creator, `${kind.name} raise created`, [
    getCreateAssociatedTokenIdempotentInstruction({ payer: creator, ata: creatorBase, owner: creator.address, mint: baseMint }),
    getMintToInstruction({ mint: baseMint, token: creatorBase, mintAuthority: creator, amount: SUPPLY }),
    withMetadata,
    // The whole supply is now in the raise's vault, so the empty account goes back for its rent.
    getCloseAccountInstruction({ account: creatorBase, destination: creator.address, owner: creator }),
  ]);

  // The other backers: one made-up owner each, since a raise holds one deposit per owner.
  const creatorQuote = await findTokenAccount(TEST_DOLLARS, creator.address);
  const quoteVault = await findQuoteVault(address);
  const crowd: Instruction[] = [];
  for (const amount of kind.crowd) {
    const owner = (await generateKeyPairSigner()).address;
    const escrow = await findEscrow(address, owner);
    crowd.push(
      presale.getCreatePermissionlessEscrowInstruction({ presale: address, escrow, owner, payer: creator, eventAuthority, program: PRESALE_PROGRAM_ADDRESS }),
      presale.getDepositInstruction({
        presale: address,
        quoteTokenVault: quoteVault,
        quoteMint: TEST_DOLLARS,
        escrow,
        payerQuoteToken: creatorQuote,
        payer: creator,
        eventAuthority,
        program: PRESALE_PROGRAM_ADDRESS,
        maxAmount: amount,
        remainingAccountInfo: { slices: [] },
      })
    );
  }
  await mustSend(rpc, creator, `${kind.name} raise: other backers in`, crowd);
  return address;
}

async function raises(rpc: Rpc, creator: KeyPairSigner, faucet: KeyPairSigner) {
  if (!(await exists(rpc, TEST_DOLLARS))) throw new Error("No test dollars yet: run `showcase setup` first.");
  const kinds = Array.from({ length: settings.count }, (_, i) => (i % 2 === 0 ? HOT : QUIET));
  const needed = kinds.flatMap((k) => k.crowd).reduce((a, b) => a + b, 0n);

  // One made-up token for the whole batch to sell, and the test dollars the other backers put in.
  const baseMint = await generateKeyPairSigner();
  const creatorQuote = await findTokenAccount(TEST_DOLLARS, creator.address);
  await mustSend(rpc, creator, "batch token and test dollars ready", [
    ...(await createMint(rpc, creator, baseMint, creator.address)),
    getCreateAssociatedTokenIdempotentInstruction({ payer: creator, ata: creatorQuote, owner: creator.address, mint: TEST_DOLLARS }),
    getMintToInstruction({ mint: TEST_DOLLARS, token: creatorQuote, mintAuthority: faucet, amount: needed }),
  ]);

  const now = await chainNow(rpc);
  const made: { raise: Address; kind: string; ends: string; sol: string }[] = [];
  for (const [i, kind] of kinds.entries()) {
    const end = now + (settings.firstMinutes + i * settings.everyMinutes) * 60;
    const before = await balance(rpc, creator.address);
    const raise = await createRaise(rpc, creator, baseMint.address, kind, end);
    made.push({ raise, kind: kind.name, ends: new Date(end * 1000).toISOString(), sol: sol(before - (await balance(rpc, creator.address))) });
  }
  console.table(made);
}

interface Listed {
  address: Address;
  owner: Address;
  baseMint: Address;
  start: number;
  end: number;
  kind: Kind["name"];
}

/** Every raise the site lists: made by one of RAISE_CREATORS, in test dollars. */
async function listed(rpc: Rpc): Promise<Listed[]> {
  const decoder = presale.getPresaleDecoder();
  const lists = await Promise.all(
    RAISE_CREATORS.map((creator) =>
      withRetry("getProgramAccounts", () =>
        rpc
          .getProgramAccounts(PRESALE_PROGRAM_ADDRESS, {
            commitment: "confirmed",
            encoding: "base64",
            filters: [
              { dataSize: BigInt(presale.getPresaleSize()) },
              { memcmp: { offset: 8n, bytes: creator as string as Base58EncodedBytes, encoding: "base58" } },
              { memcmp: { offset: 40n, bytes: TEST_DOLLARS as string as Base58EncodedBytes, encoding: "base58" } },
            ],
          })
          .send()
      )
    )
  );
  return lists.flat().map(({ pubkey, account }) => {
    const d = decoder.decode(getBase64Encoder().encode(account.data[0]));
    return {
      address: pubkey,
      owner: d.owner,
      baseMint: d.baseMint,
      start: Number(d.presaleStartTime),
      end: Number(d.presaleEndTime),
      kind: d.presaleMaximumCap === HOT.cap ? "hot" : "quiet",
    };
  });
}

/** The scheduled job: opens what `plan` asks for, at most four raises a run, never below 0.05 SOL. */
async function keep(rpc: Rpc, creator: KeyPairSigner, faucet: KeyPairSigner) {
  const now = await chainNow(rpc);
  if (now > settings.keepUntil) {
    log("info", "past KEEP_UNTIL: opening no more raises", { until: new Date(settings.keepUntil * 1000).toISOString() });
    return;
  }
  const raises = await listed(rpc);
  const wanted = plan(raises, now, settings.keepOpen, settings.keepEveryMinutes * 60).slice(0, 4);
  const open = raises.filter((r) => r.start <= now && r.end > now);
  log("info", "keep", {
    open: open.length,
    soonest: open.length ? new Date(Math.min(...open.map((r) => r.end)) * 1000).toISOString() : "none",
    toOpen: wanted.map((w) => `${w.kind} ${new Date(w.end * 1000).toISOString()}`).join(", ") || "nothing",
  });
  if (wanted.length === 0 || settings.dryRun) return;

  // The made-up token of this wallet's newest raise is reused while this wallet can still mint it.
  const mine = raises.filter((r) => r.owner === creator.address).sort((a, b) => b.end - a.end);
  let baseMint = mine.length && (await mintAuthority(rpc, mine[0].baseMint)) === creator.address ? mine[0].baseMint : undefined;
  const creatorQuote = await findTokenAccount(TEST_DOLLARS, creator.address);
  const needed = wanted.map((w) => (w.kind === "hot" ? HOT : QUIET)).flatMap((k) => k.crowd).reduce((a, b) => a + b, 0n);
  const fresh = baseMint ? undefined : await generateKeyPairSigner();
  await mustSend(rpc, creator, "test dollars for the other backers", [
    ...(fresh ? await createMint(rpc, creator, fresh, creator.address) : []),
    getCreateAssociatedTokenIdempotentInstruction({ payer: creator, ata: creatorQuote, owner: creator.address, mint: TEST_DOLLARS }),
    getMintToInstruction({ mint: TEST_DOLLARS, token: creatorQuote, mintAuthority: faucet, amount: needed }),
  ]);
  baseMint ??= fresh!.address;

  for (const w of wanted) {
    const has = await balance(rpc, creator.address);
    if (has < 50_000_000n) {
      log("warn", "demo wallet is low on SOL; no more raises until it is topped up", { sol: sol(has), wallet: creator.address });
      process.exitCode = 1;
      return;
    }
    const raise = await createRaise(rpc, creator, baseMint, w.kind === "hot" ? HOT : QUIET, w.end);
    log("info", "opened", { raise, kind: w.kind, ends: new Date(w.end * 1000).toISOString(), sol: sol(has - (await balance(rpc, creator.address))) });
  }
}

/** A mint's authority, if it has one. */
async function mintAuthority(rpc: Rpc, mint: Address): Promise<Address | undefined> {
  const { value } = await withRetry("getAccountInfo", () => rpc.getAccountInfo(mint, { commitment: "confirmed", encoding: "base64" }).send());
  if (!value) return undefined;
  const data = getBase64Encoder().encode(value.data[0]);
  if (data.length < 36 || data[0] !== 1) return undefined;
  return getAddressDecoder().decode(data.slice(4, 36));
}

async function main() {
  const command = process.argv[2];
  if (command !== "setup" && command !== "raises" && command !== "keep") {
    console.error("Usage: showcase setup | showcase raises | showcase keep");
    process.exit(2);
  }
  const rpc = createSolanaRpc(config.rpcUrl);
  await assertNotMainnet(rpc);
  const creator = await loadSigner(config.wallet);
  if (!(RAISE_CREATORS as readonly Address[]).includes(creator.address))
    throw new Error(`The site lists raises made by ${RAISE_CREATORS.join(" or ")}; WALLET is ${creator.address}.`);
  const faucet = await loadSigner(settings.faucetWallet);
  if (faucet.address !== FAUCET) throw new Error(`${settings.faucetWallet} is not the faucet ${FAUCET}.`);

  const before = await balance(rpc, creator.address);
  if (command === "setup") await setup(rpc, creator);
  else if (command === "raises") await raises(rpc, creator, faucet);
  else await keep(rpc, creator, faucet);
  const after = await balance(rpc, creator.address);
  log("info", "done", { spentSol: sol(before - after), leftSol: sol(after) });
}

main().catch((e) => {
  log("error", "showcase stopped", { reason: e instanceof Error ? e.message : String(e) });
  process.exit(1);
});
