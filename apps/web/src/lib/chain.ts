/**
 * Everything the pages read from devnet, and the one way they send a
 * transaction: simulated first, signed in the wallet, then sent through our
 * own connection and watched until it lands.
 */
import {
  appendTransactionMessageInstructions,
  type Address,
  type Base58EncodedBytes,
  compileTransaction,
  createDefaultRpcTransport,
  createSolanaRpcFromTransport,
  createTransactionMessage,
  getAddressEncoder,
  getBase58Decoder,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getSignatureFromTransaction,
  type Instruction,
  isSolanaError,
  pipe,
  type RpcTransport,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Signature,
  SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR,
  type TransactionModifyingSigner,
} from "@solana/kit";
import { fetchSysvarClock } from "@solana/sysvars";
import {
  findTokenAccount,
  getRouteDecoder,
  getRouteSize,
  OVERFLOW_PROGRAM_ADDRESS,
  presale,
  PRESALE_PROGRAM_ADDRESS,
  RAISE_CREATORS,
  ROUTE_DISCRIMINATOR,
  type Route,
  TEST_DOLLARS,
} from "@overflow/client";
import { explainFailure } from "./errors";

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";
export const CHAIN = "solana:devnet" as const;

/** Public devnet sometimes leaves a request hanging. Each one gives up after
 * this long, so the page says devnet is slow and the next read tries again. */
const REQUEST_TIMEOUT_MS = 20_000;
const http = createDefaultRpcTransport({ url: RPC_URL });
const withTimeout = (<TResponse>(config: Parameters<RpcTransport>[0]) => {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = config.signal && "any" in AbortSignal ? AbortSignal.any([config.signal, timeout]) : (config.signal ?? timeout);
  return http<TResponse>({ ...config, signal });
}) as RpcTransport;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Public devnet answers 429 when it is busy, and asks for about 10 seconds.
 * A refused request waits and tries again, longer each time, before the page
 * hears about it. (Browsers cannot read Retry-After across origins.) */
const BUSY_WAITS_MS = [1_500, 4_000, 10_000];
const isBusy = (e: unknown) => isSolanaError(e, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR) && e.context.statusCode === 429;
const retryAfterMs = (e: unknown) => {
  if (!isSolanaError(e, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR)) return undefined;
  const seconds = Number(e.context.headers?.get?.("retry-after"));
  return seconds > 0 ? Math.min(seconds, 15) * 1_000 : undefined;
};
const patient = (async <TResponse>(config: Parameters<RpcTransport>[0]) => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await withTimeout<TResponse>(config);
    } catch (e) {
      if (!isBusy(e) || attempt >= BUSY_WAITS_MS.length || config.signal?.aborted) throw e;
      await sleep(retryAfterMs(e) ?? BUSY_WAITS_MS[attempt] * (0.8 + Math.random() * 0.4));
    }
  }
}) as RpcTransport;
export const rpc = createSolanaRpcFromTransport(patient);

const cluster = RPC_URL.includes("devnet") ? "?cluster=devnet" : `?cluster=custom&customUrl=${encodeURIComponent(RPC_URL)}`;
export const explorer = {
  tx: (signature: string) => `https://explorer.solana.com/tx/${signature}${cluster}`,
  address: (address: string) => `https://explorer.solana.com/address/${address}${cluster}`,
};

const READ = "confirmed" as const;
const base58 = (address: Address) => getBase58Decoder().decode(getAddressEncoder().encode(address)) as Base58EncodedBytes;

/** The time programs see, as an offset from this computer’s clock, which can be off. */
export async function chainOffset(): Promise<number> {
  const clock = await fetchSysvarClock(rpc, { commitment: READ });
  return Number(clock.unixTimestamp) - Date.now() / 1000;
}

export interface RaiseView {
  address: Address;
  /** 1 for the first test raise ever made, and so on. Stable: raises are never deleted. */
  number: number;
  cap: bigint;
  minimum: bigint;
  /** Everything offered so far. */
  offered: bigint;
  backers: number;
  start: number;
  end: number;
  buyerMinimum: bigint;
  buyerMaximum: bigint;
  baseMint: Address;
}

