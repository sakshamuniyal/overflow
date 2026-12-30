/**
 * Attacks on every account of every instruction.
 *
 * Each instruction starts from a state where the honest call succeeds. Then
 * every account it takes is attacked in four ways:
 * - wrong owner: same address, but owned by another program;
 * - missing signer: the signature is dropped;
 * - wrong address: a different account of the same kind, or an unknown one;
 * - duplicate: the account is replaced by another account of the same call.
 *
 * Every attack must fail and leave every account as it was. Afterwards the
 * honest call must still succeed. A few combinations cannot move anyone's
 * money and are allowed to succeed; ALLOWED lists them with the reason, and
 * they run on a fresh chain of their own.
 *
 * ATTACK_VERBOSE=1 prints each attack and the error it got.
 *
 * After them: the hole these attacks found in the Anchor version (`enter_leg`
 * took any escrow, so a cranker could buy with a route's money), and a route
 * whose address and vault someone else got to first.
 */
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { Keypair, PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { address, lamports } from "@solana/kit";
import { FailedTransactionMetadata } from "litesvm";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  deriveBaseVault,
  deriveEscrow,
  deriveQuoteVault,
  deriveRoute,
  MEMO_PROGRAM_ID,
  OVERFLOW_PROGRAM_ID,
  PRESALE_AUTHORITY,
  PRESALE_EVENT_AUTHORITY,
  PRESALE_PROGRAM_ID,
} from "./addresses";
import { ANCHOR_BINARY, errorName, usd, World } from "./harness";

const VERBOSE = !!process.env.ATTACK_VERBOSE;
/** The program the wrong-owner attack hands accounts to. */
const FOREIGN_PROGRAM = MEMO_PROGRAM_ID;
const PROGRAMS = [
  SystemProgram.programId,
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  MEMO_PROGRAM_ID,
  PRESALE_PROGRAM_ID,
  OVERFLOW_PROGRAM_ID,
];

type Attack = "wrong owner" | "missing signer" | "wrong address" | "duplicate";

/**
 * Combinations that may succeed, because they cannot redirect money.
 * Key: `instruction/account/attack`.
 */
const ALLOWED: Record<string, string> = {
  "enter_leg/cranker/wrong address": "anyone may crank; the cranker only pays the escrow's rent",
  "stop/owner/wrong owner": "the owner's key still signs; which program owns the wallet account does not matter",
  "enter_leg/eventAuthority/wrong owner": "Meteora's event signer: Meteora checks its address, its owner is never used",
  "roll/eventAuthority/wrong owner": "Meteora's event signer: Meteora checks its address, its owner is never used",
  "stop/eventAuthority/wrong owner": "Meteora's event signer: Meteora checks its address, its owner is never used",
  "claim/eventAuthority/wrong owner": "Meteora's event signer: Meteora checks its address, its owner is never used",
  "roll/presaleAuthority/wrong owner": "a fixed address Meteora signs for; its owner is never used",
  "stop/presaleAuthority/wrong owner": "a fixed address Meteora signs for; its owner is never used",
  "claim/presaleAuthority/wrong owner": "a fixed address Meteora signs for; its owner is never used",
};

const ata = (mint: PublicKey, owner: PublicKey) => getAssociatedTokenAddressSync(mint, owner, true);

// ---------------------------------------------------------------------------
// The chain each instruction is attacked on.

interface Scene {
  w: World;
  /** Everyone who can sign. */
  people: Keypair[];
  /** Accounts that must not change when an attack fails. */
  tracked: PublicKey[];
  /** The honest call, which must succeed. */
  honest: TransactionInstruction;
  /** Its account names, in order. */
  names: string[];
  /** Wrong addresses to try for an account, by name. */
  wrong: (name: string) => PublicKey[];
}

type Instruction = "open_route" | "enter_leg" | "roll" | "skip_leg" | "claim" | "stop" | "sweep";

const REFUND_NAMES = [
  "route",
  "routeVault",
  "quoteMint",
  "presale",
  "presaleQuoteVault",
  "presaleAuthority",
  "escrow",
  "eventAuthority",
  "presaleProgram",
  "memoProgram",
  "tokenProgram",
];

