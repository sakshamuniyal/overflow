/**
 * Talking to the chain: reads with retries, and transactions that are
 * simulated before they are sent and sent again if they expire.
 */
import {
  appendTransactionMessageInstructions,
  type Address,
  type Base58EncodedBytes,
  createSolanaRpc,
  createTransactionMessage,
  getBase58Decoder,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getSignatureFromTransaction,
  type Instruction,
  isSolanaError,
  type KeyPairSigner,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Signature,
  SOLANA_ERROR__JSON_RPC__INTERNAL_ERROR,
  SOLANA_ERROR__JSON_RPC__SERVER_ERROR_MIN_CONTEXT_SLOT_NOT_REACHED,
  SOLANA_ERROR__JSON_RPC__SERVER_ERROR_NODE_UNHEALTHY,
  SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR,
} from "@solana/kit";
import { fetchSysvarClock } from "@solana/sysvars";
import {
  getRouteDecoder,
  getRouteSize,
  OVERFLOW_PROGRAM_ADDRESS,
  overflowErrorName,
  presale,
  ROUTE_DISCRIMINATOR,
  type Route,
} from "@overflow/client";
import { log, reason } from "./log";

export type Rpc = ReturnType<typeof createSolanaRpc>;

const MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Rate limits, server trouble and dropped connections are worth another try; anything else is not. */
function isTransient(e: unknown): boolean {
  if (isSolanaError(e, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR)) {
    const status = e.context.statusCode;
    return status === 429 || status >= 500;
  }
  if (
    isSolanaError(e, SOLANA_ERROR__JSON_RPC__SERVER_ERROR_NODE_UNHEALTHY) ||
    isSolanaError(e, SOLANA_ERROR__JSON_RPC__SERVER_ERROR_MIN_CONTEXT_SLOT_NOT_REACHED) ||
    isSolanaError(e, SOLANA_ERROR__JSON_RPC__INTERNAL_ERROR)
  ) {
    return true;
  }
  // Other Solana errors describe the request itself. Anything that is not a
  // Solana error here is the network: fetch failed, connection reset, timeout.
  return !isSolanaError(e);
}

/** Runs `fn`, waiting longer after each transient failure (about 0.5, 1, 2, 4 s, with jitter). */
export async function withRetry<T>(what: string, fn: () => Promise<T>, attempts = 5): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt >= attempts || !isTransient(e)) throw e;
      const waitMs = Math.round(Math.min(500 * 2 ** (attempt - 1), 8_000) * (0.5 + Math.random()));
      log("warn", "rpc retry", { what, attempt, waitMs, reason: reason(e) });
      await sleep(waitMs);
    }
  }
}

/** Refuses to run against mainnet: the program is unaudited and this is a devnet demo. */
export async function assertNotMainnet(rpc: Rpc) {
  const genesis = await withRetry("getGenesisHash", () => rpc.getGenesisHash().send());
  if (genesis === MAINNET_GENESIS) throw new Error("This RPC is mainnet. Overflow runs on devnet with test tokens only.");
}

/** The time programs see, which can be seconds away from this computer's clock. */
export async function chainNow(rpc: Rpc): Promise<number> {
  const clock = await withRetry("clock", () => fetchSysvarClock(rpc));
  return Number(clock.unixTimestamp);
}

/** Every route account of the program. */
export async function fetchRoutes(rpc: Rpc): Promise<{ address: Address; route: Route }[]> {
  const accounts = await withRetry("getProgramAccounts", () =>
    rpc
      .getProgramAccounts(OVERFLOW_PROGRAM_ADDRESS, {
        encoding: "base64",
        filters: [
          { dataSize: BigInt(getRouteSize()) },
          { memcmp: { offset: 0n, bytes: getBase58Decoder().decode(ROUTE_DISCRIMINATOR) as Base58EncodedBytes, encoding: "base58" } },
        ],
      })
      .send()
  );
  const decoder = getRouteDecoder();
  return accounts.map(({ pubkey, account }) => ({
    address: pubkey,
    route: decoder.decode(getBase64Encoder().encode(account.data[0])),
  }));
}

