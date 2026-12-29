"use client";
/**
 * Two raises, worked out exactly with simulate() from @overflow/math, the same
 * sums the program does: once as things work today, once with Overflow.
 */
import { ONE_DOLLAR, simulate, type Result } from "@overflow/math";
import { useId, useState } from "react";
import { MiniBowl } from "./MiniBowl";
import { money } from "@/lib/format";

const usd = (n: number) => BigInt(n) * ONE_DOLLAR;
const A = { cap: usd(100_000), minimum: usd(50_000) };
const B = { cap: usd(50_000), minimum: usd(50_000) };
const DEPOSITS = [1_000, 2_000, 5_000, 10_000, 20_000, 30_000, 50_000, 100_000];
const OTHERS_A = [0, 10_000, 20_000, 30_000, 50_000, 75_000, 100_000, 150_000, 200_000, 300_000, 500_000, 750_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 5_000_000, 7_900_000];
const PRESETS = [
  { name: "Popular raise", at: [4, 12, 40_000] },
  { name: "The $7.9M raise", at: [4, 17, 40_000] },
  { name: "First pick fails", at: [4, 2, 40_000] },
] as const;

export function Simulator() {
  const [at, setAt] = useState<[number, number, number]>([4, 12, 40_000]);
  const deposit = usd(DEPOSITS[at[0]]);
  const othersA = usd(OTHERS_A[at[1]]);
  const othersB = usd(at[2]);
  const raises = [
    { ...A, others: othersA },
    { ...B, others: othersB },
  ];
  const today = simulate(deposit, raises, false);
  const flow = simulate(deposit, raises, true);

  return (
    <div>
      <div role="group" aria-label="Examples" className="flex flex-wrap gap-x-8 gap-y-2">
        {PRESETS.map((p) => {
          const on = p.at.join() === at.join();
          return (
            <button
              key={p.name}
              type="button"
              aria-pressed={on}
              onClick={() => setAt([...p.at])}
              className={`min-h-11 py-2 underline-offset-[0.24em] ${on ? "font-[620] underline decoration-2" : "underline decoration-1 hover:decoration-2"}`}
            >
              {p.name}
            </button>
          );
        })}
      </div>

      <div className="mt-8 grid max-w-[40rem] gap-y-5">
        <Slider label="Your deposit" value={money(deposit, { short: true })} max={DEPOSITS.length - 1} at={at[0]} onAt={(v) => setAt([v, at[1], at[2]])} />
        <Slider
          label="Others in Raise A"
          value={money(othersA, { short: true })}
          max={OTHERS_A.length - 1}
          at={at[1]}
          onAt={(v) => setAt([at[0], v, at[2]])}
        />
        <Slider
          label="Others in Raise B"
          value={money(othersB, { short: true })}
          max={60}
          at={at[2] / 1_000}
          onAt={(v) => setAt([at[0], at[1], v * 1_000])}
        />
      </div>

      <div className="mt-12 grid gap-x-12 gap-y-12 md:grid-cols-2" aria-live="polite">
        <Outcome title="Today" run={today} rolled={false} />
        <Outcome title="With Overflow" run={flow} rolled />
      </div>
      <p className="mt-8 max-w-[58ch] text-caption text-slate">
        A simulation, worked out to the cent the way the program does it. Amber is your money, grey is everyone
        else&rsquo;s.
      </p>
    </div>
  );
}

function Slider({ label, value, max, at, onAt }: { label: string; value: string; max: number; at: number; onAt: (v: number) => void }) {
  const id = useId();
  return (
    <div className="grid gap-y-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="tabular font-[620]">
          {value}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={max}
        step={1}
        value={at}
        aria-valuetext={value}
        onChange={(e) => onAt(Number(e.target.value))}
        className="h-11 w-full accent-ink"
      />
    </div>
  );
}

function Outcome({ title, run, rolled }: { title: string; run: Result; rolled: boolean }) {
  const [a, b] = run.steps;
  return (
    <section aria-label={title}>
      <h3 className="text-title">{title}</h3>
      <ul className="mt-5 grid gap-y-5">
        <li className="grid grid-cols-[96px_1fr] items-start gap-x-5">
          <MiniBowl offered={a.total} cap={a.raise.cap} minimum={a.raise.minimum} yours={a.deposit} label="" className="h-[54px] w-[96px]" />
          <p className="tabular">
            {a.outcome === "failed" ? (
              <>Raise A falls short of its minimum and keeps nothing.</>
            ) : (
              <>
                Raise A keeps <span className="text-amber-deep">{money(a.invested)}</span> of yours.
              </>
            )}{" "}
            {a.refund > 0n &&
              (rolled ? (
                <>
                  <span className="text-amber-deep">{money(a.refund)}</span> rolls into Raise B.
                </>
              ) : (
                <>
                  <span className="text-amber-deep">{money(a.refund)}</span> goes back to your wallet.
                </>
              ))}
          </p>
        </li>
        <li className="grid grid-cols-[96px_1fr] items-start gap-x-5">
          <MiniBowl offered={b.total} cap={b.raise.cap} minimum={b.raise.minimum} yours={b.deposit} label="" className="h-[54px] w-[96px]" />
          <p className="tabular">
            {b.deposit === 0n ? (
              b.outcome === "failed" ? (
                <>Raise B closes short of its minimum, so it fails.</>
              ) : (
                <>Raise B goes ahead without you.</>
              )
            ) : b.outcome === "failed" ? (
              <>
                Raise B still falls short, so all <span className="text-amber-deep">{money(b.deposit)}</span> comes back.
              </>
            ) : (
              <>
                Raise B {b.total - b.deposit < b.raise.minimum ? "reaches its minimum and " : ""}keeps{" "}
                <span className="text-amber-deep">{money(b.invested)}</span> of yours.
              </>
            )}
          </p>
        </li>
      </ul>
      <p className="mt-6 tabular">
        You put <span className="text-amber-deep">{money(run.invested)}</span> to work, and{" "}
        <span className="text-amber-deep">{money(run.home)}</span> comes back to you.
      </p>
    </section>
  );
}