const NAMES: Record<Instruction, string[]> = {
  open_route: [
    "owner",
    "route",
    "quoteMint",
    "routeVault",
    "ownerQuote",
    "tokenProgram",
    "associatedTokenProgram",
    "systemProgram",
    "ranked presale 1",
    "ranked presale 2",
  ],
  enter_leg: [
    "cranker",
    "route",
    "routeVault",
    "quoteMint",
    "presale",
    "presaleQuoteVault",
    "escrow",
    "eventAuthority",
    "presaleProgram",
    "tokenProgram",
    "systemProgram",
  ],
  roll: REFUND_NAMES,
  skip_leg: ["route", "routeVault", "presale"],
  claim: [
    "route",
    "baseMint",
    "ownerBase",
    "presale",
    "presaleBaseVault",
    "presaleAuthority",
    "escrow",
    "eventAuthority",
    "presaleProgram",
    "memoProgram",
    "tokenProgram",
  ],
  stop: ["owner", "ownerQuote", ...REFUND_NAMES],
  sweep: ["route", "routeVault", "ownerQuote", "tokenProgram"],
};

/**
 * Raise A ends at t+100 three times oversubscribed; raise B ends at t+300.
 * The owner's route is brought to the state where `instruction` succeeds.
 * A second backer's route goes the same way, to supply wrong accounts.
 */
async function scene(instruction: Instruction): Promise<Scene> {
  const w = new World();
  const c = w.client;
  const q = w.quoteMint;
  const a = await w.presale({ cap: 100_000, end: 100 });
  const b = await w.presale({ cap: 50_000, min: 10_000, end: 300 });
  const crowd = [w.backer(100_000), w.backer(100_000), w.backer(100_000)];
  for (const member of crowd) await w.direct(a.address, 100_000, member);
  const owner = w.backer(20_000);
  const other = w.backer(5_000);
  const stranger = w.backer(1_000);
  const cranker = w.backer(1);
  const route = deriveRoute(owner.publicKey, 1);
  const otherRoute = deriveRoute(other.publicKey, 1);
  const people = [w.admin, owner, other, stranger, cranker, ...crowd];

  const open = async (who: Keypair, amount: number, presales: PublicKey[]) =>
    w.send(
      [await c.openRoute({ owner: who.publicKey, id: 1, quoteMint: q, amount: usd(amount), presales })],
      [who]
    );
  const enter = async (r: PublicKey) =>
    w.send([await c.enterLeg({ cranker: w.admin.publicKey, route: r, quoteMint: q, presale: a.address })]);
  const rollA = async (r: PublicKey) => w.send([await c.roll({ route: r, quoteMint: q, presale: a.address })]);

  // Base-token accounts for claims, so the claim call stands alone.
  for (const who of [owner, other, stranger]) {
    w.send([createAssociatedTokenAccountIdempotentInstruction(w.admin.publicKey, ata(a.baseMint, who.publicKey), who.publicKey, a.baseMint)]);
  }

  const ranked = instruction === "skip_leg" || instruction === "stop" || instruction === "open_route"
    ? [a.address, b.address]
    : [a.address];
  if (instruction !== "open_route") await open(owner, 20_000, ranked);
  await open(other, 5_000, [a.address, b.address]);
  await enter(otherRoute);

  let honest: TransactionInstruction;
  switch (instruction) {
    case "open_route":
      honest = await c.openRoute({ owner: owner.publicKey, id: 1, quoteMint: q, amount: usd(20_000), presales: ranked });
      break;
    case "enter_leg":
      honest = await c.enterLeg({ cranker: cranker.publicKey, route, quoteMint: q, presale: a.address });
      break;
    case "roll":
      await enter(route);
      w.setTime(150);
      honest = await c.roll({ route, quoteMint: q, presale: a.address });
      break;
    case "skip_leg":
      w.setTime(150);
      honest = await c.skipLeg({ route, quoteMint: q, presale: a.address });
      break;
    case "claim":
      await enter(route);
      w.setTime(150);
      await rollA(route);
      await rollA(otherRoute);
      honest = (
        await c.claim({ payer: w.admin.publicKey, owner: owner.publicKey, route, presale: a.address, baseMint: a.baseMint, leg: 0 })
      )[1];
      break;
    case "stop":
      await enter(route);
      w.setTime(50);
      honest = await c.stop({ owner: owner.publicKey, route, quoteMint: q, presale: a.address });
      break;
    case "sweep":
      await enter(route);
      w.setTime(150);
      await rollA(route);
      honest = await c.sweep({ owner: owner.publicKey, route, quoteMint: q });
      break;
  }

  const fresh = () => Keypair.generate().publicKey;
  const wrongByName: Record<string, PublicKey[]> = {
    owner: [stranger.publicKey, other.publicKey],
    cranker: [stranger.publicKey],
    route: [otherRoute, deriveRoute(owner.publicKey, 2), ata(q, route)],
    quoteMint: [a.baseMint],
    baseMint: [q, b.baseMint],
    routeVault: [ata(q, otherRoute), ata(q, owner.publicKey), ata(a.baseMint, route)],
    ownerQuote: [ata(q, stranger.publicKey), ata(q, otherRoute), ata(a.baseMint, owner.publicKey)],
    ownerBase: [ata(a.baseMint, stranger.publicKey), ata(q, owner.publicKey), ata(a.baseMint, route)],
    presale: [b.address, ata(q, owner.publicKey)],
    "ranked presale 1": [ata(q, owner.publicKey), route],
    "ranked presale 2": [ata(q, owner.publicKey), a.address],
    presaleQuoteVault: [deriveQuoteVault(b.address), ata(q, stranger.publicKey)],
    presaleBaseVault: [deriveBaseVault(b.address), ata(a.baseMint, stranger.publicKey)],
    escrow: [deriveEscrow(a.address, otherRoute), deriveEscrow(a.address, crowd[0].publicKey), deriveEscrow(b.address, route)],
    presaleAuthority: [deriveQuoteVault(a.address), stranger.publicKey],
    eventAuthority: [PRESALE_AUTHORITY, stranger.publicKey],
    tokenProgram: PROGRAMS.filter((p) => !p.equals(TOKEN_PROGRAM_ID)),
    associatedTokenProgram: PROGRAMS.filter((p) => !p.equals(ASSOCIATED_TOKEN_PROGRAM_ID)),
    systemProgram: PROGRAMS.filter((p) => !p.equals(SystemProgram.programId)),
    presaleProgram: PROGRAMS.filter((p) => !p.equals(PRESALE_PROGRAM_ID)),
    memoProgram: PROGRAMS.filter((p) => !p.equals(MEMO_PROGRAM_ID)),
  };

  const owners = [route, otherRoute, ...people.map((p) => p.publicKey)];
  const tracked = [
    route,
    otherRoute,
    deriveRoute(owner.publicKey, 2),
    ...people.map((p) => p.publicKey).filter((k) => !k.equals(w.admin.publicKey)),
    ...owners.flatMap((o) => [ata(q, o), ata(a.baseMint, o), ata(b.baseMint, o)]),
    ...[a.address, b.address].flatMap((p) => [p, deriveQuoteVault(p), deriveBaseVault(p)]),
    ...[a.address, b.address].flatMap((p) => owners.map((o) => deriveEscrow(p, o))),
    PRESALE_AUTHORITY,
    PRESALE_EVENT_AUTHORITY,
  ];

  return {
    w,
    people,
    tracked,
    honest,
    names: NAMES[instruction],
    wrong: (name) => [...(wrongByName[name] ?? []), fresh()],
  };
}

