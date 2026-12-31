/**
 * The automatic part. Watches every route and moves its money on as soon as a
 * raise closes. It holds no special power: anyone can run it, and the program
 * only ever sends funds to the raises a backer ranked, or back to the backer.
 *
 *   pnpm bot              # keep watching
 *   ONCE=1 pnpm bot       # stop when every route is finished
 *   ROUNDS=3 pnpm bot     # send what is due, three rounds, then stop
 *   STOP_AT=<unix seconds> pnpm bot   # keep watching until then (the scheduled job)
 *
 * Safe to run twice at once: each call is simulated before it is sent, so
 * the bot that loses a race usually pays nothing. The program refuses a roll
 * or entry that has already happened; a second sweep or claim moves nothing.
 */
import { createKeyPairSignerFromBytes, createSolanaRpc, type Address, type Instruction } from "@solana/kit";
import {
  claim,
  findTokenAccount,
  LegStatus,
  nextAction,
  presaleTimes,
  type NextAction,
  type Route,
  stepInstructions,
} from "@overflow/client";
import { readFileSync } from "node:fs";
import { assertNotMainnet, chainNow, fetchPresales, fetchRoutes, send, tokenBalance, withRetry } from "./chain";
import { config } from "./config";
import { startHealth, stats } from "./health";
import { log, reason } from "./log";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const short = (a: Address) => a.slice(0, 6);
const explorer = (signature: string) =>
  `https://explorer.solana.com/tx/${signature}` +
  (config.rpcUrl.includes("devnet") ? "?cluster=devnet" : `?cluster=custom&customUrl=${encodeURIComponent(config.rpcUrl)}`);

const describe = (a: NextAction) =>
  a.kind === "wait" ? `wait until ${new Date(a.until * 1000).toISOString()}` : a.kind === "rollInto" ? `roll leg ${a.leg} into leg ${a.next}` : "leg" in a ? `${a.kind} leg ${a.leg}` : a.kind;

