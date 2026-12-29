/**
 * The Pinocchio build against the Anchor build it replaced.
 *
 * Each sequence sets up two identical chains, one per binary, from the same
 * seeded keys. Then it plays the same random actions on both: opening
 * routes, entering, rolling, skipping, claiming, stopping, sweeping, outside
 * deposits, gifts of SOL and tokens, clock jumps, and calls with one account,
 * flag or byte changed. After every step the outcome (success, or the same
 * error from the same program), the events and every account the sequence
 * knows about must match byte for byte.
 *
 * The new build refuses two things the old one did not check, so those
 * outcomes may differ:
 * - DuplicateAccount (6020): the same account passed twice, one of them
 *   written to. Only allowed when the call really repeats an account.
 * - NotAnEscrow (6001): an escrow that is not the route's own. Only allowed
 *   when the call's escrow really is not the route's. The old build let
 *   `enter_leg` deposit the route's money into anyone's escrow.
 * Where the old build failed too, the step counts and the sequence goes on.
 * Where the old build succeeded, the two chains now differ on purpose: the
 * step is reported and the sequence ends there.
 *
 * FUZZ_SEQUENCES sets how many sequences run (default 3, for `npm test`);
 * `npm run test:fuzz` runs 2,000. FUZZ_SEED sets the first seed. FUZZ_BINARY
 * names the new build to test (default target/deploy/overflow.so), so a long
 * run can use a copy while the program is rebuilt.
 */
import { BN } from "@coral-xyz/anchor";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  unpackAccount,
} from "@solana/spl-token";
import {
  ComputeBudgetProgram,
  Keypair,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
} from "@solana/web3.js";
import { address } from "@solana/kit";
import {
  FailedTransactionMetadata,
  InstructionErrorFieldless,
  TransactionErrorFieldless,
  TransactionMetadata,
} from "litesvm";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import {
  deriveBaseVault,
  deriveEscrow,
  deriveQuoteVault,
  deriveRoute,
  legStatus,
  MEMO_PROGRAM_ID,
  nextAction,
  OVERFLOW_PROGRAM_ID,
  PRESALE_AUTHORITY,
  PRESALE_EVENT_AUTHORITY,
  PRESALE_PROGRAM_ID,
} from "../client";
import overflowIdl from "../target/idl/overflow.json";
import { ANCHOR_BINARY, errorName, usd, World } from "./harness";

const SEQUENCES = Number(process.env.FUZZ_SEQUENCES ?? 3);
const FIRST_SEED = Number(process.env.FUZZ_SEED ?? 1);
const STEPS = 40;
const DUPLICATE_ACCOUNT = 6020;
const NOT_AN_ESCROW = 6001;

/** Where the instructions that use an escrow keep it, the route and the presale. */
const ESCROW_SLOTS: Record<string, { route: number; presale: number; escrow: number }> = {
  enter_leg: { route: 1, presale: 4, escrow: 6 },
  roll: { route: 0, presale: 3, escrow: 6 },
  stop: { route: 2, presale: 5, escrow: 8 },
  claim: { route: 0, presale: 3, escrow: 6 },
};
const INSTRUCTION_BY_DISCRIMINATOR = new Map(
  overflowIdl.instructions.map((ix) => [Buffer.from(ix.discriminator).toString("hex"), ix.name])
);

/**
 * The other difference made on purpose. Both builds fail and nothing
 * changes; only the error differs.
 */
const KNOWN_DIFFERENCES = [
  {
    kind: "open",
    old: /^instruction \d+ \(FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa\): MissingAccount$/,
    new: /^instruction \d+ \(FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa\): custom 3014$/,
    why:
      "open_route with a wrong, empty vault address: Anchor built the vault-creation call from the " +
      "derived address, so the runtime failed it with MissingAccount; the new build refuses it first " +
      "with AccountNotAssociatedTokenAccount, the error a wrong vault that exists already got",
  },
];

// ---------------------------------------------------------------------------
// Seeded randomness. The same seed gives the same keys and the same choices.

type Rng = ReturnType<typeof makeRng>;