const toView = (address: Address, p: presale.Presale, number: number): RaiseView => ({
  address,
  number,
  cap: p.presaleMaximumCap,
  minimum: p.presaleMinimumCap,
  offered: p.totalDeposit,
  backers: Number(p.totalEscrow),
  start: Number(p.presaleStartTime),
  end: Number(p.presaleEndTime),
  buyerMinimum: p.presaleRegistries[0].buyerMinimumDepositCap,
  buyerMaximum: p.presaleRegistries[0].buyerMaximumDepositCap,
  baseMint: p.baseMint,
});

/** Every test raise, oldest first: made by one of our raise creators, priced in test dollars. */
export async function fetchRaises(): Promise<RaiseView[]> {
  const lists = await Promise.all(
    RAISE_CREATORS.map((creator) =>
      rpc
        .getProgramAccounts(PRESALE_PROGRAM_ADDRESS, {
          commitment: READ,
          encoding: "base64",
          filters: [
            { dataSize: BigInt(presale.getPresaleSize()) },
            { memcmp: { offset: 8n, bytes: base58(creator), encoding: "base58" } },
            { memcmp: { offset: 40n, bytes: base58(TEST_DOLLARS), encoding: "base58" } },
          ],
        })
        .send()
    )
  );
  const accounts = lists.flat();
  const decoder = presale.getPresaleDecoder();
  const views = accounts
    .map(({ pubkey, account }) => ({ address: pubkey, data: decoder.decode(getBase64Encoder().encode(account.data[0])) }))
    .sort((a, b) => Number(a.data.createdAt - b.data.createdAt) || a.address.localeCompare(b.address))
    .map(({ address, data }, i) => toView(address, data, i + 1));
  remember(views);
  return views;
}

/** Raise numbers never change, so every page remembers them once read, here and
 * on later visits, and a failed read never loses a name. */
const NUMBERS_KEY = `overflow:raise-numbers:${RAISE_CREATORS.join(",")}`;
let numbers: Map<Address, number> | undefined;
let numbersReadAt = 0;

function knownNumbers(): Map<Address, number> {
  if (!numbers) {
    numbers = new Map();
    try {
      const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(NUMBERS_KEY);
      for (const [address, n] of Object.entries(saved ? (JSON.parse(saved) as Record<string, unknown>) : {}))
        if (Number.isInteger(n) && (n as number) > 0) numbers.set(address as Address, n as number);
    } catch {
      // Storage switched off or unreadable: remember for this visit only.
    }
  }
  return numbers;
}

function remember(views: RaiseView[]) {
  const known = knownNumbers();
  for (const r of views) known.set(r.address, r.number);
  numbersReadAt = Date.now();
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(NUMBERS_KEY, JSON.stringify(Object.fromEntries(known)));
  } catch {
    // As above.
  }
}

/** A test raise's number, if it has been read. */
export const raiseNumber = (address: Address) => knownNumbers().get(address);

/** Reads the raises list only when one of these raises has no number yet, and
 * then at most once a minute: a raise someone else made never has one. */
export async function learnRaiseNumbers(addresses: Address[]): Promise<void> {
  const known = knownNumbers();
  if (addresses.every((a) => known.has(a)) || Date.now() - numbersReadAt < 60_000) return;
  await fetchRaises().catch(() => {});
}

/** The routes a wallet owns, newest first. */
export async function fetchRoutesOf(owner: Address): Promise<{ address: Address; route: Route }[]> {
  const accounts = await rpc
    .getProgramAccounts(OVERFLOW_PROGRAM_ADDRESS, {
      commitment: READ,
      encoding: "base64",
      filters: [
        { dataSize: BigInt(getRouteSize()) },
        { memcmp: { offset: 0n, bytes: getBase58Decoder().decode(ROUTE_DISCRIMINATOR) as Base58EncodedBytes, encoding: "base58" } },
        { memcmp: { offset: 8n, bytes: base58(owner), encoding: "base58" } },
      ],
    })
    .send();
  const decoder = getRouteDecoder();
  return accounts
    .map(({ pubkey, account }) => ({ address: pubkey, route: decoder.decode(getBase64Encoder().encode(account.data[0])) }))
    .sort((a, b) => Number(b.route.createdAt - a.route.createdAt));
}

