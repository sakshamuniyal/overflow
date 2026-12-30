"use client";
import { type Address, type TransactionModifyingSigner } from "@solana/kit";
import { enterLeg, findRoute, openRoute, TEST_DOLLAR_DECIMALS, TEST_DOLLARS } from "@overflow/client";
import { parseDollars, simulate } from "@overflow/math";
import { useEffect, useState } from "react";
import { MiniBowl } from "@/components/MiniBowl";
import { Notice } from "@/components/Notice";
import { TestMoneyButton } from "@/components/TestMoney";
import { useWallet, WalletButton, WithSigner } from "@/components/wallet";
import { explorer, fetchRaises, type RaiseView, SendError, sendWithWallet, solOf, type Stage, testDollarsOf } from "@/lib/chain";
import { amountText, duration, money, when } from "@/lib/format";
import { useChainNow, usePoll } from "@/lib/hooks";
import { noneOpen, phaseOf, raiseName, standing } from "@/lib/raises";

const MOST = 3;
/** A raise closing sooner than this is left out: a deposit might not land before it closes. */
const TOO_SOON = 60;
/** About what a first route costs in rent and fees on devnet, with room to spare. */
const SOL_NEEDED = 10_000_000n;
const ORDINAL = ["first", "second", "third"];
/** Test money tops a wallet up to this many test dollars, and no further (GRANT in /api/test-money). */
const TOP_UP = 20_000n * 10n ** BigInt(TEST_DOLLAR_DECIMALS);

export function RankRaises() {
  const wallet = useWallet();
  const { data: raises, error: raisesError, refresh: rereadRaises } = usePoll(fetchRaises, 15_000, "raises");
  const now = useChainNow();
  const [picked, setPicked] = useState<Address[]>([]);
  const [typed, setTyped] = useState("20,000");
  const [result, setResult] = useState<{ signature: string; amount: bigint; first: string }>();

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

  const open =
    raises && now !== undefined
      ? raises.filter((r) => phaseOf(r, now) === "open" && r.end - now > TOO_SOON).sort((a, b) => a.end - b.end)
      : undefined;
  /** In the order they close, which is the only order a refund can roll in. */
  const picks = open ? open.filter((r) => picked.includes(r.address)) : [];
  const amount = parseDollars(typed);

  const toggle = (r: RaiseView) =>
    setPicked((p) => (p.includes(r.address) ? p.filter((a) => a !== r.address) : p.length >= MOST ? p : [...p, r.address]));

  if (result) return <Done {...result} />;

  return (
    <div className="mt-12 grid gap-y-14">
      <section aria-labelledby="pick">
        <h2 id="pick" className="text-title">
          1. Pick up to three raises
        </h2>
        <p className="mt-3 max-w-[56ch] text-slate">
          They go in the order they close, because a refund can only roll into a raise that is still open.
        </p>
        {!open ? (
          raisesError ? (
            <Notice tone="problem" className="mt-6">
              Devnet can&rsquo;t be reached right now, so the raises can&rsquo;t be shown. The page tries again every 15
              seconds.{" "}
              <button type="button" onClick={rereadRaises} className="underline underline-offset-[0.24em]">
                Try now
              </button>
            </Notice>
          ) : (
            <Notice className="mt-6">Reading the raises from devnet…</Notice>
          )
        ) : open.length === 0 ? (
          <Notice className="mt-6">{raises && now !== undefined ? noneOpen(raises, now) : null}</Notice>
        ) : (
          <fieldset className="mt-4">
            <legend className="sr-only">Raises open now, closing soonest first</legend>
            {open.map((r) => {
              const index = picks.findIndex((p) => p.address === r.address);
              const chosen = index >= 0;
              const clash = !chosen && picks.some((p) => p.end === r.end);
              const full = !chosen && picks.length >= MOST;
              /** Another open raise closes at the same moment, so this row may need the clash note. */
              const mayClash = open.some((o) => o.address !== r.address && o.end === r.end);
              return (
                <label
                  key={r.address}
                  className={`grid grid-cols-[auto_74px_1fr] items-start gap-x-4 py-4 ${clash || full ? "cursor-not-allowed text-slate" : "cursor-pointer"}`}
                >
                  <input
                    type="checkbox"
                    checked={chosen}
                    disabled={clash || full}
                    onChange={() => toggle(r)}
                    className="mt-1 size-5 accent-ink"
                  />
                  <MiniBowl offered={r.offered} cap={r.cap} minimum={r.minimum} label="" />
                  <span>
                    <span className="flex flex-wrap items-baseline gap-x-4">
                      <span className="font-[620]">{raiseName(r)}</span>
                      <span className="tabular text-slate">
                        Closes in {duration(r.end - (now ?? 0))}, {when(r.end)}
                      </span>
                    </span>
                    <span className="mt-1 block max-w-[58ch] tabular">{standing(r, "open")}</span>
                    {/* Ticking a raise never moves the rows below it: the line for "Your first pick", and the
                        clash note where it can appear, keep their space whether they show or not. */}
                    <span className="mt-1 grid [grid-template-areas:'note']">
                      <span className={`whitespace-nowrap font-[620] [grid-area:note] ${chosen ? "" : "invisible"}`} aria-hidden={!chosen}>
                        Your {ORDINAL[chosen ? index : 1]} pick
                      </span>
                      {mayClash && (
                        <span className={`text-caption [grid-area:note] ${clash ? "" : "invisible"}`} aria-hidden={!clash}>
                          Closes at the same moment as one of your picks.
                        </span>
                      )}
                    </span>
                  </span>
                </label>
              );
            })}
            {picks.length >= MOST && <p className="mt-2 text-caption text-slate">That&rsquo;s three, the most one deposit can rank.</p>}
          </fieldset>
        )}
      </section>

      <section aria-labelledby="amount">
        <h2 id="amount" className="text-title">
          2. Choose how much
        </h2>
        {!wallet.ready ? (
          <Notice className="mt-4">Looking for a wallet…</Notice>
        ) : !wallet.account ? (
          <div className="mt-4">
            <p className="max-w-[56ch]">Connect a Solana wallet to deposit. Any wallet works on devnet with test money.</p>
            <WalletButton />
          </div>
        ) : wallet.wrongNetwork ? (
          <Notice tone="problem" className="mt-4">
            Your wallet isn&rsquo;t set up for devnet. Switch it to devnet in its settings, then reload this page.
          </Notice>
        ) : (
          <AmountField
            text={typed}
            onText={setTyped}
            amount={amount}
            funds={funds}
            first={picks[0]}
            wallet={wallet.account.address}
            onFunded={rereadFunds}
          />
        )}
      </section>

      {picks.length > 0 && amount !== null && amount > 0n && <Forecast picks={picks} amount={amount} />}

      {wallet.account && !wallet.wrongNetwork && (
        <WithSigner account={wallet.account}>
          {(signer) => (
            <Deposit
              signer={signer}
              picks={picks}
              amount={amount}
              funds={funds}
              onDone={(signature) => {
                setResult({ signature, amount: amount!, first: raiseName(picks[0]) });
                rereadFunds();
              }}
            />
          )}
        </WithSigner>
      )}
    </div>
  );
}

