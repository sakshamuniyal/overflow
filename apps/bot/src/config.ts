import os from "node:os";
import path from "node:path";

/** Everything the bot reads from its environment. */
export const config = {
  rpcUrl: process.env.RPC_URL ?? "https://api.devnet.solana.com",
  /** A keypair file. The bot only pays fees and escrow rent; it holds no power over routes. */
  wallet: process.env.WALLET ?? path.join(os.homedir(), ".config/solana/id.json"),
  pollMs: Number(process.env.POLL_MS ?? 5_000),
  /** Port for GET /health. 0 turns it off. */
  healthPort: Number(process.env.HEALTH_PORT ?? 8787),
  /** Stop once every route is finished. */
  once: Boolean(process.env.ONCE),
  /** Stop after this many rounds (0: never). */
  rounds: Number(process.env.ROUNDS ?? 0),
  /**
   * Stop once the next round would start after this time, in unix seconds (0: never). The
   * scheduled job sets it to just past the next 10-minute mark, so it keeps looking until then.
   */
  stopAt: Number(process.env.STOP_AT ?? 0),
  /** "json" for one JSON object per line; anything else for plain lines. */
  logFormat: process.env.LOG_FORMAT ?? "text",
};
