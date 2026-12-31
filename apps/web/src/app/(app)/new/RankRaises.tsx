"use client";
import { type Address, type TransactionModifyingSigner } from "@solana/kit";
import { enterLeg, findRoute, openRoute, TEST_DOLLAR_DECIMALS, TEST_DOLLARS } from "@overflow/client";
import { parseDollars, simulate } from "@overflow/math";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Notice } from "@/components/Notice";
import { TestMoneyButton, TestMoneyNote, useTestMoney, type TestMoney } from "@/components/TestMoney";
import { useWallet, WalletButton, WithSigner } from "@/components/wallet";
import { bowl, reducedMotion } from "@/lib/glass";
import { explorer, fetchRaises, type RaiseView, SendError, sendWithWallet, solOf, type Stage as SendStage, testDollarsOf } from "@/lib/chain";
import { amountText, clock, duration, money } from "@/lib/format";
import { useChainNow, usePoll } from "@/lib/hooks";
import { noneOpen, offeredLine, phaseOf, raiseName, starterPair } from "@/lib/raises";
import { type Cascade, routeOf, Stage } from "@/lib/stage";

const MOST = 3;
/** A raise closing sooner than this is left out: a deposit might not land before it closes. */
const TOO_SOON = 60;
/** About what a first route costs in rent and fees on devnet, with room to spare. */
const SOL_NEEDED = 10_000_000n;
const ORDINAL = ["first", "second", "third"];
/** Test money tops a wallet up to this many test dollars, and no further (GRANT in /api/test-money). */
const TOP_UP = 20_000n * 10n ** BigInt(TEST_DOLLAR_DECIMALS);

type Funds = { dollars: bigint; sol: bigint };

/** The panel's drawing: one design for each number of picks. */
const PANEL = (n: number): Cascade => ({
  W: 440,
  r: [104, 84, 64][n - 1] ?? 64,
  dy: [196, 150, 118][n - 1] ?? 118,
  home: 50,
  top: 34,
  pad: 8,
  dx: 1.36,
  overhang: 28,
});