function AmountField({
  text,
  onText,
  amount,
  funds,
  first,
  wallet,
  onFunded,
}: {
  text: string;
  onText: (t: string) => void;
  amount: bigint | null;
  funds: { dollars: bigint; sol: bigint } | undefined;
  first: RaiseView | undefined;
  wallet: string;
  onFunded: () => void;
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
            ? canTopUp
              ? `You have ${money(funds.dollars)} in test dollars. Enter less, or get more test money.`
              : `You have ${money(funds.dollars)} in test dollars, and test money only tops a wallet up to ${money(TOP_UP)}. Enter less.`
            : first && amount < first.buyerMinimum
              ? `${raiseName(first)} takes at least ${money(first.buyerMinimum)} from one backer.`
              : undefined;
  const overMax = first && amount !== null && amount > first.buyerMaximum;
  return (
    <div className="mt-4">
      <label htmlFor="amount-input" className="block">
        Amount in test dollars
      </label>
      <div className="mt-2 flex items-center gap-2">
        <span aria-hidden="true" className="text-lead">
          $
        </span>
        <input
          id="amount-input"
          inputMode="decimal"
          autoComplete="off"
          value={text}
          onChange={(e) => onText(e.target.value)}
          aria-invalid={problem ? true : undefined}
          aria-describedby="amount-help"
          className="tabular min-h-12 w-56 rounded-[2px] bg-porcelain px-3 text-lead outline outline-1 outline-ink focus-visible:outline-2"
        />
        {funds && funds.dollars > 0n && (
          <button
            type="button"
            onClick={() => onText(amountText(funds.dollars))}
            className="ml-3 min-h-11 underline underline-offset-[0.24em] hover:decoration-2"
          >
            Use all
          </button>
        )}
      </div>
      <div id="amount-help" className="mt-3 max-w-[56ch]">
        {problem && (
          <p role="alert" className="font-[620]">
            {problem}
          </p>
        )}
        {short && canTopUp && <TestMoneyButton wallet={wallet} onDone={onFunded} />}
        {overMax && !problem && (
          <p>
            {raiseName(first)} takes at most {money(first.buyerMaximum)} from one backer. The other{" "}
            <span className="tabular text-amber-deep">{money(amount! - first.buyerMaximum)}</span> waits and joins
            your next pick.
          </p>
        )}
        <p className="text-slate">
          {funds ? (
            <>
              Your wallet has <span className="tabular text-amber-deep">{money(funds.dollars)}</span> in test dollars and{" "}
              <span className="tabular">{(Number(funds.sol) / 1e9).toFixed(3)}</span> devnet SOL for fees.
            </>
          ) : (
            "Reading your balance…"
          )}
        </p>
        {needsMoney && !(short && canTopUp) && <TestMoneyButton wallet={wallet} onDone={onFunded} />}
      </div>
    </div>
  );
}

/** What would happen if every pick closed as it stands now. The real figures depend on who else joins. */
function Forecast({ picks, amount }: { picks: RaiseView[]; amount: bigint }) {
  const run = simulate(
    amount,
    picks.map((r) => ({ cap: r.cap, minimum: r.minimum, others: r.offered })),
    true
  );
  return (
    <section aria-labelledby="forecast">
      <h2 id="forecast" className="text-title">
        3. If they all closed as they stand now
      </h2>
      <ul className="mt-4 grid max-w-[58ch] gap-y-2">
        {run.steps.map((s, i) => (
          <li key={picks[i].address} className="tabular">
            {s.deposit === 0n ? (
              <>
                {raiseName(picks[i])} would get nothing: nothing is left to roll in.
              </>
            ) : s.outcome === "failed" ? (
              <>
                {raiseName(picks[i])} would fall short of its minimum and send all{" "}
                <span className="text-amber-deep">{money(s.deposit)}</span>{" "}
                {i < run.steps.length - 1 ? `on to ${raiseName(picks[i + 1])}` : "back"}.
              </>
            ) : (
              <>
                {raiseName(picks[i])} would keep <span className="text-amber-deep">{money(s.invested)}</span>
                {s.refund > 0n && i < run.steps.length - 1 ? (
                  <>
                    {" "}
                    and send <span className="text-amber-deep">{money(s.refund)}</span> on to{" "}
                    {raiseName(picks[i + 1])}.
                  </>
                ) : (
                  "."
                )}
              </>
            )}
          </li>
        ))}
        <li className="tabular">
          <span className="text-amber-deep">{money(run.home)}</span> would come back to you.
        </li>
      </ul>
      <p className="mt-4 max-w-[56ch] text-slate">
        Other backers can still join before each raise closes, so the final figures will differ. The program works
        them out exactly when each raise closes.
      </p>
    </section>
  );
}

const STAGE_TEXT: Record<Stage, string> = {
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
  funds: { dollars: bigint; sol: bigint } | undefined;
  onDone: (signature: string) => void;
}) {
  const [stage, setStage] = useState<Stage>();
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

  async function deposit() {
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
  }

  return (
    <section aria-label="Deposit">
      <button
        type="button"
        onClick={deposit}
        disabled={Boolean(blocker) || busy}
        className="inline-flex min-h-12 items-center rounded-[2px] bg-ink px-6 text-body text-porcelain hover:bg-slate disabled:cursor-not-allowed disabled:bg-pewter disabled:text-ink"
      >
        {amount && first && !blocker ? `Deposit ${money(amount)} into ${raiseName(first)}` : "Deposit"}
      </button>
      <div className="mt-3 max-w-[56ch]">
        {busy ? (
          <Notice>{STAGE_TEXT[stage]}</Notice>
        ) : problem ? (
          <Notice tone="problem">
            {problem.text}{" "}
            {problem.signature && (
              <a href={explorer.tx(problem.signature)} className="underline underline-offset-[0.24em]">
                See it on Solana Explorer
              </a>
            )}
          </Notice>
        ) : blocker ? (
          <p className="text-slate">{blocker}</p>
        ) : (
          <p className="text-slate">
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
    <section aria-labelledby="done" className="mt-12">
      <h2 id="done" className="text-title" tabIndex={-1} ref={(el) => el?.focus()}>
        Your <span className="tabular text-amber-deep">{money(amount)}</span> is in {first}.
      </h2>
      <p className="mt-4 max-w-[56ch]">
        When {first} closes, whatever it can&rsquo;t take moves into your next pick, with no second signature from
        you. Anyone can trigger that step: the Overflow bot does it while it runs, and My picks has a button for it.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-x-9 gap-y-4">
        <a href="/route" className="inline-flex min-h-12 items-center rounded-[2px] bg-ink px-6 text-body text-porcelain hover:bg-slate">
          See my picks
        </a>
        <a href={explorer.tx(signature)} className="py-2.5 underline decoration-1 underline-offset-[0.24em] hover:decoration-2">
          See the deposit on Solana Explorer
        </a>
      </div>
    </section>
  );
}