// ---------------------------------------------------------------------------

/** Lamports, owner and data of every tracked account. A zero-lamport account counts as missing. */
function snapshot(w: World, keys: PublicKey[]): string[] {
  return keys.map((k) => {
    const a = w.svm.getAccount(address(k.toBase58()));
    if (!a.exists || a.lamports === 0n) return `${k}: missing`;
    return `${k}: ${a.lamports} ${a.programAddress} ${Buffer.from(a.data).toString("hex")}`;
  });
}

function send(s: Scene, ix: TransactionInstruction) {
  const people = new Map(s.people.map((p) => [p.publicKey.toBase58(), p]));
  const signers = new Map<string, Keypair>();
  for (const k of ix.keys) {
    if (!k.isSigner) continue;
    const person = people.get(k.pubkey.toBase58());
    assert.ok(person, `no key to sign for ${k.pubkey}`);
    signers.set(k.pubkey.toBase58(), person);
  }
  signers.delete(s.w.admin.publicKey.toBase58());
  return s.w.trySend([ix], [s.w.admin, ...signers.values()]);
}

/** Gives `key` to a foreign program, as is or as a new account; returns the undo. */
function handToForeignProgram(w: World, key: PublicKey): () => void {
  const at = address(key.toBase58());
  const before = w.svm.getAccount(at);
  const data = before.exists ? before.data : new Uint8Array(0);
  w.svm.setAccount({
    address: at,
    data,
    executable: false,
    lamports: before.exists && before.lamports > 0n ? before.lamports : lamports(10_000_000n),
    programAddress: address(FOREIGN_PROGRAM.toBase58()),
    space: BigInt(data.length),
  });
  return () => {
    if (before.exists) {
      w.svm.setAccount({
        address: at,
        data: before.data,
        executable: before.executable,
        lamports: before.lamports,
        programAddress: before.programAddress,
        space: before.space,
      });
    } else {
      w.svm.setAccount({
        address: at,
        data: new Uint8Array(0),
        executable: false,
        lamports: lamports(0n),
        programAddress: address(SystemProgram.programId.toBase58()),
        space: 0n,
      });
    }
  };
}

