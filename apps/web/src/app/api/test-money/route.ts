/**
 * Test money: tops a devnet wallet up to $20,000 in test dollars, and sends
 * a little devnet SOL for fees if it has almost none.
 *
 * The faucet key comes from the server’s environment only: FAUCET_KEY (the
 * key file’s JSON array, set in Vercel’s settings) or, on a developer’s own
 * machine, FAUCET_KEY_FILE (a path to that file). It never reaches the browser.
 *
 * Limits: a wallet that already holds $20,000 gets nothing more, and one
 * address can ask five times an hour. The address limit lives in this
 * server’s memory, so it is best effort: the money is worthless either way.
 */
import {
  type Address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  type Instruction,
  isAddress,
  type KeyPairSigner,
  lamports,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { getCreateAssociatedTokenIdempotentInstruction, getMintToInstruction } from "@solana-program/token";
import { FAUCET, findTokenAccount, TEST_DOLLAR_DECIMALS, TEST_DOLLARS } from "@overflow/client";
import { readFile } from "node:fs/promises";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GRANT = 20_000n * 10n ** BigInt(TEST_DOLLAR_DECIMALS);
/** Below this a wallet gets SOL: enough for a route, its escrows and many fees. */
const SOL_FLOOR = 20_000_000n; // 0.02 SOL
const SOL_DRIP = 50_000_000n; // 0.05 SOL
/** The faucet keeps this much for its own fees and token accounts. */
const FAUCET_RESERVE = 100_000_000n;
const MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";

const rpc = createSolanaRpc(process.env.RPC_URL || process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com");
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const asks = new Map<string, number[]>();
const HOUR = 3_600_000;
function tooMany(key: string): boolean {
  const now = Date.now();
  const recent = (asks.get(key) ?? []).filter((t) => now - t < HOUR);
  if (recent.length >= 5) return true;
  asks.set(key, [...recent, now]);
  if (asks.size > 10_000) asks.clear();
  return false;
}

let faucet: Promise<KeyPairSigner> | undefined;
async function loadFaucet(): Promise<KeyPairSigner> {
  const inline = process.env.FAUCET_KEY;
  const file = process.env.FAUCET_KEY_FILE;
  if (!inline && !file) throw new NotSetUp();
  const bytes = new Uint8Array(JSON.parse(inline ?? (await readFile(file!, "utf8"))));
  const signer = await createKeyPairSignerFromBytes(bytes);
  if (signer.address !== FAUCET) throw new Error("The faucet key does not match the faucet address in @overflow/client.");
  return signer;
}
class NotSetUp extends Error {}

let checkedNetwork: Promise<void> | undefined;
const onDevnet = () =>
  (checkedNetwork ??= rpc
    .getGenesisHash()
    .send()
    .then((hash) => {
      if (hash === MAINNET_GENESIS) throw new Error("This server’s RPC is mainnet. Test money is devnet only.");
    }));

async function balanceOf(account: Address): Promise<bigint> {
  const { value } = await rpc.getTokenAccountBalance(account, { commitment: "confirmed" }).send().catch(() => ({ value: { amount: "0" } }));
  return BigInt(value.amount);
}

const reply = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { wallet?: unknown } | null;
  const wallet = typeof body?.wallet === "string" ? body.wallet.trim() : "";
  if (!isAddress(wallet)) return reply(400, { message: "That isn’t a Solana address." });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (tooMany(`ip:${ip}`) || tooMany(`wallet:${wallet}`)) {
    return reply(429, { message: "That’s a lot of test money already. Try again in an hour." });
  }

  try {
    await onDevnet();
    const signer = await (faucet ??= loadFaucet().catch((e) => {
      faucet = undefined;
      throw e;
    }));
    const owner = wallet as Address;
    const ata = await findTokenAccount(TEST_DOLLARS, owner);
    const [held, { value: sol }, { value: faucetSol }] = await Promise.all([
      balanceOf(ata),
      rpc.getBalance(owner, { commitment: "confirmed" }).send(),
      rpc.getBalance(signer.address, { commitment: "confirmed" }).send(),
    ]);
    const dollars = held < GRANT ? GRANT - held : 0n;
    const drip = sol < SOL_FLOOR && faucetSol > FAUCET_RESERVE + SOL_DRIP ? SOL_DRIP : 0n;
    if (dollars === 0n && drip === 0n) {
      return reply(409, {
        message:
          sol < SOL_FLOOR
            ? "Your wallet already has $20,000 in test dollars, and the faucet is out of devnet SOL for now."
            : "Your wallet already has $20,000 or more in test dollars and enough devnet SOL.",
      });
    }

    const instructions: Instruction[] = [];
    if (dollars > 0n) {
      instructions.push(
        getCreateAssociatedTokenIdempotentInstruction({ payer: signer, ata, owner, mint: TEST_DOLLARS }),
        getMintToInstruction({ mint: TEST_DOLLARS, token: ata, mintAuthority: signer, amount: dollars })
      );
    }
    if (drip > 0n) instructions.push(getTransferSolInstruction({ source: signer, destination: owner, amount: lamports(drip) }));

    const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(signer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
      (m) => appendTransactionMessageInstructions(instructions, m)
    );
    const tx = await signTransactionMessageWithSigners(message);
    const wire = getBase64EncodedWireTransaction(tx);
    const signature = getSignatureFromTransaction(tx);
    const simulation = await rpc.simulateTransaction(wire, { encoding: "base64", commitment: "confirmed" }).send();
    if (simulation.value.err) {
      return reply(502, { message: "Devnet refused the test money. Try again in a minute." });
    }
    const send = () => rpc.sendTransaction(wire, { encoding: "base64", skipPreflight: true, maxRetries: 0n }).send();
    await send();
    for (let i = 0; i < 40; i++) {
      await sleep(1_000);
      const { value } = await rpc.getSignatureStatuses([signature]).send();
      const status = value[0];
      if (status?.err) return reply(502, { message: "Devnet refused the test money. Try again in a minute.", signature });
      if (status && status.confirmationStatus !== "processed") {
        return reply(200, { signature, dollars: dollars.toString(), sol: drip.toString() });
      }
      if (i % 4 === 3) await send().catch(() => {});
    }
    return reply(504, { message: "Devnet is slow right now. Check your balance in a minute before asking again.", signature });
  } catch (e) {
    if (e instanceof NotSetUp) return reply(503, { message: "Test money isn’t switched on for this copy of the site." });
    return reply(502, { message: "Devnet can’t be reached right now. Try again in a minute." });
  }
}