function makeRng(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  return {
    int,
    chance: (p: number) => next() < p,
    pick: <T>(items: readonly T[]): T => items[int(0, items.length - 1)],
    bytes: (n: number) => Uint8Array.from({ length: n }, () => int(0, 255)),
  };
}

const randomKeypair = Keypair.generate;

/** Runs `f` with `Keypair.generate` drawing from a seeded stream. */
async function withSeededKeys<T>(seed: number, f: () => Promise<T>): Promise<T> {
  const rng = makeRng(seed * 7919 + 17);
  Keypair.generate = () => Keypair.fromSeed(rng.bytes(32));
  try {
    return await f();
  } finally {
    Keypair.generate = randomKeypair;
  }
}

// ---------------------------------------------------------------------------
// One sequence's chain: raises, people, and every address worth comparing.

interface Raise {
  address: PublicKey;
  baseMint: PublicKey;
  quoteMint: PublicKey;
  start: number;
  end: number;
  /** Pro rata, no deposit fee, the main quote token: Overflow accepts it. */
  supported: boolean;
}

interface Cast {
  raises: Raise[];
  backers: Keypair[];
  strangers: Keypair[];
  crowd: Keypair[];
  people: Keypair[];
  mints: PublicKey[];
  routes: { owner: Keypair; id: number; address: PublicKey }[];
  tracked: PublicKey[];
}

const ata = (mint: PublicKey, owner: PublicKey) => getAssociatedTokenAddressSync(mint, owner, true);

async function setUp(w: World, rng: Rng): Promise<Cast> {
  const backers = [0, 1, 2].map(() => w.backer(rng.pick([2_000, 60_000, 60_000])));
  const strangers = [0, 1].map(() => w.backer(1_000));
  const crowd = [0, 1, 2, 3, 4, 5].map(() => w.backer(200_000));

  const raises: Raise[] = [];
  const count = rng.int(2, 4);
  for (let i = 0; i < count; i++) {
    const cap = rng.pick([20_000, 50_000, 100_000]);
    const start = rng.pick([0, 0, 0, 40, 120]);
    const end = start + rng.pick([60, 100, 180, 300]);
    const buyerMax = rng.pick([cap, cap, cap / 2, cap / 10]);
    const buyerMin = Math.min(rng.pick([1, 1, 1, 2_000, 25_000]), buyerMax);
    const quoteMint = rng.chance(0.08) ? w.mint() : w.quoteMint;
    const fcfs = rng.chance(0.08);
    const feeBps = rng.chance(0.08) ? 100 : 0;
    const p = await w.presale({
      cap,
      min: rng.pick([cap / 10, cap / 4, cap / 2, cap]),
      start,
      end,
      buyerMin,
      buyerMax,
      fcfs,
      feeBps,
      quoteMint,
    });
    const supported = !fcfs && feeBps === 0 && quoteMint.equals(w.quoteMint);
    raises.push({ address: p.address, baseMint: p.baseMint, quoteMint, start, end, supported });

    if (!quoteMint.equals(w.quoteMint)) {
      for (const person of [...backers, ...crowd]) w.fund(quoteMint, person.publicKey, usd(60_000));
    }
    // Some early demand from people backing the raise directly. (A first
    // come, first served raise closes once full, so leave those alone.)
    if (start === 0 && !fcfs) {
      for (const member of crowd.slice(0, rng.int(0, 4))) {
        const amount = Math.max(Math.min(rng.pick([5_000, 20_000, 60_000]), buyerMax), buyerMin);
        await w.direct(p.address, amount, member);
      }
    }
  }

  const people = [w.admin, ...backers, ...strangers, ...crowd];
  const mints = unique([w.quoteMint, ...raises.map((r) => r.quoteMint), ...raises.map((r) => r.baseMint)]);
  const routes = backers.flatMap((owner) =>
    [1, 2].map((id) => ({ owner, id, address: deriveRoute(owner.publicKey, id) }))
  );
  const owners = [...routes.map((r) => r.address), ...people.map((p) => p.publicKey)];
  const tracked = unique([
    ...mints,
    ...owners,
    ...owners.flatMap((o) => mints.map((m) => ata(m, o))),
    ...raises.flatMap((r) => [r.address, deriveQuoteVault(r.address), deriveBaseVault(r.address)]),
    ...raises.flatMap((r) => owners.map((o) => deriveEscrow(r.address, o))),
  ]);
  return { raises, backers, strangers, crowd, people, mints, routes, tracked };
}

