/**
 * The automatic part. Watches every route and moves money on as soon as a
 * raise closes. It holds no special power: anyone can run it, and it can only
 * send funds to the raises a backer ranked, or back to the backer.
 *
 *   npm run demo:crank            # keep watching
 *   ONCE=1 npm run demo:crank     # stop when every route is finished
 */
import { BN } from "@coral-xyz/anchor";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { legStatus, nextAction, OverflowClient, RouteAccount } from "../client";
import { chainNow, connection, explorer, presaleProgram, presaleTimes, send, wallet } from "./common";

const POLL_MS = Number(process.env.POLL_MS ?? 5_000);
const bot = wallet();
const client = new OverflowClient(connection);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const short = (k: PublicKey) => k.toBase58().slice(0, 6);

/** Sends whatever the route needs next. Returns true once it is finished. */
async function step(address: PublicKey, route: RouteAccount): Promise<boolean> {
  const { quoteMint, owner } = route;
  const presales = route.legs.slice(0, route.legCount).map((l) => l.presale);
  const vault = getAssociatedTokenAddressSync(quoteMint, address, true);
  const balance = new BN((await connection.getTokenAccountBalance(vault)).value.amount);
  const action = nextAction(route, await presaleTimes(presales), balance, await chainNow());
  const common = { cranker: bot.publicKey, route: address, quoteMint };

  let ixs: TransactionInstruction[];
  switch (action.kind) {
    case "wait":
      return false;
    case "done":
      return claimAll(address, route, presales);
    case "enter":
      ixs = [await client.enterLeg({ ...common, presale: presales[action.leg] })];
      break;
    case "rollInto":
      ixs = await client.rollInto({ ...common, from: presales[action.leg], to: presales[action.next] });
      break;
    case "roll":
      ixs = [await client.roll({ ...common, presale: presales[action.leg] })];
      break;
    case "skip":
      ixs = [await client.skipLeg({ ...common, presale: presales[action.leg] })];
      break;
    case "sweep":
      ixs = [
        createAssociatedTokenAccountIdempotentInstruction(
          bot.publicKey, getAssociatedTokenAddressSync(quoteMint, owner, true), owner, quoteMint
        ),
        await client.sweep({ owner, route: address, quoteMint }),
      ];
  }
  console.log(`${short(address)} ${action.kind}: ${explorer(await send(ixs, [bot]))}`);
  return false;
}

/** Deliver bought tokens to the backer. Vesting raises can be claimed again later. */
const claimed = new Set<string>();
async function claimAll(address: PublicKey, route: RouteAccount, presales: PublicKey[]) {
  for (const [leg, presale] of presales.entries()) {
    const key = `${address}:${leg}`;
    if (legStatus(route.legs[leg]) !== "settled" || claimed.has(key)) continue;
    const { baseMint } = await (presaleProgram.account as any).presale.fetch(presale);
    const ixs = await client.claim({
      payer: bot.publicKey, owner: route.owner, route: address, presale, baseMint, leg,
    });
    console.log(`${short(address)} claim ${leg}: ${explorer(await send(ixs, [bot]))}`);
    claimed.add(key);
  }
  return true;
}

async function main() {
  console.log("Watching routes as", bot.publicKey.toBase58());
  const finished = new Set<string>();
  for (;;) {
    const routes = await client.program.account.route.all();
    for (const { publicKey, account } of routes) {
      if (finished.has(publicKey.toBase58())) continue;
      try {
        if (await step(publicKey, account)) finished.add(publicKey.toBase58());
      } catch (e: any) {
        // Another bot may have got there first, or a block time was borderline.
        console.warn(`${short(publicKey)} retrying: ${String(e.message ?? e).split("\n")[0]}`);
      }
    }
    if (process.env.ONCE && routes.length > 0 && finished.size === routes.length) return;
    await sleep(POLL_MS);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