interface Case {
  account: number;
  name: string;
  attack: Attack;
  detail: string;
  apply: (s: Scene) => { ix: TransactionInstruction; undo: () => void };
}

const copy = (ix: TransactionInstruction) =>
  new TransactionInstruction({ programId: ix.programId, data: ix.data, keys: ix.keys.map((k) => ({ ...k })) });

function cases(s: Scene): Case[] {
  const out: Case[] = [];
  s.honest.keys.forEach((meta, i) => {
    const name = s.names[i];
    const isProgram = PROGRAMS.some((p) => p.equals(meta.pubkey));
    if (!isProgram) {
      out.push({
        account: i, name, attack: "wrong owner", detail: `owned by ${FOREIGN_PROGRAM.toBase58().slice(0, 8)}`,
        apply: (sc) => ({ ix: copy(sc.honest), undo: handToForeignProgram(sc.w, meta.pubkey) }),
      });
    }
    if (meta.isSigner) {
      out.push({
        account: i, name, attack: "missing signer", detail: "not signed",
        apply: (sc) => {
          const ix = copy(sc.honest);
          ix.keys[i].isSigner = false;
          return { ix, undo: () => {} };
        },
      });
    }
    for (const wrong of s.wrong(name)) {
      if (wrong.equals(meta.pubkey)) continue;
      out.push({
        account: i, name, attack: "wrong address", detail: wrong.toBase58().slice(0, 8),
        apply: (sc) => {
          const ix = copy(sc.honest);
          ix.keys[i].pubkey = wrong;
          // Someone else in the signer's place signs for themselves.
          if (!sc.people.some((p) => p.publicKey.equals(wrong))) ix.keys[i].isSigner = false;
          return { ix, undo: () => {} };
        },
      });
    }
    s.honest.keys.forEach((other, j) => {
      if (i === j || other.pubkey.equals(meta.pubkey)) return;
      if (!meta.isWritable && !other.isWritable) return; // read-only repeats are harmless
      out.push({
        account: i, name, attack: "duplicate", detail: `same as ${s.names[j]}`,
        apply: (sc) => {
          const ix = copy(sc.honest);
          ix.keys[i].pubkey = other.pubkey;
          ix.keys[i].isSigner = other.isSigner || (meta.isSigner && sc.people.some((p) => p.publicKey.equals(other.pubkey)));
          return { ix, undo: () => {} };
        },
      });
    });
  });
  return out;
}

async function attackAll(instruction: Instruction) {
  const s = await scene(instruction);
  const before = snapshot(s.w, s.tracked);
  const all = cases(s);
  const allowed: Case[] = [];
  let duplicates = 0;
  for (const c of all) {
    const key = `${instruction}/${c.name}/${c.attack}`;
    if (ALLOWED[key]) {
      allowed.push(c);
      continue;
    }
    const { ix, undo } = c.apply(s);
    const result = send(s, ix);
    undo();
    const label = `${instruction}: ${c.name} (account ${c.account}), ${c.attack}, ${c.detail}`;
    assert.ok(result instanceof FailedTransactionMetadata, `${label}: succeeded`);
    const error = errorName(result.meta().logs()).split("\n").slice(-1)[0];
    if (error === "DuplicateAccount") duplicates++;
    if (c.attack === "missing signer") assert.equal(error, "AccountNotSigner", label);
    if (VERBOSE) console.log(`    ${label}: ${error}`);
    assert.deepEqual(snapshot(s.w, s.tracked), before, `${label}: an account changed`);
  }

  // The honest call still works.
  const honest = send(s, s.honest);
  assert.ok(!(honest instanceof FailedTransactionMetadata), `${instruction}: the honest call failed\n${honest}`);

  // Harmless combinations, each on a fresh chain.
  for (const c of allowed) {
    const fresh = await scene(instruction);
    const { ix, undo } = c.apply(fresh);
    const result = send(fresh, ix);
    undo();
    if (VERBOSE) {
      const outcome = result instanceof FailedTransactionMetadata ? errorName(result.meta().logs()).split("\n").slice(-1)[0] : "succeeded";
      console.log(`    ${instruction}: ${c.name}, ${c.attack} (allowed: ${ALLOWED[`${instruction}/${c.name}/${c.attack}`]}): ${outcome}`);
    }
  }
  return { attacks: all.length - allowed.length, duplicates, allowed: allowed.length };
}

