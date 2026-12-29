import { BN } from "@coral-xyz/anchor";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { legStatus } from "@overflow/client";
import { deriveEscrow, deriveRoute } from "./addresses";
import { usd, USDC, World } from "./harness";

const near = (actual: number, expected: number, tolerance = 0.01) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not close to ${expected}`);
const status = legStatus;
const CROWD = 100_000;

/** Raise A is 20x oversubscribed. Raise B is $10K short of its $50K cap. */
async function hotThenQuiet(w: World) {
  const a = await w.presale({ cap: 100_000, end: 100 });
  const b = await w.presale({ cap: 50_000, min: 50_000, end: 300 });
  for (let i = 0; i < 20; i++) await w.direct(a.address, CROWD);
  await w.direct(b.address, 40_000);
  return { a, b };
}

async function open(w: World, amount: number, presales: PublicKey[], id = 1) {
  const owner = w.backer(amount);
  const route = deriveRoute(owner.publicKey, id);
  w.send(
    [
      await w.client.openRoute({
        owner: owner.publicKey,
        id,
        quoteMint: w.quoteMint,
        amount: usd(amount),
        presales,
      }),
    ],
    [owner]
  );
  return { owner, route };
}

const enter = (w: World, route: PublicKey, presale: PublicKey, cranker = w.admin.publicKey) =>
  w.client.enterLeg({ cranker, route, quoteMint: w.quoteMint, presale });

describe("automatic refund", () => {
  it("rolls an oversubscribed refund into the next raise and fills it", async () => {
    const w = new World();
    const { a, b } = await hotThenQuiet(w);
    const { owner, route } = await open(w, 20_000, [a.address, b.address]);
    w.send([await enter(w, route, a.address)]);
    assert.equal(w.balance(w.quoteMint, route), 0);

    // B would fail on its own: $40K raised against a $50K minimum.
    assert.ok(Number(w.decodePresale(b.address).totalDeposit) < usd(50_000).toNumber());

    w.setTime(150); // A has closed, B is still open.
    const ixs = await w.client.rollInto({
      cranker: w.admin.publicKey,
      route,
      quoteMint: w.quoteMint,
      from: a.address,
      to: b.address,
    });
    const meta = w.send(ixs); // One transaction, signed by a stranger.

    const total = 20 * CROWD + 20_000;
    const refund = (20_000 * (total - 100_000)) / total;
    let r = w.route(route);
    near(Number(r.legs[0].refunded) / USDC, refund);
    near(Number(r.legs[1].deposited) / USDC, refund);
    assert.equal(status(r.legs[0]), "settled");
    assert.equal(status(r.legs[1]), "active");
    assert.ok(Number(w.decodePresale(b.address).totalDeposit) > usd(50_000).toNumber());

    const tx = new Transaction().add(...ixs);
    tx.feePayer = w.admin.publicKey;
    tx.recentBlockhash = w.svm.latestBlockhash();
    tx.sign(w.admin);
    console.log(
      `  roll + enter: ${meta.computeUnitsConsumed()} compute units, ${tx.serialize().length} of 1232 bytes`
    );

    // B closes slightly over its cap. The leftovers go home.
    w.setTime(400);
    w.send([await w.client.roll({ route, quoteMint: w.quoteMint, presale: b.address })]);
    w.send([await w.client.sweep({ owner: owner.publicKey, route, quoteMint: w.quoteMint })]);
    r = w.route(route);
    const spentA = 20_000 - refund;
    const spentB = refund - Number(r.legs[1].refunded) / USDC;
    near(w.balance(w.quoteMint, owner.publicKey), 20_000 - spentA - spentB);

    // Tokens from both raises land in the backer's own wallet.
    for (const [leg, raise] of [a, b].entries()) {
      w.send(
        await w.client.claim({
          payer: w.admin.publicKey,
          owner: owner.publicKey,
          route,
          presale: raise.address,
          baseMint: raise.baseMint,
          leg,
        })
      );
      const deposited = Number(r.legs[leg].deposited) / USDC;
      const raised = Number(w.decodePresale(raise.address).totalDeposit) / USDC;
      near(w.balance(raise.baseMint, owner.publicKey), (raise.supply * deposited) / raised, 0.1);
    }
  });

  it("rolls everything when a raise misses its minimum", async () => {
    const w = new World();
    const a = await w.presale({ cap: 100_000, min: 90_000, end: 100 });
    const b = await w.presale({ cap: 50_000, end: 300 });
    const { route } = await open(w, 1_000, [a.address, b.address]);
    w.send([await enter(w, route, a.address)]);
    w.setTime(150);
    w.send(
      await w.client.rollInto({
        cranker: w.admin.publicKey, route, quoteMint: w.quoteMint, from: a.address, to: b.address,
      })
    );
    const r = w.route(route);
    assert.equal(status(r.legs[0]), "failed");
    near(Number(r.legs[1].deposited) / USDC, 1_000);
  });

  it("goes through three raises in order", async () => {
    const w = new World();
    const raises = [
      await w.presale({ cap: 10_000, end: 100 }),
      await w.presale({ cap: 10_000, end: 200 }),
      await w.presale({ cap: 50_000, min: 100, end: 300 }),
    ];
    for (const r of raises.slice(0, 2)) {
      for (let i = 0; i < 9; i++) await w.direct(r.address, 10_000);
    }
    const { route } = await open(w, 10_000, raises.map((r) => r.address));
    w.send([await enter(w, route, raises[0].address)]);
    for (const i of [0, 1]) {
      w.setTime(150 + i * 100);
      w.send(
        await w.client.rollInto({
          cranker: w.admin.publicKey, route, quoteMint: w.quoteMint,
          from: raises[i].address, to: raises[i + 1].address,
        })
      );
    }
    const r = w.route(route);
    near(Number(r.legs[0].refunded) / USDC, 9_000);
    assert.equal(status(r.legs[2]), "active");
    assert.ok(Number(r.legs[2].deposited) / USDC > 8_000);
  });

  it("settles cleanly when nothing is refunded, then skips what is left", async () => {
    const w = new World();
    const a = await w.presale({ cap: 10_000, min: 1_000, end: 100 });
    const b = await w.presale({ cap: 10_000, end: 300 });
    const { route } = await open(w, 5_000, [a.address, b.address]);
    w.send([await enter(w, route, a.address)]);
    w.setTime(150);
    w.send([await w.client.roll({ route, quoteMint: w.quoteMint, presale: a.address })]);
    w.send([await w.client.skipLeg({ route, quoteMint: w.quoteMint, presale: b.address })]);
    const r = w.route(route);
    assert.equal(status(r.legs[0]), "settled");
    assert.equal(Number(r.legs[0].refunded), 0);
    assert.equal(status(r.legs[1]), "skipped");
  });

  it("returns the money if nobody rolled in time for the next raise", async () => {
    const w = new World();
    const { a, b } = await hotThenQuiet(w);
    const { owner, route } = await open(w, 20_000, [a.address, b.address]);
    w.send([await enter(w, route, a.address)]);
    w.setTime(5_000); // Both raises are long over.
    w.send([await w.client.roll({ route, quoteMint: w.quoteMint, presale: a.address })]);
    w.send([await w.client.skipLeg({ route, quoteMint: w.quoteMint, presale: b.address })]);
    w.send([await w.client.sweep({ owner: owner.publicKey, route, quoteMint: w.quoteMint })]);
    near(
      w.balance(w.quoteMint, owner.publicKey),
      Number(w.route(route).legs[0].refunded) / USDC
    );
  });
});

describe("the backer stays in control", () => {
  it("lets the owner stop and get everything back while a raise is open", async () => {
    const w = new World();
    const { a, b } = await hotThenQuiet(w);
    const { owner, route } = await open(w, 20_000, [a.address, b.address]);
    w.send([await enter(w, route, a.address)]);
    const stop = await w.client.stop({
      owner: owner.publicKey, route, quoteMint: w.quoteMint, presale: a.address,
    });
    w.send([stop], [owner]);
    assert.equal(w.balance(w.quoteMint, owner.publicKey), 20_000);
    w.setTime(150);
    assert.equal(w.failure([await enter(w, route, b.address)]), "RouteStopped");
  });

  it("lets the owner stop before anything was entered", async () => {
    const w = new World();
    const { a } = await hotThenQuiet(w);
    const { owner, route } = await open(w, 500, [a.address]);
    const stop = await w.client.stop({
      owner: owner.publicKey, route, quoteMint: w.quoteMint, presale: a.address,
    });
    w.send([stop], [owner]);
    assert.equal(w.balance(w.quoteMint, owner.publicKey), 500);
  });

  it("asks for a roll first if the raise already ended", async () => {
    const w = new World();
    const { a, b } = await hotThenQuiet(w);
    const { owner, route } = await open(w, 20_000, [a.address, b.address]);
    w.send([await enter(w, route, a.address)]);
    w.setTime(150);
    const stop = await w.client.stop({
      owner: owner.publicKey, route, quoteMint: w.quoteMint, presale: a.address,
    });
    assert.equal(w.failure([stop], [owner]), "RollFirst");
    // Rolling and stopping together works.
    const roll = await w.client.roll({ route, quoteMint: w.quoteMint, presale: a.address });
    w.send([roll, stop], [owner]);
    near(w.balance(w.quoteMint, owner.publicKey), Number(w.route(route).legs[0].refunded) / USDC);
  });
});

describe("attacks and mistakes", () => {
  it("does not let a stranger stop a route", async () => {
    const w = new World();
    const { a } = await hotThenQuiet(w);
    const { route } = await open(w, 1_000, [a.address]);
    const thief = w.backer(1);
    const stop = await w.client.stop({
      owner: thief.publicKey, route, quoteMint: w.quoteMint, presale: a.address,
    });
    assert.equal(w.failure([stop], [thief]), "ConstraintRaw");
  });

  it("does not let a stranger sweep money or tokens to themselves", async () => {
    const w = new World();
    const { a } = await hotThenQuiet(w);
    const { owner, route } = await open(w, 20_000, [a.address]);
    w.send([await enter(w, route, a.address)]);
    w.setTime(150);
    const own = await w.client.sweep({ owner: owner.publicKey, route, quoteMint: w.quoteMint });
    assert.equal(w.failure([own]), "RouteNotFinished");
    w.send([await w.client.roll({ route, quoteMint: w.quoteMint, presale: a.address })]);

    const thief = w.backer(1);
    const theft = await w.client.sweep({ owner: thief.publicKey, route, quoteMint: w.quoteMint });
    assert.equal(w.failure([theft], [thief]), "ConstraintAddress");
    const claim = await w.client.claim({
      payer: thief.publicKey, owner: thief.publicKey, route,
      presale: a.address, baseMint: a.baseMint, leg: 0,
    });
    assert.equal(w.failure(claim, [thief]), "ConstraintAddress");
  });

  it("survives a stranger creating the route's presale escrow first", async () => {
    const w = new World();
    const { a } = await hotThenQuiet(w);
    const { route } = await open(w, 1_000, [a.address]);
    const griefer = w.backer(1);
    w.send(
      [
        await (w.presaleProgram.methods as any)
          .createPermissionlessEscrow()
          .accountsPartial({
            presale: a.address,
            escrow: deriveEscrow(a.address, route),
            owner: route,
            payer: griefer.publicKey,
          })
          .instruction(),
      ],
      [griefer]
    );
    w.send([await enter(w, route, a.address)]);
    assert.equal(status(w.route(route).legs[0]), "active");
  });

  it("rejects rolling early, entering twice, and entering the wrong raise", async () => {
    const w = new World();
    const { a, b } = await hotThenQuiet(w);
    const { route } = await open(w, 1_000, [a.address, b.address]);
    assert.equal(w.failure([await enter(w, route, b.address)]), "WrongPresale");
    w.send([await enter(w, route, a.address)]);
    assert.equal(w.failure([await enter(w, route, a.address)]), "WrongLegStatus");
    const roll = await w.client.roll({ route, quoteMint: w.quoteMint, presale: a.address });
    assert.equal(w.failure([roll]), "PresaleStillOpen");
    w.setTime(150);
    const wrong = await w.client.roll({ route, quoteMint: w.quoteMint, presale: b.address });
    assert.equal(w.failure([wrong]), "WrongPresale");
    w.send([roll]);
    assert.equal(w.failure([roll]), "WrongLegStatus");
  });

  it("does not let a stranger skip a raise that can still be entered", async () => {
    const w = new World();
    const { a } = await hotThenQuiet(w);
    const { route } = await open(w, 1_000, [a.address]);
    const skip = await w.client.skipLeg({ route, quoteMint: w.quoteMint, presale: a.address });
    assert.equal(w.failure([skip]), "LegStillEnterable");
  });

  it("refuses routes it cannot handle safely", async () => {
    const w = new World();
    const early = await w.presale({ cap: 1_000, end: 100 });
    const late = await w.presale({ cap: 1_000, end: 300 });
    const fcfs = await w.presale({ cap: 1_000, end: 400, fcfs: true });
    const feeCharging = await w.presale({ cap: 1_000, end: 500, feeBps: 100 });
    const otherQuote = await w.presale({ cap: 1_000, end: 600, quoteMint: w.mint() });
    const owner = w.backer(1_000);
    const tryOpen = async (presales: PublicKey[], amount = 100) =>
      w.failure(
        [
          await w.client.openRoute({
            owner: owner.publicKey, id: 9, quoteMint: w.quoteMint, amount: usd(amount), presales,
          }),
        ],
        [owner]
      );
    assert.equal(await tryOpen([late.address, early.address]), "LegsNotStaggered");
    assert.equal(await tryOpen([early.address, early.address]), "LegsNotStaggered");
    assert.equal(await tryOpen([fcfs.address]), "NotProRata");
    assert.equal(await tryOpen([feeCharging.address]), "DepositFeeUnsupported");
    assert.equal(await tryOpen([otherQuote.address]), "QuoteMintMismatch");
    assert.equal(await tryOpen([Keypair.generate().publicKey]), "NotAPresale");
    assert.equal(await tryOpen([]), "BadLegCount");
    assert.equal(await tryOpen([early.address], 0), "ZeroAmount");
    w.setTime(150);
    assert.equal(await tryOpen([early.address]), "PresaleEnded");
  });
});

describe("Meteora account layout", () => {
  it("still matches the byte offsets used on-chain", async () => {
    const w = new World();
    const { address } = await w.presale({ cap: 1_234, min: 567, start: 5, end: 100, buyerMin: 3, buyerMax: 999, feeBps: 7 });
    const d = w.info(address)!.data;
    const p = w.decodePresale(address);
    const u = (o: number) => new BN(d.subarray(o, o + 8), "le").toString();
    assert.equal(d.length, 1272);
    assert.equal(new PublicKey(d.subarray(40, 72)).toBase58(), p.quoteMint.toBase58());
    assert.equal(new PublicKey(d.subarray(72, 104)).toBase58(), p.baseMint.toBase58());
    assert.deepEqual([d[201], d[202], d[353], d[354]], [p.presaleMode, p.whitelistMode, p.baseTokenProgramFlag, p.quoteTokenProgramFlag]);
    assert.equal(u(208), p.presaleMaximumCap.toString());
    assert.equal(u(216), p.presaleMinimumCap.toString());
    assert.equal(u(224), p.presaleStartTime.toString());
    assert.equal(u(232), p.presaleEndTime.toString());
    assert.equal(u(248), p.totalDeposit.toString());
    assert.equal(u(512), p.presaleRegistries[0].buyerMinimumDepositCap.toString());
    assert.equal(u(520), p.presaleRegistries[0].buyerMaximumDepositCap.toString());
    assert.equal(d.readUInt16LE(536), p.presaleRegistries[0].depositFeeBps);
  });
});