export function RankRaises({ intro }: { intro: React.ReactNode }) {
  const wallet = useWallet();
  const { data: raises, error: raisesError, refresh: rereadRaises } = usePoll(fetchRaises, 15_000, "raises");
  const now = useChainNow();
  const [picked, setPicked] = useState<Address[]>([]);
  const [refused, setRefused] = useState<Address>();
  const [typed, setTyped] = useState("20,000");
  const [result, setResult] = useState<{ signature: string; amount: bigint; first: string }>();
  const panel = useRef<HTMLDivElement>(null);

  // On wide screens the panel stays in view while the rows scroll. When it is taller than the window
  // it stays by its foot, so the deposit button is on screen: the styles need its height for that.
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const sized = new ResizeObserver(() => el.style.setProperty("--tall", `${el.offsetHeight}px`));
    sized.observe(el);
    return () => sized.disconnect();
  }, []);

  useEffect(() => {
    const pick = new URLSearchParams(window.location.search).get("pick");
    if (pick) setPicked([pick as Address]);
  }, []);

  const owner = wallet.account?.address as Address | undefined;
  const { data: funds, refresh: rereadFunds } = usePoll(
    owner ? () => Promise.all([testDollarsOf(owner), solOf(owner)]).then(([dollars, sol]) => ({ dollars, sol })) : undefined,
    10_000,
    owner ?? "none"
  );
  const testMoney = useTestMoney(owner, rereadFunds);

  const open =
    raises && now !== undefined
      ? raises.filter((r) => phaseOf(r, now) === "open" && r.end - now > TOO_SOON).sort((a, b) => a.end - b.end)
      : undefined;
  /** In the order they close, which is the only order a refund can roll in. */
  const picks = open ? open.filter((r) => picked.includes(r.address)) : [];
  const amount = parseDollars(typed);

  const toggle = (r: RaiseView) => {
    if (picked.includes(r.address)) {
      setRefused(undefined);
      setPicked((p) => p.filter((a) => a !== r.address));
    } else if (picks.length >= MOST) setRefused(r.address);
    else {
      setRefused(undefined);
      setPicked((p) => [...p, r.address]);
    }
  };

  return (
    <div className="w rank">
      <div>
        {intro}
        {result ? (
          <Done {...result} />
        ) : !open ? (
          raisesError ? (
            <Notice tone="problem">
              Devnet can&rsquo;t be reached right now, so the raises can&rsquo;t be shown. The page tries again every 15 seconds.{" "}
              <button type="button" onClick={rereadRaises} className="link">
                Try now
              </button>
            </Notice>
          ) : (
            <>
              <Notice className="js-only">Reading the raises from devnet…</Notice>
              <p className="notice soft no-js">The raises are read live from devnet, which needs JavaScript, and so does a wallet.</p>
            </>
          )
        ) : open.length === 0 ? (
          <Notice>{raises && now !== undefined ? noneOpen(raises, now) : null}</Notice>
        ) : (
          <>
            {raisesError ? <Notice tone="problem">Devnet stopped answering, so these figures may be out of date. The page keeps trying.</Notice> : null}
            <Starter
              pair={picks.length === 0 ? starterPair(open, now!, amount) : undefined}
              onPick={([a, b]) => {
                setRefused(undefined);
                setPicked([a.address, b.address]);
                document.querySelector<HTMLInputElement>(`main fieldset input[value="${a.address}"]`)?.focus();
              }}
            />
            <fieldset className="opts">
              <legend className="sr-only">Raises open now, closing soonest first. Pick up to three.</legend>
              {open.map((r) => (
                <Row
                  key={r.address}
                  r={r}
                  now={now!}
                  index={picks.findIndex((p) => p.address === r.address)}
                  clash={!picked.includes(r.address) && picks.some((p) => p.end === r.end)}
                  mayClash={open.some((o) => o.address !== r.address && o.end === r.end)}
                  refused={refused === r.address}
                  onToggle={() => toggle(r)}
                />
              ))}
            </fieldset>
            <p className="soft rank-note" role="status">
              {refused ? "Three is the most one deposit can rank. Unpick one to swap it." : picks.length >= MOST ? "That’s three, the most one deposit can rank." : ""}
            </p>
          </>
        )}
      </div>
      <Panel
        box={panel}
        picks={picks}
        typed={typed}
        onTyped={setTyped}
        amount={amount}
        funds={funds}
        testMoney={testMoney}
        done={result}
        onDone={(signature) => {
          setResult({ signature, amount: amount!, first: raiseName(picks[0]) });
          rereadFunds();
        }}
      />
      {!result && <JumpBar count={picks.length} panel={panel} />}
    </div>
  );
}

/**
 * Before anything is picked: two raises for someone new to try, the first over
 * its cap and the second short of its minimum, which the refund would lift.
 * It leaves the amount alone. Once it has shown, it keeps its space when it
 * hides, so the rows below never move.
 */
function Starter({ pair, onPick }: { pair: [RaiseView, RaiseView] | undefined; onPick: (pair: [RaiseView, RaiseView]) => void }) {
  const [last, setLast] = useState(pair);
  if (pair && (pair[0].address !== last?.[0].address || pair[1].address !== last?.[1].address)) setLast(pair);
  const said = pair ?? last;
  if (!said) return null;
  const hidden = !pair;
  return (
    <div className={`starter${hidden ? " hide" : ""}`} aria-hidden={hidden || undefined} data-starter>
      <p>
        New here? Try {raiseName(said[0])}, then {raiseName(said[1])}
      </p>
      <button type="button" className="btn" disabled={hidden} onClick={() => pair && onPick(pair)}>
        Pick these two
      </button>
    </div>
  );
}

/**
 * On phones the panel sits below the rows. Once a raise is picked, a bar at the
 * bottom of the screen says so and jumps to the panel; it hides while the panel
 * is on screen, and on wide screens, where the panel stays beside the rows.
 */
function JumpBar({ count, panel }: { count: number; panel: React.RefObject<HTMLDivElement | null> }) {
  const [panelShown, setPanelShown] = useState(true);
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    // The bar's own height is left out: the panel counts as shown once it clears the bar.
    const seen = new IntersectionObserver(([e]) => setPanelShown(e.isIntersecting), { rootMargin: "0px 0px -96px 0px" });
    seen.observe(el);
    return () => seen.disconnect();
  }, [panel]);
  if (count === 0 || panelShown) return null;
  return (
    <div className="jump">
      <button
        type="button"
        className="btn"
        onClick={() => {
          const el = panel.current;
          if (!el) return;
          el.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
          el.focus({ preventScroll: true });
        }}
      >
        {count} picked. See where your money goes
      </button>
    </div>
  );
}