function unique(keys: PublicKey[]): PublicKey[] {
  const seen = new Map<string, PublicKey>();
  for (const k of keys) seen.set(k.toBase58(), k);
  return [...seen.values()];
}

/** A fingerprint of every tracked account: lamports, owner and data. */
function snapshot(w: World, keys: PublicKey[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const k of keys) {
    const a = w.svm.getAccount(address(k.toBase58()));
    const h = createHash("sha256");
    if (a.exists) {
      h.update(`${a.lamports}:${a.programAddress}:${a.executable}:`);
      h.update(a.data);
    } else {
      h.update("missing");
    }
    out.set(k.toBase58(), h.digest("hex"));
  }
  return out;
}

function differences(a: Map<string, string>, b: Map<string, string>): string[] {
  return [...a.keys()].filter((k) => a.get(k) !== b.get(k));
}

// ---------------------------------------------------------------------------
// Reading the chain (always from the Anchor world: both must agree anyway).

function routeState(w: World, route: PublicKey) {
  const info = w.info(route);
  if (!info || !info.owner.equals(OVERFLOW_PROGRAM_ID)) return null;
  return w.route(route);
}

function vaultAmount(w: World, mint: PublicKey, owner: PublicKey): BN {
  const key = ata(mint, owner);
  const info = w.info(key);
  if (!info || !info.owner.equals(TOKEN_PROGRAM_ID)) return new BN(0);
  return new BN(unpackAccount(key, info).amount.toString());
}

function buyerMinimum(w: World, presale: PublicKey): BN {
  const info = w.info(presale);
  return info ? new BN(info.data.readBigUInt64LE(512).toString()) : new BN(0);
}

// ---------------------------------------------------------------------------
// Actions. Each builds instructions once; both chains receive the same bytes.

interface Action {
  /** What sort of action, for the summary. */
  kind: string;
  /** What exactly, for failure messages. */
  label: string;
  ixs: TransactionInstruction[];
  signers: Keypair[];
}

