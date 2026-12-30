"use client";
import type { Address, Instruction, TransactionModifyingSigner } from "@solana/kit";
import { claim, LegStatus, nextAction, type NextAction, stepInstructions, stop } from "@overflow/client";
import { useState } from "react";
import { MiniBowl } from "@/components/MiniBowl";
import { Notice } from "@/components/Notice";
import { useWallet, WalletButton, WithSigner } from "@/components/wallet";
import { explorer, SendError, sendWithWallet, type Stage } from "@/lib/chain";
import { duration, money, shortAddress, when } from "@/lib/format";
import { useChainNow, usePoll } from "@/lib/hooks";
import { fetchPicks, keptBy, type LegView, type RouteView, timesOf } from "@/lib/picks";

const ORDINAL = ["First", "Second", "Third"];
const nameOf = (l: LegView | undefined) => (l ? (l.number ? `Raise ${l.number}` : `the raise at ${shortAddress(l.leg.presale)}`) : "");
/** The same, starting a sentence. */
const nameAtStart = (l: LegView | undefined) => {
  const name = nameOf(l);
  return name.charAt(0).toUpperCase() + name.slice(1);
};

/** The bots send a step within seconds of it falling due. For its first minute the page says what is happening, instead of offering a button. */
const BOTS_SECONDS = 60;
function inProgress(view: RouteView, action: NextAction, now: number): string | undefined {
  const { legs, route } = view;
  const recent = (t: bigint | number) => now - Number(t) < BOTS_SECONDS;
  const soon = "This usually takes a few seconds.";
  switch (action.kind) {
    case "rollInto":
      return recent(legs[action.leg].presale.presaleEndTime) ? `Moving your refund into ${nameOf(legs[action.next])}. ${soon}` : undefined;
    case "roll":
      return recent(legs[action.leg].presale.presaleEndTime) ? `Collecting your refund from ${nameOf(legs[action.leg])}. ${soon}` : undefined;
    case "enter":
      return recent(legs[action.leg].presale.presaleStartTime) ? `Putting your money into ${nameOf(legs[action.leg])}. ${soon}` : undefined;
    case "sweep": {
      if (route.stopped) return undefined;
      const lastClose = Math.max(...legs.map((l) => Number(l.presale.presaleEndTime)).filter((t) => t <= now));
      return recent(lastClose) ? `Sending your money back to you. ${soon}` : undefined;
    }
    default:
      return undefined;
  }
}

export function MyPicks() {
  const wallet = useWallet();
  const owner = wallet.account?.address as Address | undefined;
  const { data: routes, error, refresh } = usePoll(owner ? () => fetchPicks(owner) : undefined, 10_000, owner ?? "none");
  const now = useChainNow();

  if (!wallet.ready) return <Notice className="mt-12">Looking for a wallet…</Notice>;
  if (!wallet.account)
    return (
      <div className="mt-12">
        <p className="max-w-[56ch]">Connect the wallet you deposited with to see your picks.</p>
        <WalletButton />
      </div>
    );
  if (!routes || now === undefined)
    return error ? (
      <Notice tone="problem" className="mt-12">
        Devnet can&rsquo;t be reached right now, so your picks can&rsquo;t be shown. The page tries again every 10 seconds.{" "}
        <button type="button" onClick={refresh} className="underline underline-offset-[0.24em]">
          Try now
        </button>
      </Notice>
    ) : (
      <Notice className="mt-12">Reading your picks from devnet…</Notice>
    );
  if (routes.length === 0)
    return (
      <div className="mt-12">
        <p className="max-w-[56ch]">This wallet hasn&rsquo;t ranked any raises yet.</p>
        <a href="/new" className="mt-6 inline-flex min-h-12 items-center rounded-[2px] bg-ink px-6 text-body text-porcelain hover:bg-slate">
          Rank your raises
        </a>
      </div>
    );

  return (
    <div className="mt-12 grid gap-y-20">
      {error ? (
        <Notice tone="problem">Devnet stopped answering, so these figures may be out of date. The page keeps trying.</Notice>
      ) : null}
      {routes.map((view) =>
        wallet.account && !wallet.wrongNetwork ? (
          <WithSigner key={view.address} account={wallet.account}>
            {(signer) => <RouteCard view={view} now={now} signer={signer} onChange={refresh} />}
          </WithSigner>
        ) : (
          <RouteCard key={view.address} view={view} now={now} onChange={refresh} />
        )
      )}
    </div>
  );
}