function Row({
  r,
  now,
  index,
  clash,
  mayClash,
  refused,
  onToggle,
}: {
  r: RaiseView;
  now: number;
  index: number;
  clash: boolean;
  mayClash: boolean;
  refused: boolean;
  onToggle: () => void;
}) {
  const chosen = index >= 0;
  const art = useMemo(() => bowl({ x: 56, y: 12, r: 50, o: Math.min(1, Number(r.offered) / Number(r.cap)), over: Number(r.offered) / Number(r.cap) }), [r.offered, r.cap]);
  return (
    <label className={`opt${chosen ? " on" : ""}${clash ? " off" : ""}`}>
      <input type="checkbox" value={r.address} checked={chosen} disabled={clash} onChange={onToggle} />
      <svg viewBox="0 0 112 70" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art }} />
      <span>
        <b>{raiseName(r)}</b>{" "}
        <span className="soft n">
          closes at {clock(r.end)}
          <span className="wide-only">, in {duration(r.end - now)}</span>
        </span>
        {/* Ticking a raise never moves the rows below it: a note takes the place of this line, in a space that fits either. */}
        <small className="n swap">
          <span className={refused || clash ? "hide" : undefined} aria-hidden={refused || clash}>
            {offeredLine(r)}
          </span>
          <span className={`strong${refused && !chosen ? "" : " hide"}`} aria-hidden={!refused}>
            Three is the most.
          </span>
          {mayClash && (
            <span className={clash ? "strong" : "hide"} aria-hidden={!clash}>
              Closes with one of your picks.
            </span>
          )}
        </small>
        {chosen && <span className="sr-only">Your {ORDINAL[index]} pick</span>}
      </span>
      <span className="badge" aria-hidden="true">
        {chosen ? index + 1 : ""}
      </span>
    </label>
  );
}

function Panel({
  box,
  picks,
  typed,
  onTyped,
  amount,
  funds,
  testMoney,
  done,
  onDone,
}: {
  box: React.RefObject<HTMLDivElement | null>;
  picks: RaiseView[];
  typed: string;
  onTyped: (t: string) => void;
  amount: bigint | null;
  funds: Funds | undefined;
  testMoney: TestMoney;
  done: { signature: string } | undefined;
  onDone: (signature: string) => void;
}) {
  const wallet = useWallet();
  return (
    <div ref={box} id="panel" tabIndex={-1} className="panel dark">
      <label htmlFor="amount-input" className="soft">
        Your deposit, in test dollars
      </label>
      <div className="amt">
        <span aria-hidden="true">$</span>
        <input
          id="amount-input"
          className="n"
          inputMode="decimal"
          autoComplete="off"
          value={typed}
          disabled={Boolean(done)}
          onChange={(e) => onTyped(e.target.value)}
          aria-describedby="amount-help"
        />
      </div>
      <AmountHelp text={typed} onText={onTyped} amount={amount} funds={wallet.account && !wallet.wrongNetwork ? funds : undefined} first={picks[0]} testMoney={testMoney} connected={Boolean(wallet.account && !wallet.wrongNetwork)} />
      <Route picks={picks} amount={amount} />
      {done ? (
        <a href="/route" className="btn">
          See my picks
        </a>
      ) : !wallet.ready ? (
        <Notice className="js-only">Looking for a wallet…</Notice>
      ) : !wallet.account ? (
        <div className="connect">
          <p>Connect a Solana wallet to deposit. Any wallet works on devnet with test money.</p>
          <WalletButton big />
        </div>
      ) : wallet.wrongNetwork ? (
        <Notice tone="problem">Your wallet isn&rsquo;t set up for devnet. Switch it to devnet in its settings, then reload this page.</Notice>
      ) : (
        <WithSigner account={wallet.account}>{(signer) => <Deposit signer={signer} picks={picks} amount={amount} funds={funds} onDone={onDone} />}</WithSigner>
      )}
    </div>
  );
}

