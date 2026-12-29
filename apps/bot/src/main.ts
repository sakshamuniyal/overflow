/**
 * The automatic part. Watches every route and moves its money on as soon as a
 * raise closes. It holds no special power: anyone can run it, and the program
 * only ever sends funds to the raises a backer ranked, or back to the backer.
 *
 *   pnpm bot              # keep watching
 *   ONCE=1 pnpm bot       # stop when every route is finished
 *
 * Safe to run twice at once: each call is simulated before it is sent, so
 * the bot that loses a race usually pays nothing. The program refuses a roll
 * or entry that has already happened; a second sweep or claim moves nothing.
 */
import { createKeyPairSignerFromBytes, createSolanaRpc, type Address, type Instruction } from "@solana/kit";
import {
  claim,
  enterLeg,
  findTokenAccount,
  LegStatus,
  nextAction,
  presaleTimes,
  roll,
  rollInto,
  type NextAction,
  type Route,
  skipLeg,
  sweepHome,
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

  /** Sends the next step for one route. Returns true once nothing is left to do. */
  async function step(address: Address, route: Route, now: number): Promise<boolean> {
    const legs = route.legs.slice(0, route.legCount);
    const raises = await fetchPresales(rpc, legs.map((l) => l.presale));
    const balance = await tokenBalance(rpc, await findTokenAccount(route.quoteMint, address));
    const action = nextAction(route, raises.map(presaleTimes), balance, now);

    const said = describe(action);
    if (lastSeen.get(address) !== said) {
      lastSeen.set(address, said);
      log("info", "route", { route: short(address), next: said, vault: balance });
    }

    const common = { cranker: bot, route: address, quoteMint: route.quoteMint };
    let ixs: Instruction[];
    switch (action.kind) {
      case "wait":
        return false;
      case "done":
        return claimAll(address, route, raises.map((r) => r.baseMint));
      case "enter":
        ixs = [await enterLeg({ ...common, presale: legs[action.leg].presale })];
        break;
      case "rollInto":
        ixs = await rollInto({ ...common, from: legs[action.leg].presale, to: legs[action.next].presale });
        break;
      case "roll":
        ixs = [await roll({ ...common, presale: legs[action.leg].presale })];
        break;
      case "skip":
        ixs = [await skipLeg({ ...common, presale: legs[action.leg].presale })];
        break;
      case "sweep":
        ixs = await sweepHome({ payer: bot, owner: route.owner, route: address, quoteMint: route.quoteMint });
        break;
    }
    await submit(address, said, ixs);
    return false;
  }

  /** Sends the bought tokens of every settled raise to the backer, once each. */
  async function claimAll(address: Address, route: Route, baseMints: Address[]): Promise<boolean> {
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
    return true;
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

  for (;;) {
    try {
      const routes = await fetchRoutes(rpc);
      const now = await chainNow(rpc);
      for (const { address, route } of routes) {
        if (finished.has(address)) continue;
        try {
          if (await step(address, route, now)) {
            finished.add(address);
            log("info", "route finished", { route: short(address) });
          }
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
    } catch (e) {
      stats.failedRounds++;
      log("error", "round failed; trying again", { reason: reason(e) });
    }
    await sleep(config.pollMs);
  }
}

main().catch((e) => {
  log("error", "bot stopped", { reason: reason(e) });
  process.exit(1);
});