async function chooseAction(w: World, cast: Cast, rng: Rng, now: number): Promise<Action | "time"> {
  const c = w.client;
  const quoteMint = w.quoteMint;
  const someone = () => rng.pick(cast.people);
  const someRaise = () => rng.pick(cast.raises);
  const open = cast.routes.filter((r) => routeState(w, r.address));
  const roll = rng.int(0, 99);

  if (roll < 15) return "time";

  if (roll < 26 || (open.length === 0 && roll < 70)) {
    const owner = rng.pick(cast.backers);
    const unused = cast.routes.find((r) => r.owner === owner && !routeState(w, r.address));
    let id = unused && rng.chance(0.9) ? unused.id : rng.pick([1, 2]);
    let ranked: Raise[];
    let amount: number;
    if (rng.chance(0.7)) {
      // A sensible route: supported raises still open, in the order they end.
      const usable = cast.raises.filter((r) => r.supported && r.end > now).sort((x, y) => x.end - y.end);
      ranked = usable.slice(0, rng.int(1, 3));
      amount = rng.pick([500, 2_000, 10_000, 20_000, 40_000]);
    } else {
      const n = rng.pick([0, 1, 1, 2, 2, 3, 3, 4]);
      ranked = [...cast.raises].sort(() => rng.int(0, 2) - 1).slice(0, n);
      if (rng.chance(0.5)) ranked.sort((x, y) => x.end - y.end);
      if (rng.chance(0.1) && ranked.length > 0) ranked = [...ranked, ranked[0]];
      amount = rng.pick([0, 500, 2_000, 10_000, 60_000, 70_000]);
      if (rng.chance(0.2)) id = rng.int(3, 1_000_000);
    }
    const mint = rng.chance(0.04) ? rng.pick(cast.raises).quoteMint : quoteMint;
    return {
      kind: "open",
      label: `open route ${id} into ${ranked.length} raise(s) with $${amount}`,
      ixs: [
        await c.openRoute({
          owner: owner.publicKey,
          id,
          quoteMint: mint,
          amount: usd(amount),
          presales: ranked.map((r) => r.address),
        }),
      ],
      signers: [owner],
    };
  }

  const target = open.length > 0 && rng.chance(0.85) ? rng.pick(open) : rng.pick(cast.routes);
  const state = routeState(w, target.address);
  const legPresale = (leg: number) =>
    state && leg < state.legCount ? state.legs[leg].presale : someRaise().address;
  const current = state ? Math.min(state.current, Math.max(state.legCount - 1, 0)) : 0;
  const pickPresale = () => (rng.chance(0.8) ? legPresale(current) : someRaise().address);
  const route = target.address;

  if (roll < 50 && state) {
    // What the bot would do now.
    const times = state.legs.slice(0, state.legCount).map((leg) => {
      const raise = cast.raises.find((r) => r.address.equals(leg.presale))!;
      return { start: w.t0 + raise.start, end: w.t0 + raise.end, buyerMinimum: buyerMinimum(w, leg.presale) };
    });
    const next = nextAction(state, times, vaultAmount(w, quoteMint, route), w.t0 + now);
    const cranker = someone();
    switch (next.kind) {
      case "enter":
        return {
          kind: "bot: enter",
          label: `bot: enter leg ${next.leg}`,
          ixs: [await c.enterLeg({ cranker: cranker.publicKey, route, quoteMint, presale: legPresale(next.leg) })],
          signers: [cranker],
        };
      case "skip":
        return {
          kind: "bot: skip",
          label: `bot: skip leg ${next.leg}`,
          ixs: [await c.skipLeg({ route, quoteMint, presale: legPresale(next.leg) })],
          signers: [],
        };
      case "roll":
        return {
          kind: "bot: roll",
          label: `bot: roll leg ${next.leg}`,
          ixs: [await c.roll({ route, quoteMint, presale: legPresale(next.leg) })],
          signers: [],
        };
      case "rollInto":
        return {
          kind: "bot: roll into the next raise",
          label: `bot: roll leg ${next.leg} into leg ${next.next}`,
          ixs: await c.rollInto({
            cranker: cranker.publicKey,
            route,
            quoteMint,
            from: legPresale(next.leg),
            to: legPresale(next.next),
          }),
          signers: [cranker],
        };
      case "sweep":
        return {
          kind: "bot: sweep",
          label: "bot: sweep",
          ixs: [await c.sweep({ owner: target.owner.publicKey, route, quoteMint })],
          signers: [],
        };
      default:
        return "time";
    }
  }

  if (roll < 56) {
    const cranker = someone();
    return {
      kind: "enter",
      label: "enter",
      ixs: [await c.enterLeg({ cranker: cranker.publicKey, route, quoteMint, presale: pickPresale() })],
      signers: [cranker],
    };
  }
  if (roll < 60) {
    return { kind: "roll", label: "roll", ixs: [await c.roll({ route, quoteMint, presale: pickPresale() })], signers: [] };
  }
  if (roll < 63) {
    return { kind: "skip", label: "skip", ixs: [await c.skipLeg({ route, quoteMint, presale: pickPresale() })], signers: [] };
  }
  if (roll < 72) {
    // Mostly claim from a leg that has settled, wherever there is one.
    const settledLegs = (r: (typeof cast.routes)[number]) => {
      const st = routeState(w, r.address);
      return st ? [0, 1, 2].filter((i) => i < st.legCount && legStatus(st.legs[i]) === "settled") : [];
    };
    const withSettled = open.filter((r) => settledLegs(r).length > 0);
    const from = withSettled.length > 0 && rng.chance(0.8) ? rng.pick(withSettled) : target;
    const fromState = routeState(w, from.address);
    const settled = settledLegs(from);
    const leg = settled.length > 0 && rng.chance(0.9) ? rng.pick(settled) : rng.int(0, 3);
    const presale =
      fromState && leg < fromState.legCount && rng.chance(0.85)
        ? fromState.legs[leg].presale
        : someRaise().address;
    const raise = cast.raises.find((r) => r.address.equals(presale));
    const baseMint = raise && rng.chance(0.9) ? raise.baseMint : rng.pick(cast.mints);
    const owner = rng.chance(0.85) ? from.owner : rng.pick(cast.strangers);
    const payer = someone();
    return {
      kind: owner === from.owner ? "claim" : "claim for a stranger",
      label: `claim leg ${leg}`,
      ixs: await c.claim({ payer: payer.publicKey, owner: owner.publicKey, route: from.address, presale, baseMint, leg }),
      signers: [payer],
    };
  }
  if (roll < 79) {
    const signer = rng.chance(0.8) ? target.owner : rng.pick(cast.strangers);
    const presale = rng.chance(0.7) ? pickPresale() : legPresale(state ? state.legCount - 1 : 0);
    const kind = signer === target.owner ? "stop" : "stop by a stranger";
    return {
      kind,
      label: kind,
      ixs: [await c.stop({ owner: signer.publicKey, route, quoteMint, presale })],
      signers: [signer],
    };
  }
  if (roll < 84) {
    const owner = rng.chance(0.85) ? target.owner : rng.pick(cast.strangers);
    const kind = owner === target.owner ? "sweep" : "sweep to a stranger";
    return { kind, label: kind, ixs: [await c.sweep({ owner: owner.publicKey, route, quoteMint })], signers: [] };
  }
  if (roll < 93) {
    // Someone else backs a raise directly with Meteora.
    const member = rng.pick(cast.crowd);
    const raise = someRaise();
    const escrow = deriveEscrow(raise.address, member.publicKey);
    const m = w.presaleProgram.methods as any;
    const ixs: TransactionInstruction[] = [];
    if (!w.info(escrow)) {
      ixs.push(
        await m
          .createPermissionlessEscrow()
          .accountsPartial({ presale: raise.address, escrow, owner: member.publicKey, payer: member.publicKey })
          .instruction()
      );
    }
    ixs.push(
      await m
        .deposit(usd(rng.pick([1_000, 10_000, 40_000])), { slices: [] })
        .accountsPartial({
          presale: raise.address,
          quoteTokenVault: deriveQuoteVault(raise.address),
          quoteMint: raise.quoteMint,
          escrow,
          payerQuoteToken: ata(raise.quoteMint, member.publicKey),
          payer: member.publicKey,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .instruction()
    );
    return { kind: "outside deposit", label: "outside deposit", ixs, signers: [member] };
  }
  if (roll < 96) {
    const giver = rng.pick(cast.strangers);
    const unopened = cast.routes.filter((r) => !routeState(w, r.address));
    const to = unopened.length > 0 && rng.chance(0.7) ? rng.pick(unopened).address : route;
    return {
      kind: "SOL sent to a route address",
      label: "SOL sent to a route address",
      ixs: [
        SystemProgram.transfer({
          fromPubkey: giver.publicKey,
          toPubkey: to,
          lamports: rng.pick([1, 900_000, 5_000_000]),
        }),
      ],
      signers: [giver],
    };
  }
  // Someone creates a route's vault, or sends tokens into it.
  const giver = rng.pick(cast.crowd);
  const vault = ata(quoteMint, route);
  return {
    kind: "vault created or tokens sent to it",
    label: "vault created or tokens sent to it",
    ixs: [
      createAssociatedTokenAccountIdempotentInstruction(giver.publicKey, vault, route, quoteMint),
      ...(rng.chance(0.5)
        ? [createTransferInstruction(ata(quoteMint, giver.publicKey), vault, giver.publicKey, BigInt(usd(rng.pick([1, 500])).toString()))]
        : []),
    ],
    signers: [giver],
  };
}

/** Changes one thing about the Overflow instruction: an account, a flag, the
 * account count, or the data. Returns what it changed. */
function mutate(action: Action, cast: Cast, rng: Rng): string | null {
  const targets = action.ixs.filter((ix) => ix.programId.equals(OVERFLOW_PROGRAM_ID));
  if (targets.length === 0) return null;
  const ix = rng.pick(targets);
  const keys = ix.keys.map((k) => ({ ...k }));
  const programs = [
    SystemProgram.programId,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
    MEMO_PROGRAM_ID,
    PRESALE_PROGRAM_ID,
    PRESALE_AUTHORITY,
    PRESALE_EVENT_AUTHORITY,
    OVERFLOW_PROGRAM_ID,
    ComputeBudgetProgram.programId,
  ];
  let change: string;
  const i = rng.int(0, Math.max(keys.length - 1, 0));
  switch (rng.int(0, 5)) {
    case 0: {
      if (keys.length === 0) return null;
      const replacement = rng.chance(0.1)
        ? new PublicKey(rng.bytes(32))
        : rng.pick([...cast.tracked, ...programs]);
      keys[i].pubkey = replacement;
      change = `account ${i} replaced`;
      break;
    }
    case 1: {
      if (keys.length < 2) return null;
      const j = rng.int(0, keys.length - 1);
      if (i === j) return null;
      keys[i].pubkey = keys[j].pubkey;
      change = `account ${i} replaced by account ${j}`;
      break;
    }
    case 2:
      if (keys.length === 0) return null;
      keys[i].isWritable = !keys[i].isWritable;
      change = `account ${i} made ${keys[i].isWritable ? "writable" : "read-only"}`;
      break;
    case 3: {
      const signer = keys.findIndex((k) => k.isSigner);
      if (signer < 0) return null;
      keys[signer].isSigner = false;
      change = `account ${signer} not signing`;
      break;
    }
    case 4: {
      const n = rng.int(0, Math.max(keys.length - 1, 0));
      keys.splice(n);
      change = `only ${n} accounts`;
      break;
    }
    default: {
      const data = Buffer.from(ix.data);
      const kind = rng.int(0, 2);
      if (kind === 0) {
        ix.data = data.subarray(0, rng.int(0, Math.max(data.length - 1, 0)));
        change = `data cut to ${ix.data.length} bytes`;
      } else if (kind === 1) {
        ix.data = Buffer.concat([Buffer.from(rng.bytes(8)), data.subarray(8)]);
        change = "unknown discriminator";
      } else {
        if (data.length <= 8) return null;
        const at = rng.int(8, data.length - 1);
        data[at] ^= 1 << rng.int(0, 7);
        ix.data = data;
        change = `data byte ${at} flipped`;
      }
    }
  }
  ix.keys = keys;
  return change;
}

// ---------------------------------------------------------------------------
// Running one step on one chain.

function send(w: World, action: Action, cast: Cast) {
  // Sign with every person whose key is marked as a signer; unmark the rest.
  const people = new Map(cast.people.map((p) => [p.publicKey.toBase58(), p]));
  const needed = new Map<string, Keypair>();
  for (const ix of action.ixs) {
    for (const k of ix.keys) {
      if (!k.isSigner) continue;
      const person = people.get(k.pubkey.toBase58());
      if (person) needed.set(k.pubkey.toBase58(), person);
      else k.isSigner = false;
    }
  }
  needed.delete(w.admin.publicKey.toBase58());
  return w.trySend(action.ixs, [w.admin, ...needed.values()]);
}

/** Success, or which instruction failed, in which program, with what. */
function outcome(result: TransactionMetadata | FailedTransactionMetadata): string {
  if (!(result instanceof FailedTransactionMetadata)) return "ok";
  const failed = result.meta().logs().find((l) => / failed: /.test(l));
  const program = failed?.match(/^Program (\w+) failed/)?.[1] ?? "?";
  const e: any = result.err();
  if (typeof e === "number") return `transaction: ${TransactionErrorFieldless[e]}`;
  if (typeof e?.index === "number" && typeof e.err === "function") {
    const inner = e.err();
    const what =
      typeof inner === "number"
        ? InstructionErrorFieldless[inner]
        : typeof inner?.code === "number"
          ? `custom ${inner.code}`
          : String(inner);
    return `instruction ${e.index} (${program}): ${what}`;
  }
  return `transaction: ${String(e)}`;
}

/** Whether an Overflow instruction in the action names an escrow that is not its route's own. */
function namesAForeignEscrow(action: Action): boolean {
  return action.ixs
    .filter((ix) => ix.programId.equals(OVERFLOW_PROGRAM_ID))
    .some((ix) => {
      const name = INSTRUCTION_BY_DISCRIMINATOR.get(ix.data.subarray(0, 8).toString("hex"));
      const slots = name ? ESCROW_SLOTS[name] : undefined;
      if (!slots || ix.keys.length <= slots.escrow) return false;
      const own = deriveEscrow(ix.keys[slots.presale].pubkey, ix.keys[slots.route].pubkey);
      return !ix.keys[slots.escrow].pubkey.equals(own);
    });
}

/** Whether an Overflow instruction in the action names one account twice. */
function repeatsAnAccount(action: Action): boolean {
  return action.ixs
    .filter((ix) => ix.programId.equals(OVERFLOW_PROGRAM_ID))
    .some((ix) => new Set(ix.keys.map((k) => k.pubkey.toBase58())).size < ix.keys.length);
}

/** A readable name for a failure: Overflow's or Meteora's error name, else the outcome. */
function errorLabel(result: FailedTransactionMetadata | TransactionMetadata, fallback: string): string {
  if (!(result instanceof FailedTransactionMetadata)) return fallback;
  const name = errorName(result.meta().logs());
  return name.includes("\n") ? fallback : name;
}

function events(result: TransactionMetadata | FailedTransactionMetadata): string[] {
  const logs = result instanceof FailedTransactionMetadata ? result.meta().logs() : result.logs();
  return logs.filter((l) => l.startsWith("Program data: "));
}

// ---------------------------------------------------------------------------

interface Tally {
  steps: number;
  ok: number;
  sameError: number;
  /** Calls both builds refused, the new one with one of its own checks, by error. */
  refusedEarlierByNew: Map<string, number>;
  /** Failures listed in KNOWN_DIFFERENCES. */
  knownDifferences: number;
  /** Calls the old build accepted and the new one refuses with one of its own checks. */
  acceptedOnlyByOld: string[];
  byLabel: Map<string, { ok: number; failed: number }>;
  errors: Map<string, number>;
}

async function sequence(seed: number, tally: Tally) {
  const rngA = makeRng(seed);
  const rngB = makeRng(seed);
  const [anchor, cast] = await withSeededKeys(seed, async () => {
    const w = new World(ANCHOR_BINARY);
    return [w, await setUp(w, rngA)] as const;
  });
  const [pinocchio, castB] = await withSeededKeys(seed, async () => {
    const w = new World(process.env.FUZZ_BINARY || undefined);
    return [w, await setUp(w, rngB)] as const;
  });
  assert.deepEqual(
    castB.tracked.map(String),
    cast.tracked.map(String),
    `seed ${seed}: the two chains were not set up with the same keys`
  );
  assert.deepEqual(differences(snapshot(anchor, cast.tracked), snapshot(pinocchio, cast.tracked)), []);

  const rng = makeRng(seed ^ 0xa5a5a5);
  let now = 0;
  for (let step = 0; step < STEPS; step++) {
    const action = await chooseAction(anchor, cast, rng, now);
    if (action === "time") {
      now = Math.min(now + rng.pick([20, 45, 90, 150]), 700);
      anchor.setTime(now);
      pinocchio.setTime(now);
      continue;
    }
    const change = rng.chance(0.25) ? mutate(action, cast, rng) : null;
    const label = change ? `${action.label}, ${change}` : action.label;
    const where = `seed ${seed}, step ${step}, t+${now}s: ${label}`;

    const a = send(anchor, action, cast);
    const b = send(pinocchio, action, cast);
    const oa = outcome(a);
    const ob = outcome(b);
    tally.steps++;
    const counts = tally.byLabel.get(action.kind) ?? { ok: 0, failed: 0 };
    tally.byLabel.set(action.kind, counts);

    const newCheck =
      ob === oa
        ? null
        : ob.endsWith(`(${OVERFLOW_PROGRAM_ID.toBase58()}): custom ${DUPLICATE_ACCOUNT}`)
          ? "DuplicateAccount"
          : ob.endsWith(`(${OVERFLOW_PROGRAM_ID.toBase58()}): custom ${NOT_AN_ESCROW}`)
            ? "NotAnEscrow"
            : null;
    if (newCheck) {
      if (newCheck === "DuplicateAccount") {
        assert.ok(repeatsAnAccount(action), `${where}: DuplicateAccount without a repeated account`);
      } else {
        assert.ok(namesAForeignEscrow(action), `${where}: NotAnEscrow for the route's own escrow`);
      }
      counts.failed++;
      if (oa !== "ok") {
        tally.refusedEarlierByNew.set(newCheck, (tally.refusedEarlierByNew.get(newCheck) ?? 0) + 1);
      } else {
        // The old build let this through. The chains now differ by design, so
        // the sequence ends here.
        tally.acceptedOnlyByOld.push(`${newCheck}: ${where}`);
        return;
      }
    } else if (KNOWN_DIFFERENCES.some((d) => d.kind === action.kind && d.old.test(oa) && d.new.test(ob))) {
      tally.knownDifferences++;
      counts.failed++;
    } else {
      assert.equal(ob, oa, `${where}: outcomes differ`);
      assert.deepEqual(events(b), events(a), `${where}: events differ`);
      if (oa === "ok") {
        tally.ok++;
        counts.ok++;
      } else {
        tally.sameError++;
        counts.failed++;
        const key = `${action.kind}: ${errorLabel(a, oa)}`;
        tally.errors.set(key, (tally.errors.get(key) ?? 0) + 1);
      }
    }
    const differ = differences(snapshot(anchor, cast.tracked), snapshot(pinocchio, cast.tracked));
    assert.deepEqual(differ, [], `${where}: accounts differ after the step`);
  }
}

describe("Pinocchio build against the Anchor build", () => {
  it(`matches on ${SEQUENCES} random action sequences of ${STEPS} steps`, async () => {
    const tally: Tally = {
      steps: 0,
      ok: 0,
      sameError: 0,
      refusedEarlierByNew: new Map(),
      acceptedOnlyByOld: [],
      knownDifferences: 0,
      byLabel: new Map(),
      errors: new Map(),
    };
    for (let s = 0; s < SEQUENCES; s++) {
      await sequence(FIRST_SEED + s, tally);
      if (SEQUENCES >= 100 && (s + 1) % 100 === 0) {
        console.log(`  ${s + 1} sequences, ${tally.steps} transactions so far`);
      }
    }
    console.log(
      `  ${SEQUENCES} sequences, ${tally.steps} transactions on each build: ${tally.ok} succeeded on both, ` +
        `${tally.sameError} failed on both with the same error, ` +
        `${tally.knownDifferences} failed on both with the known different error, ` +
        `${tally.acceptedOnlyByOld.length} accepted by the old build and refused by the new one`
    );
    for (const [check, n] of tally.refusedEarlierByNew) {
      console.log(`    failed on both, the new build with its own ${check} check: ${n}`);
    }
    for (const where of tally.acceptedOnlyByOld) console.log(`    accepted only by the old build: ${where}`);
    if (SEQUENCES >= 100 || process.env.FUZZ_VERBOSE) {
      for (const [label, c] of [...tally.byLabel].sort()) console.log(`    ${label}: ${c.ok} ok, ${c.failed} failed`);
      console.log("  Errors seen on both builds:");
      for (const [key, n] of [...tally.errors].sort()) console.log(`    ${key}: ${n}`);
    }
    assert.ok(tally.ok > 0, "nothing succeeded, so nothing was compared");
  });
});
