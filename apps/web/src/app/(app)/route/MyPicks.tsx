"use client";
import type { Address, Instruction, TransactionModifyingSigner } from "@solana/kit";
import { claim, LegStatus, type NextAction, stepInstructions, stop } from "@overflow/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Notice } from "@/components/Notice";
import { useWallet, WalletButton, WithSigner } from "@/components/wallet";
import { explorer, SendError, sendWithWallet, type Stage } from "@/lib/chain";
import { money, when } from "@/lib/format";
import { fingerprint, type Step, stepsOf } from "@/lib/history";
import { useChainNow, usePoll } from "@/lib/hooks";
import { EXAMPLE, EXAMPLE_PICTURE } from "@/lib/example";
import { cents, reducedMotion } from "@/lib/glass";
import { HERO_ROLL } from "@/lib/hero";
import { PicksArt } from "@/lib/picture";
import { fetchPicks, type RouteView } from "@/lib/picks";
import {
  actionOf,
  type Entry,
  finished,
  headline,
  inProgress,
  lastRoll,
  nameAtStart,
  nameOf,
  type Part,
  pictureOf,
  rollBetween,
  timeline,
} from "@/lib/story";

const ORDINAL = ["first", "second", "third"];

function Intro({ children }: { children?: React.ReactNode }) {
  return (
    <>
      <h1 className="title">My picks</h1>
      <p className="lead">Where your money is now, and what happens next.</p>
      <div className="picks-state">{children}</div>
    </>
  );
}

export function MyPicks() {
  const wallet = useWallet();
  const owner = wallet.account?.address as Address | undefined;
  const { data: routes, error, refresh } = usePoll(owner ? () => fetchPicks(owner) : undefined, 10_000, owner ?? "none");
  const now = useChainNow();
  useTabTitle(owner ? routes : undefined, now);

  if (!wallet.ready)
    return (
      <Intro>
        <Notice className="js-only">Looking for a wallet…</Notice>
      </Intro>
    );
  if (!wallet.account)
    return (
      <>
        <Intro>
          <p>Connect the wallet you deposited with to see your picks.</p>
          <div className="acts">
            <WalletButton big />
            <a href="/new" className="link">
              Rank your raises
            </a>
          </div>
        </Intro>
        <Example />
      </>
    );
  if (!routes || now === undefined)
    return (
      <Intro>
        {error ? (
          <Notice tone="problem">
            Devnet can&rsquo;t be reached right now, so your picks can&rsquo;t be shown. The page tries again every 10 seconds.{" "}
            <button type="button" onClick={refresh} className="link">
              Try now
            </button>
          </Notice>
        ) : (
          <Notice>Reading your picks from devnet…</Notice>
        )}
      </Intro>
    );
  if (routes.length === 0)
    return (
      <Intro>
        <p>This wallet hasn&rsquo;t ranked any raises yet.</p>
        <div className="acts">
          <a href="/new" className="btn">
            Rank your raises
          </a>
          <a href="/raises" className="link">
            See the raises
          </a>
        </div>
      </Intro>
    );

  return (
    <>
      {error ? <Notice tone="problem">Devnet stopped answering, so these figures may be out of date. The page keeps trying.</Notice> : null}
      {wallet.wrongNetwork ? (
        <Notice tone="problem">
          Your wallet isn&rsquo;t set up for devnet, so steps can&rsquo;t be sent from here. Switch it to devnet in its settings, then reload this page.
        </Notice>
      ) : null}
      {routes.map((view, i) =>
        wallet.account && !wallet.wrongNetwork ? (
          <WithSigner key={view.address} account={wallet.account}>
            {(signer) => <RouteCard view={view} now={now} signer={signer} onChange={refresh} first={i === 0} many={routes.length > 1} />}
          </WithSigner>
        ) : (
          <RouteCard key={view.address} view={view} now={now} onChange={refresh} first={i === 0} many={routes.length > 1} />
        )
      )}
    </>
  );
}