function RouteCard({ view, now, signer, onChange }: { view: RouteView; now: number; signer?: TransactionModifyingSigner; onChange: () => void }) {
  const { route, legs, vault } = view;
  const action = nextAction(route, timesOf(view), vault, Math.floor(now));
  const moving = inProgress(view, action, now);
  const finished = route.stopped || route.current >= route.legCount;
  const kept = legs.reduce((sum, l) => sum + keptBy(l), 0n);

  return (
    <article data-route={view.address} aria-labelledby={`route-${view.address}`}>
      <h2 id={`route-${view.address}`} className="text-title">
        <span className="tabular text-amber-deep">{money(route.initialDeposit)}</span> deposited {when(Number(route.createdAt))}
      </h2>
      <p className="mt-3 max-w-[58ch] tabular" aria-live="polite">
        {moving ?? whatNext(view, action, now, kept)}
      </p>

      <ol className="mt-6">
        {legs.map((l) => (
          <li key={l.index} className="grid grid-cols-[74px_1fr] gap-x-5 py-4">
            <LegBowl l={l} />
            <div>
              <h3 className="flex flex-wrap items-baseline gap-x-4">
                <span className="font-[620]">
                  {ORDINAL[l.index]} pick: {nameOf(l)}
                </span>
                <span className="tabular text-slate">
                  {now < Number(l.presale.presaleEndTime)
                    ? `Closes in ${duration(Number(l.presale.presaleEndTime) - now)}`
                    : `Closed ${when(Number(l.presale.presaleEndTime))}`}
                </span>
              </h3>
              <p className="mt-1 max-w-[58ch] tabular">{legLine(view, l)}</p>
              {signer && l.leg.status === LegStatus.Settled && l.claimed === 0n && (
                <Action
                  signer={signer}
                  label={`Claim the tokens ${nameOf(l)} sold you`}
                  build={() =>
                    claim({ payer: signer, owner: route.owner, route: view.address, presale: l.leg.presale, baseMint: l.presale.baseMint, leg: l.index })
                  }
                  onDone={onChange}
                  quiet
                />
              )}
              {l.claimed !== undefined && l.claimed > 0n && <p className="mt-1 text-caption text-slate">Its tokens are in your wallet.</p>}
            </div>
          </li>
        ))}
      </ol>

      {vault > 0n && !finished && action.kind !== "sweep" && (
        <p className="mt-2 max-w-[58ch] tabular">
          <span className="text-amber-deep">{money(vault)}</span> is between raises, waiting for the next step.
        </p>
      )}

      <div className="mt-6 grid gap-y-5">
        {signer && !moving && action.kind !== "wait" && action.kind !== "done" && (
          <div>
            <p className="max-w-[58ch] text-slate">
              Anyone can do this step, not only you, and the Overflow bot does it while it runs. Doing it here costs a small network fee in test SOL.
            </p>
            <Action
              signer={signer}
              label={stepLabel(view, action)}
              build={() =>
                stepInstructions(action, {
                  cranker: signer,
                  route: view.address,
                  owner: route.owner,
                  quoteMint: route.quoteMint,
                  presales: legs.map((l) => l.leg.presale),
                })
              }
              onDone={onChange}
            />
          </div>
        )}
        {signer && !finished && <StopButton signer={signer} view={view} onDone={onChange} />}
        <p className="text-caption">
          <a href={explorer.address(view.address)} className="text-slate underline underline-offset-[0.24em] hover:decoration-2">
            See every step of these picks on Solana Explorer
          </a>
        </p>
      </div>
    </article>
  );
}

function whatNext(view: RouteView, action: NextAction, now: number, kept: bigint): string {
  const { route, legs, vault } = view;
  const here = legs[route.current];
  const next = legs[route.current + 1];
  switch (action.kind) {
    case "wait":
      if (here?.leg.status === LegStatus.Active)
        return `${nameAtStart(here)} holds ${money(here.leg.deposited)} of your money and closes in ${duration(action.until - now)}. Then what it can’t take moves ${next ? `into ${nameOf(next)}` : "back to you"}.`;
      return `${nameAtStart(here)} opens in ${duration(action.until - now)}. Your money goes in then.`;
    case "enter":
      return `${nameAtStart(legs[action.leg])} is open and ${money(vault)} of your money is ready to go in.`;
    case "rollInto":
      return `${nameAtStart(legs[action.leg])} has closed. What it couldn’t take is ready to move into ${nameOf(legs[action.next])}.`;
    case "roll":
      return `${nameAtStart(legs[action.leg])} has closed. What it couldn’t take is ready to collect.`;
    case "skip":
      return `${nameAtStart(legs[action.leg])} closed before your money could reach it, so it gets skipped.`;
    case "sweep":
      return route.stopped
        ? `You stopped these picks. ${money(vault)} is ready to come back to you.`
        : `Your picks are finished. ${money(vault)} is ready to come back to you.`;
    case "done": {
      const home = route.initialDeposit - kept;
      const parts = legs.filter((l) => keptBy(l) > 0n).map((l, i) => `${i === 0 ? nameAtStart(l) : nameOf(l)} kept ${money(keptBy(l))}`);
      return `Finished. ${parts.length ? `${parts.join(", ")}, and ` : ""}${money(home)} came back to you.`;
    }
  }
}

/** A pick's raise. Once it has settled, it holds only what it kept, and the backer's part is what it kept of theirs. */
function LegBowl({ l }: { l: LegView }) {
  const cap = l.presale.presaleMaximumCap;
  const offered = l.presale.totalDeposit;
  const settled = l.leg.status === LegStatus.Settled;
  return (
    <MiniBowl
      offered={settled && offered > cap ? cap : offered}
      cap={cap}
      minimum={l.presale.presaleMinimumCap}
      yours={settled ? keptBy(l) : l.leg.status === LegStatus.Active ? l.leg.deposited : 0n}
      label=""
    />
  );
}