function AmountHelp({
  text,
  onText,
  amount,
  funds,
  first,
  testMoney,
  connected,
}: {
  text: string;
  onText: (t: string) => void;
  amount: bigint | null;
  funds: Funds | undefined;
  first: RaiseView | undefined;
  testMoney: TestMoney;
  connected: boolean;
}) {
  const needsMoney = funds && (funds.dollars === 0n || funds.sol < SOL_NEEDED);
  /** More than the wallet holds, and test money can still top it up. */
  const short = Boolean(funds && amount !== null && amount > 0n && amount > funds.dollars);
  const canTopUp = Boolean(funds && funds.dollars < TOP_UP);
  const problem =
    text.trim() === ""
      ? undefined
      : amount === null
        ? "Enter an amount in dollars, like 20,000."
        : amount === 0n
          ? "Enter more than $0."
          : funds && amount > funds.dollars
            ? funds.dollars === 0n
              ? "This wallet has no test dollars yet. Get some to deposit."
              : canTopUp
                ? `You have ${money(funds.dollars)} in test dollars. Enter less, or get more test money.`
                : `You have ${money(funds.dollars)} in test dollars, and test money only tops a wallet up to ${money(TOP_UP)}. Enter less.`
            : first && amount < first.buyerMinimum
              ? `${raiseName(first)} takes at least ${money(first.buyerMinimum)} from one backer.`
              : undefined;
  const overMax = first && amount !== null && amount > first.buyerMaximum;
  return (
    <div id="amount-help" className="help">
      {problem && (
        <p role="alert" className="strong">
          {problem}
        </p>
      )}
      {short && canTopUp && <TestMoneyButton money={testMoney} />}
      {overMax && !problem && (
        <p>
          {raiseName(first)} takes at most {money(first.buyerMaximum)} from one backer. The other{" "}
          <span className="mine n">{money(amount! - first.buyerMaximum)}</span> waits and joins your next pick.
        </p>
      )}
      <TestMoneyNote money={testMoney} />
      {connected && (
        <p className="soft">
          {funds ? (
            <>
              Your wallet has <span className="mine n">{money(funds.dollars)}</span> in test dollars and{" "}
              <span className="n">{(Number(funds.sol) / 1e9).toFixed(3)}</span> devnet SOL for fees.{" "}
              {funds.dollars > 0n && (
                <button type="button" onClick={() => onText(amountText(funds.dollars))} className="link">
                  Use all
                </button>
              )}
            </>
          ) : (
            "Reading your balance…"
          )}
        </p>
      )}
      {needsMoney && !(short && canTopUp) && <TestMoneyButton money={testMoney} />}
    </div>
  );
}