describe("attacks on every account", () => {
  for (const instruction of Object.keys(NAMES) as Instruction[]) {
    it(`${instruction}: every attack fails and moves nothing`, async () => {
      const { attacks, duplicates, allowed } = await attackAll(instruction);
      assert.ok(attacks > 0);
      console.log(
        `  ${instruction}: ${attacks} attacks refused (${duplicates} as DuplicateAccount), ${allowed} harmless combinations allowed`
      );
    });
  }
});

describe("a cranker's own escrow in enter_leg", () => {
  /** A route with 20,000 waiting to enter raise A, and a stranger with an escrow of their own in A. */
  async function setUp(binary?: string) {
    const w = new World(binary);
    const q = w.quoteMint;
    const a = await w.presale({ cap: 100_000, end: 100 });
    const stranger = w.backer(1_000);
    await w.direct(a.address, 1_000, stranger);
    const owner = w.backer(20_000);
    const route = deriveRoute(owner.publicKey, 1);
    w.send([await w.client.openRoute({ owner: owner.publicKey, id: 1, quoteMint: q, amount: usd(20_000), presales: [a.address] })], [owner]);
    const honest = await w.client.enterLeg({ cranker: stranger.publicKey, route, quoteMint: q, presale: a.address });
    const theft = copy(honest);
    theft.keys[6].pubkey = deriveEscrow(a.address, stranger.publicKey);
    const deposited = () => w.info(deriveEscrow(a.address, stranger.publicKey))!.data.readBigUInt64LE(72);
    return { w, q, a, stranger, owner, route, honest, theft, deposited };
  }

  it("the Anchor version let the stranger buy with the route's money", async () => {
    const { w, q, stranger, route, theft, deposited } = await setUp(ANCHOR_BINARY);
    const result = w.trySend([theft], [w.admin, stranger]);
    assert.ok(!(result instanceof FailedTransactionMetadata), "expected the old build to accept it");
    assert.equal(deposited(), BigInt(usd(21_000).toString()));
    assert.equal(w.balance(q, route), 0);
  });

  it("this version refuses it with NotAnEscrow, and the honest call still works", async () => {
    const { w, q, a, stranger, owner, route, honest, theft, deposited } = await setUp();
    const tracked = [route, ata(q, route), deriveEscrow(a.address, stranger.publicKey), deriveEscrow(a.address, route), owner.publicKey];
    const before = snapshot(w, tracked);
    const result = w.trySend([theft], [w.admin, stranger]);
    assert.ok(result instanceof FailedTransactionMetadata, "the theft succeeded");
    assert.equal(errorName(result.meta().logs()), "NotAnEscrow");
    assert.deepEqual(snapshot(w, tracked), before);
    assert.equal(deposited(), BigInt(usd(1_000).toString()));

    w.send([honest], [w.admin, stranger]);
    assert.equal(w.balance(q, route), 0);
    assert.equal(w.info(deriveEscrow(a.address, route))!.data.readBigUInt64LE(72), BigInt(usd(20_000).toString()));
  });
});

describe("someone gets to the route's addresses first", () => {
  // Anyone can send SOL to the route's address, or create its vault and send
  // tokens to it, before the owner opens it. Neither may block the route.
  for (const gift of [900_000, 1_000_000]) {
    it(`opens a route whose address already holds ${gift.toLocaleString("en")} lamports and whose vault already exists`, async () => {
      const w = new World();
      const q = w.quoteMint;
      const a = await w.presale({ cap: 100_000, end: 100 });
      const owner = w.backer(20_000);
      const gifter = w.backer(500);
      const route = deriveRoute(owner.publicKey, 1);
      const vault = ata(q, route);
      w.send([SystemProgram.transfer({ fromPubkey: gifter.publicKey, toPubkey: route, lamports: gift })], [gifter]);
      w.send(
        [
          createAssociatedTokenAccountIdempotentInstruction(gifter.publicKey, vault, route, q),
          createTransferInstruction(ata(q, gifter.publicKey), vault, gifter.publicKey, BigInt(usd(500).toString())),
        ],
        [gifter]
      );

      w.send([await w.client.openRoute({ owner: owner.publicKey, id: 1, quoteMint: q, amount: usd(20_000), presales: [a.address] })], [owner]);

      const account = w.info(route)!;
      assert.ok(account.owner.equals(OVERFLOW_PROGRAM_ID));
      assert.equal(account.data.length, 247);
      // Rent for 247 bytes is 965,625 lamports here: a smaller gift is topped
      // up to exactly that, a larger one is kept.
      assert.equal(account.lamports, Math.max(gift, 965_625));
      assert.equal(w.balance(q, route), 20_500);
      w.send([await w.client.enterLeg({ cranker: w.admin.publicKey, route, quoteMint: q, presale: a.address })]);
      assert.equal(w.balance(q, route), 0);
    });
  }
});