function legLine(view: RouteView, l: LegView): string {
  const last = l.index === view.legs.length - 1;
  const onward = last ? "back to you" : "on";
  switch (l.leg.status) {
    case LegStatus.Pending:
      return view.route.stopped ? "Not reached: you stopped these picks first." : "Waiting its turn.";
    case LegStatus.Active:
      return `Holds ${money(l.leg.deposited)} of your money.`;
    case LegStatus.Settled:
      return l.leg.refunded > 0n
        ? `Kept ${money(keptBy(l))} and sent ${money(l.leg.refunded)} ${onward}.`
        : `Kept all ${money(l.leg.deposited)} it was given.`;
    case LegStatus.Failed:
      return `Fell short of its minimum, so all ${money(l.leg.deposited)} went ${onward}.`;
    case LegStatus.Skipped:
      return "Skipped: it closed before your money reached it, or too little was left for it.";
    case LegStatus.Withdrawn:
      return `You took your ${money(l.leg.deposited)} back out when you stopped.`;
  }
}

function stepLabel(view: RouteView, action: NextAction): string {
  const legs = view.legs;
  switch (action.kind) {
    case "enter":
      return `Put it into ${nameOf(legs[action.leg])} now`;
    case "rollInto":
      return `Move it into ${nameOf(legs[action.next])} now`;
    case "roll":
      return `Collect it from ${nameOf(legs[action.leg])} now`;
    case "skip":
      return `Skip ${nameOf(legs[action.leg])} now`;
    case "sweep":
      return "Send it to my wallet now";
    default:
      return "";
  }
}

const STAGE_TEXT: Record<Stage, string> = {
  checking: "Checking it with devnet…",
  signing: "Approve it in your wallet…",
  sending: "Sending…",
  confirming: "Waiting for devnet to confirm…",
};

function Action({
  signer,
  label,
  build,
  onDone,
  quiet = false,
}: {
  signer: TransactionModifyingSigner;
  label: string;
  build: () => Promise<Instruction[]>;
  onDone: () => void;
  quiet?: boolean;
}) {
  const [stage, setStage] = useState<Stage>();
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string; signature?: string }>();
  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={stage !== undefined}
        onClick={async () => {
          setOutcome(undefined);
          try {
            const signature = await sendWithWallet(signer, await build(), setStage);
            setOutcome({ ok: true, text: "Done.", signature });
            onDone();
          } catch (e) {
            setOutcome({
              ok: false,
              text: e instanceof SendError ? e.message : `Something went wrong before anything was sent: ${String(e)}`,
              signature: e instanceof SendError ? e.signature : undefined,
            });
          } finally {
            setStage(undefined);
          }
        }}
        className={
          quiet
            ? "min-h-11 py-2 underline decoration-1 underline-offset-[0.24em] hover:decoration-2 disabled:opacity-60"
            : "inline-flex min-h-12 items-center rounded-[2px] bg-ink px-6 text-body text-porcelain hover:bg-slate disabled:opacity-60"
        }
      >
        {label}
      </button>
      {(stage || outcome) && (
        <p role={outcome && !outcome.ok ? "alert" : "status"} className={`mt-2 max-w-[56ch] ${outcome && !outcome.ok ? "font-[620]" : "text-slate"}`}>
          {stage ? STAGE_TEXT[stage] : outcome?.text}{" "}
          {!stage && outcome?.signature && (
            <a href={explorer.tx(outcome.signature)} className="underline underline-offset-[0.24em]">
              See it on Solana Explorer
            </a>
          )}
        </p>
      )}
    </div>
  );
}

/** Stopping is final, so it asks once more, and says what it will do. */
function StopButton({ signer, view, onDone }: { signer: TransactionModifyingSigner; view: RouteView; onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  const here = view.legs[view.route.current];
  if (signer.address !== view.route.owner) return null;
  if (!asking)
    return (
      <p>
        <button type="button" onClick={() => setAsking(true)} className="min-h-11 py-2 underline decoration-1 underline-offset-[0.24em] hover:decoration-2">
          Stop and get my money back
        </button>
      </p>
    );
  return (
    <div className="max-w-[58ch]">
      <p>
        This takes your money out of {nameOf(here)}
        {here?.leg.status === LegStatus.Active ? " while it is still open" : ""} and sends everything that no closed raise
        has kept back to your wallet. These picks can&rsquo;t be restarted.
      </p>
      <div className="mt-1 flex flex-wrap items-start gap-x-8">
        <Action
          signer={signer}
          label="Yes, stop and send it back"
          build={async () => [await stop({ owner: signer, route: view.address, quoteMint: view.route.quoteMint, presale: here.leg.presale })]}
          onDone={() => {
            setAsking(false);
            onDone();
          }}
        />
        <button type="button" onClick={() => setAsking(false)} className="mt-3 min-h-12 underline underline-offset-[0.24em]">
          Keep my picks
        </button>
      </div>
    </div>
  );
}
