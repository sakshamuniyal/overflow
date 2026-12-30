"use client";
/**
 * Two raises, worked out exactly with simulate() from @overflow/math, the same
 * sums the program does. The drawing follows the sliders on springs.
 */
import { ONE_DOLLAR, simulate } from "@overflow/math";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pen, reducedMotion } from "@/lib/glass";
import { money } from "@/lib/format";
import { type Cascade, routeOf, Stage, stillStage } from "@/lib/stage";

const usd = (n: number) => BigInt(Math.round(n)) * ONE_DOLLAR;
const A = { name: "Raise A", cap: usd(100_000), minimum: usd(50_000) };
const B = { name: "Raise B", cap: usd(50_000), minimum: usd(50_000) };

/** A slider from 0 to 100 on a log scale between a and b, rounded to two figures. */
const scale = (v: number, a: number, b: number) => {
  const x = a * Math.pow(b / a, v / 100);
  const m = 10 ** Math.floor(Math.log10(x) - 1);
  return Math.round(x / m) * m;
};
const SLIDERS = [
  { label: "Your deposit", a: 500, b: 400_000, start: 55, mine: true },
  { label: "Others in Raise A", a: 20_000, b: 5_000_000, start: 70, mine: false },
  { label: "Others in Raise B", a: 10_000, b: 82_000, start: 66, mine: false },
] as const;

const DESIGN: Record<"wide" | "narrow", Cascade> = {
  wide: { W: 700, r: 140, dy: 204, home: 78, top: 58, pad: 18, dx: 1.443 },
  narrow: { W: 440, r: 84, dy: 150, home: 50, top: 34, pad: 8, dx: 1.357 },
};
/** The narrowest each drawing is shown at, so the server's labels are never too small. */
const SERVER_SCALE = { wide: 627 / 700, narrow: 265 / 440 };

function figures(at: readonly number[]) {
  const [deposit, othersA, othersB] = SLIDERS.map((s, i) => scale(at[i], s.a, s.b));
  const raises = [
    { ...A, others: usd(othersA) },
    { ...B, others: usd(othersB) },
  ];
  return {
    deposit,
    othersA,
    othersB,
    route: routeOf(usd(deposit), raises),
    today: simulate(usd(deposit), raises, false),
    flow: simulate(usd(deposit), raises, true),
  };
}

const START = SLIDERS.map((s) => s.start);
const STILL = (() => {
  const { route } = figures(START);
  return {
    wide: stillStage(new Pen("s9w").begin(SERVER_SCALE.wide), route, DESIGN.wide, false),
    narrow: stillStage(new Pen("s9n").begin(SERVER_SCALE.narrow), route, DESIGN.narrow, false),
  };
})();

export function Simulator() {
  const [at, setAt] = useState<number[]>(START);
  const f = useMemo(() => figures(at), [at]);
  const wide = useRef<SVGSVGElement>(null);
  const narrow = useRef<SVGSVGElement>(null);
  const stages = useRef<{ wide?: Stage; narrow?: Stage }>({});
  const first = useRef(true);

  useEffect(() => {
    const s = stages.current;
    if (wide.current) s.wide = new Stage(wide.current, () => DESIGN.wide, false, "sw");
    if (narrow.current) s.narrow = new Stage(narrow.current, () => DESIGN.narrow, false, "sn");
    const sizes = new ResizeObserver(() => {
      s.wide?.resize();
      s.narrow?.resize();
    });
    if (wide.current) sizes.observe(wide.current);
    if (narrow.current) sizes.observe(narrow.current);
    return () => {
      sizes.disconnect();
      s.wide?.dispose();
      s.narrow?.dispose();
    };
  }, []);

  useEffect(() => {
    const s = stages.current;
    // Only the drawing on screen moves; the other is set still, ready for a new width.
    for (const [stage, el] of [
      [s.wide, wide.current],
      [s.narrow, narrow.current],
    ] as const) {
      if (!stage || !el) continue;
      stage.set(f.route, first.current || reducedMotion() || el.getClientRects().length === 0);
    }
    first.current = false;
  }, [f]);

  const values = [f.deposit, f.othersA, f.othersB];
  return (
    <div className="sim">
      <div>
        {SLIDERS.map((s, i) => (
          <label key={s.label} className="sl">
            <span>
              {s.label}
              <b className="n">{money(usd(values[i]), { short: true })}</b>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={at[i]}
              aria-valuetext={money(usd(values[i]), { short: true })}
              onChange={(e) => setAt((old) => old.map((v, j) => (j === i ? Number(e.target.value) : v)))}
              style={{ ["--p" as string]: `${at[i]}%`, ...(s.mine ? { ["--c" as string]: "var(--color-amber)" } : {}) }}
            />
          </label>
        ))}
        <p className="say n" aria-live="polite">
          <b className="strong">{money(f.flow.invested)}</b> of your {money(usd(f.deposit), { short: true })} reaches founders. Without Overflow it would
          be {money(f.today.invested)}.
        </p>
        <p className="soft" style={{ fontSize: "var(--t0)", marginTop: "var(--s3)", maxWidth: "46ch" }}>
          A simulation, worked out to the cent the way the program does it. Amber is your money, grey is everyone else&rsquo;s.
        </p>
      </div>
      <div>
        <svg
          ref={wide}
          className="sim-art wide"
          viewBox={`0 0 ${DESIGN.wide.W} ${STILL.wide.H}`}
          role="img"
          aria-label={describe(f)}
          dangerouslySetInnerHTML={{ __html: STILL.wide.svg }}
        />
        <svg
          ref={narrow}
          className="sim-art narrow"
          viewBox={`0 0 ${DESIGN.narrow.W} ${STILL.narrow.H}`}
          role="img"
          aria-label={describe(f)}
          dangerouslySetInnerHTML={{ __html: STILL.narrow.svg }}
        />
      </div>
    </div>
  );
}

function describe(f: ReturnType<typeof figures>): string {
  const [a, b] = f.flow.steps;
  const one = a.outcome === "failed" ? "Raise A misses its goal and sends all of it on." : `Raise A keeps ${money(a.invested)} of yours and sends ${money(a.refund)} on.`;
  const two =
    b.deposit === 0n ? "Nothing reaches Raise B." : b.outcome === "failed" ? "Raise B misses its goal too." : `Raise B keeps ${money(b.invested)} of yours.`;
  return `${one} ${two} ${money(f.flow.home)} comes back to you.`;
}