export async function fetchPresales(rpc: Rpc, addresses: Address[]) {
  return (await withRetry("fetchPresales", () => presale.fetchAllPresale(rpc, addresses))).map((a) => a.data);
}

export async function tokenBalance(rpc: Rpc, account: Address): Promise<bigint> {
  const { value } = await withRetry("getTokenAccountBalance", () => rpc.getTokenAccountBalance(account).send());
  return BigInt(value.amount);
}

export type Sent =
  | { ok: true; signature: Signature }
  | { ok: false; reason: string; signature?: Signature; logs?: readonly string[] };

const jsonSafe = (_: string, v: unknown) => (typeof v === "bigint" ? Number(v) : v);

/** Why a transaction failed, with Overflow's error names. */
export function explain(err: unknown, ixs: readonly Instruction[]): string {
  const failed = (err as { InstructionError?: [unknown, unknown] } | null)?.InstructionError;
  if (Array.isArray(failed)) {
    const [index, inner] = failed;
    const program = ixs[Number(index)]?.programAddress;
    const custom = (inner as { Custom?: unknown } | null)?.Custom;
    if (custom !== undefined) {
      const code = Number(custom);
      const name = program === OVERFLOW_PROGRAM_ADDRESS ? overflowErrorName(code) : undefined;
      return `instruction ${index}: ${name ?? `error ${code} from ${program}`}`;
    }
    return `instruction ${index}: ${typeof inner === "string" ? inner : JSON.stringify(inner, jsonSafe)}`;
  }
  return typeof err === "string" ? err : JSON.stringify(err, jsonSafe);
}

/**
 * Simulates, then sends and waits for confirmation. A transaction that would
 * fail is not sent, so losing a race with another bot costs nothing. If the
 * blockhash expires before the transaction lands, it is rebuilt and sent
 * again: an expired transaction can never land, so it cannot run twice.
 */
export async function send(rpc: Rpc, payer: KeyPairSigner, ixs: Instruction[]): Promise<Sent> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const { value: blockhash } = await withRetry("getLatestBlockhash", () =>
      rpc.getLatestBlockhash({ commitment: "confirmed" }).send()
    );
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(payer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
      (m) => appendTransactionMessageInstructions(ixs, m)
    );
    const tx = await signTransactionMessageWithSigners(message);
    const wire = getBase64EncodedWireTransaction(tx);
    const signature = getSignatureFromTransaction(tx);

    const simulation = await withRetry("simulateTransaction", () =>
      rpc.simulateTransaction(wire, { encoding: "base64", commitment: "confirmed" }).send()
    );
    if (simulation.value.err) {
      return { ok: false, reason: explain(simulation.value.err, ixs), logs: simulation.value.logs ?? [] };
    }

    const broadcast = () =>
      withRetry("sendTransaction", () =>
        rpc.sendTransaction(wire, { encoding: "base64", skipPreflight: true, maxRetries: 0n }).send()
      );
    await broadcast();
    for (;;) {
      await sleep(1_500);
      const { value } = await withRetry("getSignatureStatuses", () => rpc.getSignatureStatuses([signature]).send());
      const status = value[0];
      if (status?.err) return { ok: false, reason: explain(status.err, ixs), signature };
      if (status && status.confirmationStatus !== "processed") return { ok: true, signature };
      const height = await withRetry("getBlockHeight", () => rpc.getBlockHeight({ commitment: "confirmed" }).send());
      if (height > blockhash.lastValidBlockHeight) break;
      await broadcast().catch((e) => log("warn", "rebroadcast failed", { signature, reason: reason(e) }));
    }
    log("warn", "transaction expired before it landed; sending again", { signature, attempt });
  }
  return { ok: false, reason: "expired three times without landing" };
}