/** The raise money is waiting in, and the seconds until it closes; undefined if none is open with money in it. */
function waitingIn(view: RouteView, now: number): { name: string; left: number } | undefined {
  const action = actionOf(view, now);
  const here = view.legs[view.route.current];
  return action.kind === "wait" && here?.leg.status === LegStatus.Active ? { name: nameOf(here), left: action.until - now } : undefined;
}

/** "12:04", or "1:12:04" from an hour up. */
function clockFace(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor((s % 3600) / 60));
  const ss = String(s % 60).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${mm.padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
}

/** After a roll, the tab says so until the page has been seen for this long. */
const ROLLED_FOR = 30_000;

/**
 * The browser tab, for someone who has moved to another one: a countdown while
 * money waits in a raise ("12:04 to go, Raise 27"), then "Your refund rolled
 * into Raise 36" once the page sees a roll, and the page's own title when
 * nothing is waiting.
 */
function useTabTitle(routes: RouteView[] | undefined, now: number | undefined) {
  const normal = useRef<string | undefined>(undefined);
  const before = useRef<RouteView[] | undefined>(undefined);
  const [rolled, setRolled] = useState<{ into: string; seenAt?: number }>();

  useEffect(() => {
    const was = before.current;
    before.current = routes;
    if (!was || !routes || now === undefined) return;
    for (const view of routes) {
      const old = was.find((w) => w.address === view.address);
      const roll = old ? rollBetween(old, view, now) : undefined;
      if (roll && roll.to < view.legs.length) setRolled({ into: nameOf(view.legs[roll.to]), seenAt: document.hidden ? undefined : Date.now() });
    }
  }, [routes]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const seen = () => {
      if (!document.hidden) setRolled((r) => (r && r.seenAt === undefined ? { ...r, seenAt: Date.now() } : r));
    };
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, []);

  useEffect(() => {
    normal.current ??= document.title;
    const waiting =
      routes && now !== undefined
        ? routes
            .map((v) => waitingIn(v, now))
            .filter((w) => w !== undefined)
            .sort((a, b) => a.left - b.left)[0]
        : undefined;
    const fresh = rolled && (rolled.seenAt === undefined || Date.now() - rolled.seenAt < ROLLED_FOR);
    document.title = fresh
      ? `Your refund rolled into ${rolled.into}`
      : waiting
        ? `${clockFace(waiting.left)} to go, ${waiting.name}`
        : normal.current;
  });

  useEffect(
    () => () => {
      if (normal.current) document.title = normal.current;
    },
    []
  );
}

/** Before a wallet is connected: the devnet test run of 29 Dec, drawn as My picks would draw it. */
function Example() {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!svg.current) return;
    const a = new PicksArt(svg.current, "ex-");
    a.show(EXAMPLE_PICTURE);
    const ro = new ResizeObserver(() => a.resize());
    ro.observe(svg.current);
    return () => {
      ro.disconnect();
      a.dispose();
    };
  }, []);
  const x = EXAMPLE;
  const described = EXAMPLE_PICTURE.legs
    .map((l) => l.lines(1, false).map((w) => w.words).join(", "))
    .concat(EXAMPLE_PICTURE.home.lines(1, false).map((w) => w.words).join(" "))
    .join(". ");
  return (
    <section className="route example" aria-labelledby="example-title">
      <h2 id="example-title" className="n">
        An example: {cents(x.reached)} of {cents(x.deposit)} reached two raises
      </h2>
      <p className="lead n">
        This is the test run on devnet on 29 Dec 2026, with test money, not your picks. Once you connect, yours show here the same way.
      </p>
      <div className="g">
        <figure className="art">
          <svg ref={svg} className="stage" viewBox="0 0 760 640" role="img" aria-label={`${described}.`} />
        </figure>
        <div>
          <ol className="tl n" aria-label="What happened in the test run">
            <li>
              <span className="mine">{cents(x.deposit)}</span> went into Raise A, which was {x.timesA} times over its cap.
            </li>
            <li>
              Raise A kept <span className="mine">{cents(x.keptA)}</span>. The other <span className="mine">{cents(x.rolled)}</span> rolled into Raise B.
            </li>
            <li>
              Raise B reached its ${x.minimumB.toLocaleString("en-US")} goal and kept <span className="mine">{cents(x.keptB)}</span>.{" "}
              <span className="mine">{cents(x.home)}</span> came back.
            </li>
          </ol>
          <p>
            <a href={HERO_ROLL} className="link">
              See the roll on Solana Explorer
            </a>
          </p>
        </div>
      </div>
    </section>
  );
}