/** The route drawn on the dark panel, redrawn on springs as picks or the amount change. */
function Route({ picks, amount }: { picks: RaiseView[]; amount: bigint | null }) {
  const svg = useRef<SVGSVGElement>(null);
  const stage = useRef<Stage>(undefined);
  const deposit = amount !== null && amount > 0n ? amount : 0n;
  const raises = picks.map((r) => ({ name: raiseName(r), cap: r.cap, minimum: r.minimum, others: r.offered }));
  const key = JSON.stringify([String(deposit), raises.map((r) => [r.name, String(r.cap), String(r.minimum), String(r.others)])]);
  const route = useMemo(() => routeOf(deposit, raises), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = useRef(true);

  useEffect(() => {
    if (!svg.current) return;
    const s = new Stage(svg.current, PANEL, true, "rk");
    stage.current = s;
    const sizes = new ResizeObserver(() => s.resize());
    sizes.observe(svg.current);
    return () => {
      sizes.disconnect();
      s.dispose();
    };
  }, []);
  useEffect(() => {
    stage.current?.set(route, first.current);
    first.current = false;
  }, [route]);

  const run = simulate(deposit, raises, true);
  return (
    <div id="forecast">
      <svg ref={svg} className="route-art" viewBox="0 0 440 1" aria-hidden="true" />
      {picks.length === 0 ? (
        <p className="soft empty">Pick a raise to see where your money goes.</p>
      ) : (
        <>
          <ul className="sr-only">
            {run.steps.map((s, i) => (
              <li key={picks[i].address}>
                {s.deposit === 0n
                  ? `${raiseName(picks[i])} would get nothing: nothing is left to roll in.`
                  : s.outcome === "failed"
                    ? `${raiseName(picks[i])} would fall short of its minimum and send all ${money(s.deposit)} ${i < run.steps.length - 1 ? `on to ${raiseName(picks[i + 1])}` : "back"}.`
                    : `${raiseName(picks[i])} would keep ${money(s.invested)}${s.refund > 0n && i < run.steps.length - 1 ? ` and send ${money(s.refund)} on to ${raiseName(picks[i + 1])}` : ""}.`}
              </li>
            ))}
            <li>{money(run.home)} would come back to you.</li>
          </ul>
          <p className="fine soft">
            {picks.length > 1
              ? "These are the figures if every raise closed as it stands now. Others can still join, so the final ones will differ."
              : "If it closed as it stands now. Pick another raise and the refund rolls into it instead of coming home."}
          </p>
        </>
      )}
    </div>
  );
}

const STAGE_TEXT: Record<SendStage, string> = {
  checking: "Checking it with devnet…",
  signing: "Approve it in your wallet…",
  sending: "Sending…",
  confirming: "Waiting for devnet to confirm. This takes a few seconds.",
};

function Deposit({
  signer,
  picks,
  amount,
  funds,
  onDone,
}: {
  signer: TransactionModifyingSigner;
  picks: RaiseView[];
  amount: bigint | null;
  funds: Funds | undefined;
  onDone: (signature: string) => void;
}) {
  const [stage, setStage] = useState<SendStage>();
  const [problem, setProblem] = useState<{ text: string; signature?: string }>();
  const first = picks[0];
  const blocker =
    picks.length === 0
      ? "Pick at least one raise."
      : amount === null || amount <= 0n
        ? "Enter an amount."
        : !funds
          ? "Reading your balance…"
          : amount > funds.dollars
            ? "You don’t have that many test dollars."
            : amount < first.buyerMinimum
              ? `${raiseName(first)} needs more than that.`
              : funds.sol < SOL_NEEDED
                ? "Your wallet needs a little devnet SOL for fees. Get test money above."
                : undefined;
  const busy = stage !== undefined;

  const deposit = useCallback(async () => {
    if (blocker || !amount) return;
    setProblem(undefined);
    try {
      const id = BigInt(Date.now());
      const route = await findRoute(signer.address, id);
      const instructions = [
        await openRoute({ owner: signer, id, quoteMint: TEST_DOLLARS, amount, presales: picks.map((p) => p.address) }),
        await enterLeg({ cranker: signer, route, quoteMint: TEST_DOLLARS, presale: first.address }),
      ];
      const signature = await sendWithWallet(signer, instructions, setStage);
      onDone(signature);
    } catch (e) {
      setProblem(
        e instanceof SendError
          ? { text: e.message, signature: e.signature }
          : { text: `Something went wrong before anything was sent: ${e instanceof Error ? e.message : String(e)}` }
      );
    } finally {
      setStage(undefined);
    }
  }, [blocker, amount, signer, picks, first, onDone]);

  return (
    <section aria-label="Deposit">
      <button type="button" onClick={deposit} disabled={Boolean(blocker) || busy} className="btn n">
        {amount && first && !blocker ? `Deposit ${money(amount)} into ${raiseName(first)}` : "Deposit"}
      </button>
      <div className="fine">
        {busy ? (
          <Notice>{STAGE_TEXT[stage]}</Notice>
        ) : problem ? (
          <Notice tone="problem">
            {problem.text} {problem.signature && <a href={explorer.tx(problem.signature)}>See it on Solana Explorer</a>}
          </Notice>
        ) : blocker ? (
          <p className="soft">{blocker}</p>
        ) : (
          <p className="soft">
            One signature.{" "}
            {picks.length > 1
              ? `Whatever ${raiseName(first)} can’t take rolls into ${raiseName(picks[1])} when it closes, with no second signature.`
              : `Whatever ${raiseName(first)} can’t take comes back to you when it closes.`}
          </p>
        )}
      </div>
    </section>
  );
}

function Done({ signature, amount, first }: { signature: string; amount: bigint; first: string }) {
  return (
    <section aria-labelledby="done" className="done">
      <h2 id="done" tabIndex={-1} ref={(el) => el?.focus()}>
        Your <span className="mine n">{money(amount)}</span> is in {first}.
      </h2>
      <p>
        When {first} closes, whatever it can&rsquo;t take moves into your next pick, with no second signature from you. Anyone can
        trigger that step: the Overflow bot does it while it runs, and My picks has a button for it.
      </p>
      <div className="acts">
        <a href="/route" className="btn">
          See my picks
        </a>
        <a href={explorer.tx(signature)}>See the deposit on Solana Explorer</a>
      </div>
    </section>
  );
}