/** A token account’s balance; zero if it does not exist yet. */
export async function tokenBalance(account: Address): Promise<bigint> {
  const { value } = await rpc.getAccountInfo(account, { commitment: READ, encoding: "base64" }).send();
  if (!value) return 0n;
  const bytes = getBase64Encoder().encode(value.data[0]);
  if (bytes.length < 72) return 0n;
  return new DataView(bytes.buffer, bytes.byteOffset + 64, 8).getBigUint64(0, true);
}

export const testDollarsOf = async (owner: Address) => tokenBalance(await findTokenAccount(TEST_DOLLARS, owner));

export async function solOf(owner: Address): Promise<bigint> {
  const { value } = await rpc.getBalance(owner, { commitment: READ }).send();
  return value;
}

export type Stage = "checking" | "signing" | "sending" | "confirming";

/** A transaction that did not happen, with what to tell the visitor. */
export class SendError extends Error {
  constructor(
    message: string,
    readonly kind: "refused" | "cancelled" | "failed" | "expired" | "network",
    readonly signature?: Signature
  ) {
    super(message);
  }
}

const isRejection = (e: unknown) => {
  const err = e as { code?: unknown; message?: unknown; name?: unknown } | null;
  return err?.code === 4001 || /reject|denied|cancel|declin|closed/i.test(String(err?.message ?? err?.name ?? ""));
};

/**
 * Checks the transaction against devnet before the wallet asks anything, so
 * a step that would fail is explained instead of signed. Then the wallet
 * signs, we send it ourselves and watch until it is confirmed, sending it
 * again while it is still valid. A transaction that expires can never land,
 * so trying again cannot make anything happen twice.
 */
export async function sendWithWallet(
  signer: TransactionModifyingSigner,
  instructions: Instruction[],
  onStage: (stage: Stage) => void = () => {}
): Promise<Signature> {
  onStage("checking");
  let blockhash;
  try {
    ({ value: blockhash } = await rpc.getLatestBlockhash({ commitment: READ }).send());
  } catch {
    throw new SendError("Devnet can’t be reached right now. Nothing was sent. Check your connection and try again.", "network");
  }
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(signer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m)
  );

  const unsigned = getBase64EncodedWireTransaction(compileTransaction(message));
  const simulation = await rpc
    .simulateTransaction(unsigned, { encoding: "base64", commitment: READ, sigVerify: false, replaceRecentBlockhash: true })
    .send()
    .catch(() => {
      throw new SendError("Devnet can’t be reached right now. Nothing was sent. Check your connection and try again.", "network");
    });
  if (simulation.value.err) {
    throw new SendError(explainFailure(simulation.value.err, instructions, simulation.value.logs ?? []), "refused");
  }

  onStage("signing");
  let signed;
  try {
    signed = await signTransactionMessageWithSigners(message);
  } catch (e) {
    if (isRejection(e)) throw new SendError("You cancelled in your wallet. Nothing was sent.", "cancelled");
    throw new SendError(`Your wallet could not sign: ${e instanceof Error ? e.message : String(e)}`, "failed");
  }
  const wire = getBase64EncodedWireTransaction(signed);
  const signature = getSignatureFromTransaction(signed);

  onStage("sending");
  const broadcast = () => rpc.sendTransaction(wire, { encoding: "base64", skipPreflight: true, maxRetries: 0n }).send();
  try {
    await broadcast();
  } catch {
    throw new SendError("Devnet can’t be reached right now. Nothing was sent. Check your connection and try again.", "network");
  }
  onStage("confirming");
  for (;;) {
    await sleep(1_500);
    try {
      const { value } = await rpc.getSignatureStatuses([signature]).send();
      const status = value[0];
      if (status?.err) throw new SendError(explainFailure(status.err, instructions, []), "failed", signature);
      if (status && status.confirmationStatus !== "processed") return signature;
      const height = await rpc.getBlockHeight({ commitment: READ }).send();
      if (height > blockhash.lastValidBlockHeight) {
        throw new SendError("It took too long to land and has expired, so nothing happened. Try again.", "expired", signature);
      }
      await broadcast().catch(() => {});
    } catch (e) {
      if (e instanceof SendError) throw e;
      // A dropped connection while watching: keep watching until the blockhash says it is too late.
    }
  }
}