async function main() {
  const rpc = createSolanaRpc(config.rpcUrl);
  await assertNotMainnet(rpc);
  const bot = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(config.wallet, "utf8"))));
  stats.wallet = bot.address;
  const { value: lamports } = await withRetry("getBalance", () => rpc.getBalance(bot.address).send());
  log("info", "bot started", { wallet: bot.address, sol: Number(lamports) / 1e9, pollMs: config.pollMs });
  if (lamports < 50_000_000n) log("warn", "wallet is low on SOL; it pays fees and escrow rent", { sol: Number(lamports) / 1e9 });
  startHealth(config.healthPort, config.pollMs);

  const finished = new Set<Address>();
  const claimed = new Set<string>();
  /** What each route was last waiting for, so a wait is logged once, not every round. */
  const lastSeen = new Map<Address, string>();

  /** Sends the next step for one route. Once only claims are left, returns its raises' token mints. */
  async function step(address: Address, route: Route, now: number): Promise<Address[] | undefined> {
    const legs = route.legs.slice(0, route.legCount);
    const raises = await fetchPresales(rpc, legs.map((l) => l.presale));
    const balance = await tokenBalance(rpc, await findTokenAccount(route.quoteMint, address));
    const action = nextAction(route, raises.map(presaleTimes), balance, now);

    const said = describe(action);
    if (lastSeen.get(address) !== said) {
      lastSeen.set(address, said);
      log("info", "route", { route: short(address), next: said, vault: balance });
    }

    if (action.kind === "wait") return undefined;
    if (action.kind === "done") return raises.map((r) => r.baseMint);
    const ixs = await stepInstructions(action, {
      cranker: bot,
      route: address,
      owner: route.owner,
      quoteMint: route.quoteMint,
      presales: legs.map((l) => l.presale),
    });
    await submit(address, said, ixs);
    return undefined;
  }

  /** Sends the bought tokens of every settled raise to the backer, once each. */
  async function claimAll(address: Address, route: Route, baseMints: Address[]) {
    for (let leg = 0; leg < route.legCount; leg++) {
      const key = `${address}:${leg}`;
      if (route.legs[leg].status !== LegStatus.Settled || claimed.has(key)) continue;
      const ixs = await claim({ payer: bot, owner: route.owner, route: address, presale: route.legs[leg].presale, baseMint: baseMints[leg], leg });
      // Sent only if the backer's token balance would go up, so a restart or a
      // second bot does not pay for claims that move nothing. A refused claim
      // is not ours to repeat either.
      await submit(address, `claim leg ${leg}`, ixs, await findTokenAccount(baseMints[leg], route.owner));
      claimed.add(key);
    }
  }

  async function submit(address: Address, what: string, ixs: Instruction[], mustIncrease?: Address) {
    // A random pause spreads out two bots that saw the same moment, so the
    // later one usually sees the earlier one's step in its simulation.
    await sleep(Math.random() * 2_000);
    const result = await send(rpc, bot, ixs, { mustIncrease });
    if (result.ok) {
      stats.sent++;
      log("info", "sent", { route: short(address), action: what, tx: explorer(result.signature) });
    } else if (result.nothingToDo) {
      stats.refused++;
      log("info", "skipped: nothing to move", { route: short(address), action: what });
    } else if (!result.signature) {
      stats.refused++;
      log("info", "skipped: the simulation refused it (another bot may have done it already)", {
        route: short(address), action: what, reason: result.reason,
      });
    } else {
      log("warn", "landed but failed", { route: short(address), action: what, reason: result.reason, tx: explorer(result.signature) });
    }
  }

  const lookingSince = Date.now();
  for (;;) {
    try {
      const routes = await fetchRoutes(rpc);
      const now = await chainNow(rpc);
      const settled: { address: Address; route: Route; baseMints: Address[] }[] = [];
      for (const { address, route } of routes) {
        if (finished.has(address)) continue;
        try {
          const baseMints = await step(address, route, now);
          if (baseMints) settled.push({ address, route, baseMints });
        } catch (e) {
          log("warn", "route step failed; trying again next round", { route: short(address), reason: reason(e) });
        }
      }
      // Claims last: a new bot checks every finished route's claims once, and a
      // roll that is due should not wait behind those checks.
      for (const { address, route, baseMints } of settled) {
        try {
          await claimAll(address, route, baseMints);
          finished.add(address);
          log("info", "route finished", { route: short(address) });
        } catch (e) {
          log("warn", "route step failed; trying again next round", { route: short(address), reason: reason(e) });
        }
      }
      stats.rounds++;
      stats.lastRoundAt = Date.now();
      stats.routes = routes.length;
      stats.finished = finished.size;
      if (config.once && routes.length > 0 && finished.size === routes.length) {
        log("info", "every route is finished", { routes: routes.length });
        process.exit(0);
      }
      if (config.rounds > 0 && stats.rounds >= config.rounds) {
        log("info", "rounds done", { rounds: stats.rounds, routes: routes.length, sent: stats.sent });
        process.exit(0);
      }
    } catch (e) {
      stats.failedRounds++;
      log("error", "round failed; trying again", { reason: reason(e) });
      if (config.rounds > 0 && stats.failedRounds >= config.rounds) {
        log("error", "too many failed rounds; stopping", { failed: stats.failedRounds });
        process.exit(1);
      }
    }
    if (config.stopAt > 0 && Date.now() + config.pollMs > config.stopAt * 1000) {
      log("info", "stop time reached", {
        lookedFrom: new Date(lookingSince).toISOString(),
        lastRound: stats.lastRoundAt ? new Date(stats.lastRoundAt).toISOString() : "none",
        rounds: stats.rounds,
        failed: stats.failedRounds,
        sent: stats.sent,
      });
      process.exit(stats.rounds > 0 ? 0 : 1);
    }
    await sleep(config.pollMs);
  }
}

main().catch((e) => {
  log("error", "bot stopped", { reason: reason(e) });
  process.exit(1);
});