/** The route's transactions, read again only when a step has changed it. */
function useSteps(view: RouteView): Step[] | undefined {
  const [steps, setSteps] = useState<Step[]>();
  const [attempt, setAttempt] = useState(0);
  const print = fingerprint(view.route, view.vault) + view.legs.map((l) => String(l.claimed ?? "")).join(",");
  const latest = useRef(view);
  latest.current = view;
  useEffect(() => {
    let live = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    stepsOf(latest.current.address, latest.current.route).then(
      (s) => live && setSteps(s),
      () => {
        if (live) again = setTimeout(() => setAttempt((a) => a + 1), 20_000);
      }
    );
    return () => {
      live = false;
      if (again) clearTimeout(again);
    };
  }, [view.address, print, attempt]);
  return steps;
}

function RouteCard({
  view,
  now,
  signer,
  onChange,
  first,
  many,
}: {
  view: RouteView;
  now: number;
  signer?: TransactionModifyingSigner;
  onChange: () => void;
  first: boolean;
  many: boolean;
}) {
  const { route, legs, vault } = view;
  const action = actionOf(view, now);
  const moving = inProgress(view, action, now);
  const said = headline(view, action, now);
  const steps = useSteps(view);
  const entries = timeline(view, steps, now);
  const done = finished(view);
  const Heading = first ? "h1" : "h2";
  const id = `route-${view.address}`;

  // The drawing: drawn outside React, and played when a real roll shows up between two reads.
  const svg = useRef<SVGSVGElement>(null);
  const art = useRef<PicksArt | null>(null);
  const seen = useRef<RouteView | null>(null);
  const clockRef = useRef(now);
  clockRef.current = now;
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    if (!svg.current) return;
    const a = new PicksArt(svg.current, `pk${view.address.slice(0, 6)}-`);
    art.current = a;
    setCalm(reducedMotion());
    if (seen.current) a.show(pictureOf(seen.current, clockRef.current));
    const ro = new ResizeObserver(() => a.resize());
    ro.observe(svg.current);
    return () => {
      ro.disconnect();
      a.dispose();
      art.current = null;
    };
  }, [view.address]);
  useEffect(() => {
    const at = clockRef.current;
    const was = seen.current;
    seen.current = view;
    const a = art.current;
    if (!a) return;
    const roll = was ? rollBetween(was, view, at) : undefined;
    if (roll) a.play(pictureOf(view, at), roll);
    else a.show(pictureOf(view, at));
  }, [view]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const replay = useMemo(() => lastRoll(view, now), [view]);
  const described = useMemo(() => {
    const pic = pictureOf(view, clockRef.current);
    return [...pic.legs.map((l) => l.lines(1, false).map((x) => x.words).join(", ")), pic.home.lines(1, false).map((x) => x.words).join(" ")].join(". ") + ".";
  }, [view]);

  return (
    <article className="route" data-route={view.address} aria-labelledby={id}>
      <Heading id={id} className="title n" data-said>
        {said.h}
      </Heading>
      <p className="lead n" data-said aria-live="polite">
        {said.lead}
      </p>
      {waitingIn(view, now) && <p className="soft away">You can close this page. Your refund moves without you.</p>}
      {many && (
        <p className="soft n made">
          Picks made {when(Number(route.createdAt))}, with {money(route.initialDeposit)}.
        </p>
      )}
      <div className="g">
        <figure className="art">
          <svg ref={svg} className="stage" viewBox="0 0 760 640" role="img" aria-label={described} />
          {replay && !calm && (
            <button
              type="button"
              className="link"
              onClick={() => {
                const r = lastRoll(view, clockRef.current);
                if (r) art.current?.play(pictureOf(view, clockRef.current), r);
              }}
            >
              Play the roll again
            </button>
          )}
        </figure>
        <ol className="tl n" aria-label="What has happened, and what happens next">
          {entries.map((e) => (
            <TimelineEntry key={e.key} e={e} view={view} signer={signer} onChange={onChange} />
          ))}
        </ol>
      </div>

      <ol className="sr-only">
        {legs.map((l) => (
          <li key={l.index}>
            Your {ORDINAL[l.index]} pick: <span data-leg-name>{nameAtStart(l)}</span>.
          </li>
        ))}
      </ol>

      <div className="route-tools">
        {vault > 0n && !done && action.kind !== "sweep" && (
          <p className="n">
            <span className="mine">{money(vault)}</span> is between raises, waiting for the next step.
          </p>
        )}
        {signer && !moving && action.kind !== "wait" && action.kind !== "done" && (
          <div>
            <p className="soft">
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
        <p>
          <a href={explorer.address(view.address)} className="link">
            See every step of these picks on Solana Explorer
          </a>
        </p>
      </div>
    </article>
  );
}

function Said({ parts }: { parts: Part[] }) {
  return (
    <>
      {parts.map((p, i) =>
        typeof p === "string" ? (
          <span key={i}>{p}</span>
        ) : (
          <span key={i} className="mine">
            {p.mine}
          </span>
        )
      )}
    </>
  );
}

function TimelineEntry({ e, view, signer, onChange }: { e: Entry; view: RouteView; signer?: TransactionModifyingSigner; onChange: () => void }) {
  const leg = e.claim !== undefined ? view.legs[e.claim] : undefined;
  return (
    <li className={e.state === "done" ? undefined : e.state}>
      {e.time ? <time>{e.time}</time> : null}
      <Said parts={e.text} />
      {e.tx && (
        <>
          <br />
          <a href={explorer.tx(e.tx)} className="link">
            See it on Solana Explorer
          </a>
        </>
      )}
      {leg &&
        (e.claimed ? (
          <span className="soft tl-note">Its tokens are in your wallet.</span>
        ) : signer && leg.leg.status === LegStatus.Settled ? (
          <Action
            signer={signer}
            label="Claim its tokens"
            build={() => claim({ payer: signer, owner: view.route.owner, route: view.address, presale: leg.leg.presale, baseMint: leg.presale.baseMint, leg: leg.index })}
            onDone={onChange}
            quiet
          />
        ) : null)}
      {e.stop && signer && <StopButton signer={signer} view={view} onDone={onChange} />}
    </li>
  );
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
    <div className={quiet ? "act quiet" : "act"}>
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
        className={quiet ? "link" : "btn"}
      >
        {label}
      </button>
      {(stage || outcome) && (
        <p role={outcome && !outcome.ok ? "alert" : "status"} className={outcome && !outcome.ok ? "said problem" : "said soft"}>
          {stage ? STAGE_TEXT[stage] : outcome?.text}{" "}
          {!stage && outcome?.signature && (
            <a href={explorer.tx(outcome.signature)} className="link">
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
  if (signer.address !== view.route.owner || finished(view)) return null;
  if (!asking)
    return (
      <div className="act quiet">
        <button type="button" onClick={() => setAsking(true)} className="link">
          Stop and get my money back
        </button>
      </div>
    );
  return (
    <div className="stop-ask">
      <p>
        This takes your money out of {nameOf(here)}
        {here?.leg.status === LegStatus.Active ? " while it is still open" : ""} and sends everything that no closed raise has kept back to your
        wallet. These picks can&rsquo;t be restarted.
      </p>
      <div className="acts">
        <Action
          signer={signer}
          label="Yes, stop and send it back"
          build={async () => [await stop({ owner: signer, route: view.address, quoteMint: view.route.quoteMint, presale: here.leg.presale })]}
          onDone={() => {
            setAsking(false);
            onDone();
          }}
        />
        <button type="button" onClick={() => setAsking(false)} className="link">
          Keep my picks
        </button>
      </div>
    </div>
  );
}
