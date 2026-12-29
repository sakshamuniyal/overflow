"use client";

/**
 * The signature movement: money pouring from raise to raise.
 *
 * Levels, streams and figures all come from momentAt() in lib/pour.ts, which
 * takes its amounts from @overflow/math. The server renders the settled
 * state, so the page reads the same without JavaScript or with reduced
 * motion. With motion, one loop writes the SVG paths directly (no React
 * render per frame) and stops when the liquid is calm or off screen.
 */
import { useEffect, useRef, useState } from "react";
import {
  BOWLS,
  DURATION,
  FALL,
  GROUND,
  LABELS,
  SETTLED,
  STEPS,
  STREAMS,
  VIEW,
  aOverCap,
  dollars,
  momentAt,
  type Moment,
  type Stream,
} from "@/lib/pour";
import { interfacePath, layerPath, surfaceY, wallPath, type Bowl } from "@/lib/vessel";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const whole = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

/** Units of pool length per dollar that comes home. A full deposit would be 160. */
const POOL_PER_DOLLAR = 160 / dollars.deposit;
const DOME = 2.6;
const NODES = 33;

type Figure = "keptA" | "rolled" | "keptB" | "home";

interface Paths {
  others: [string, string];
  yours: [string, string];
  seams: [string, string];
  streams: [string, string, string];
  pool: string;
}

/** The still picture of a moment, with flat surfaces and any stream in mid-pour at time `t`. */
function still(m: Moment, t = Infinity): Paths {
  const bowls = [0, 1] as const;
  const domes = [aOverCap(Infinity) ? DOME : 0, m.others[1] + m.yours[1] >= 0.999 ? DOME * 0.6 : 0];
  return {
    others: bowls.map((i) =>
      layerPath(BOWLS[i], 0, m.others[i], undefined, m.yours[i] > 1e-4 ? 0 : domes[i]),
    ) as [string, string],
    yours: bowls.map((i) =>
      layerPath(BOWLS[i], m.others[i], m.others[i] + m.yours[i], undefined, domes[i]),
    ) as [string, string],
    seams: bowls.map((i) => (m.yours[i] > 1e-4 ? interfacePath(BOWLS[i], m.others[i]) : "")) as [
      string,
      string,
    ],
    streams: STREAMS.map((s) =>
      Number.isFinite(t)
        ? streamPath(s, t, s.into === "ground" ? GROUND : surfaceY(BOWLS[s.into], Math.min(m.others[s.into] + m.yours[s.into], 1)), 0)
        : "",
    ) as [string, string, string],
    pool: poolPath(m.figures.home),
  };
}

function poolPath(home: number): string {
  const length = home * POOL_PER_DOLLAR;
  if (length < 0.5) return "";
  const x = STREAMS[2].x;
  const h = 3.4;
  return `M${x - length / 2} ${GROUND}h${length}a${h / 2} ${h / 2} 0 0 1 0 ${h}h${-length}a${h / 2} ${h / 2} 0 0 1 0 ${-h}Z`;
}

/** A falling stream between its tail and its head, thinning as it speeds up. */
function streamPath(s: Stream, t: number, landing: number, wobble: number): string {
  if (t < s.start) return "";
  const { g, v0 } = FALL;
  const fallen = (dt: number) => v0 * dt + 0.5 * g * dt * dt;
  const head = Math.min(s.from + fallen(t - s.start), landing + 3);
  const tail = t > s.end ? Math.min(s.from + fallen(t - s.end), landing + 3) : s.from;
  if (tail >= landing || head - tail < 0.5) return "";
  const widthAt = (y: number) =>
    s.width * Math.sqrt(v0 / Math.sqrt(v0 * v0 + 2 * g * Math.max(y - s.from, 0)));
  const xAt = (y: number) => s.x + wobble * Math.sin(y * 0.045 + t * 7) * ((y - s.from) / 220);

  const steps = Math.max(Math.ceil((head - tail) / 9), 2);
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const y = tail + ((head - tail) * i) / steps;
    const w = widthAt(y) / 2;
    left.push(`${(xAt(y) - w).toFixed(2)} ${y.toFixed(2)}`);
    right.push(`${(xAt(y) + w).toFixed(2)} ${y.toFixed(2)}`);
  }
  const wHead = widthAt(head) / 2;
  const wTail = widthAt(tail) / 2;
  const landed = head >= landing;
  const headCap = landed ? "" : `A${wHead.toFixed(2)} ${wHead.toFixed(2)} 0 0 0 `;
  const tailCap = tail > s.from ? `A${wTail.toFixed(2)} ${wTail.toFixed(2)} 0 0 0 ` : "";
  return (
    `M${left[0]}L${left.join("L")}` +
    (headCap ? `${headCap}${right[steps]}` : `L${right[steps]}`) +
    `L${right.reverse().join("L")}` +
    (tailCap ? `${tailCap}${left[0]}` : "") +
    "Z"
  );
}

/** One liquid surface: a string of points pinned at the walls. */
class Surface {
  h = new Float64Array(NODES);
  v = new Float64Array(NODES);

  push(u: number, amount: number) {
    const j = Math.min(Math.max(Math.round(u * (NODES - 1)), 1), NODES - 2);
    this.v[j] += amount;
    this.v[j - 1] += amount * 0.5;
    this.v[j + 1] += amount * 0.5;
  }

  step(dt: number) {
    const du = 1 / (NODES - 1);
    const c2 = (0.9 * 0.9) / (du * du);
    for (let i = 1; i < NODES - 1; i++) {
      const a = c2 * (this.h[i - 1] - 2 * this.h[i] + this.h[i + 1]) - 2.4 * this.v[i] - 18 * this.h[i];
      this.v[i] += a * dt;
    }
    for (let i = 1; i < NODES - 1; i++) this.h[i] += this.v[i] * dt;
  }

  get calm() {
    let e = 0;
    for (let i = 0; i < NODES; i++) e = Math.max(e, Math.abs(this.h[i]), Math.abs(this.v[i]) * 0.05);
    return e < 0.02;
  }
}

/** A level that follows its target with a little inertia, so liquid settles rather than snaps. */
class Level {
  constructor(
    public x = 0,
    public v = 0,
  ) {}
  step(target: number, dt: number) {
    const w = 11;
    const zeta = 0.62;
    this.v += (w * w * (target - this.x) - 2 * zeta * w * this.v) * dt;
    this.x += this.v * dt;
  }
  get calm() {
    return Math.abs(this.v) < 1e-4;
  }
}

function surfaceU(bowl: Bowl, level: number, x: number): number {
  const r = bowl.r - bowl.gap;
  const d = surfaceY(bowl, level) - bowl.rim;
  const w = Math.sqrt(Math.max(r * r - d * d, 1));
  return (x - (bowl.cx - w)) / (2 * w);
}

export function Pour({ explorer }: { explorer: string }) {
  const root = useRef<HTMLElement>(null);
  const others = [useRef<SVGPathElement>(null), useRef<SVGPathElement>(null)];
  const yours = [useRef<SVGPathElement>(null), useRef<SVGPathElement>(null)];
  const seams = [useRef<SVGPathElement>(null), useRef<SVGPathElement>(null)];
  const streams = [useRef<SVGPathElement>(null), useRef<SVGPathElement>(null), useRef<SVGPathElement>(null)];
  const pool = useRef<SVGPathElement>(null);
  const figures = {
    keptA: useRef<HTMLSpanElement>(null),
    rolled: useRef<HTMLSpanElement>(null),
    keptB: useRef<HTMLSpanElement>(null),
    home: useRef<HTMLSpanElement>(null),
  } satisfies Record<Figure, unknown>;
  const statusB = useRef<HTMLSpanElement>(null);

  const [motion, setMotion] = useState<"unknown" | "full" | "reduced">("unknown");
  const [step, setStep] = useState(STEPS.length - 1);
  const [run, setRun] = useState(0);
  const [active, setActive] = useState<null | 0 | 1 | 2>(null);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setMotion(query.matches ? "reduced" : "full");
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  // Draw a still moment: the settled state, or a step when motion is reduced.
  const draw = (m: Moment, paths: Paths) => {
    for (const i of [0, 1] as const) {
      others[i].current?.setAttribute("d", paths.others[i]);
      yours[i].current?.setAttribute("d", paths.yours[i]);
      seams[i].current?.setAttribute("d", paths.seams[i]);
    }
    streams.forEach((s, i) => s.current?.setAttribute("d", paths.streams[i]));
    pool.current?.setAttribute("d", paths.pool);
    writeFigures(m);
  };

  const shown = useRef<Record<string, string>>({});
  const writeFigures = (m: Moment) => {
    const values: Record<Figure, number> = {
      keptA: m.figures.keptA,
      rolled: m.figures.rolled,
      keptB: m.figures.keptB,
      home: m.figures.home,
    };
    for (const key of Object.keys(values) as Figure[]) {
      const text = money.format(values[key]);
      if (shown.current[key] !== text) {
        shown.current[key] = text;
        const el = figures[key].current;
        if (el) el.textContent = text;
      }
    }
    const status = m.bReached ? `Reached its ${whole.format(dollars.minimumB)} minimum` : `${whole.format(dollars.othersB)} of the ${whole.format(dollars.minimumB)} it needs`;
    if (shown.current.status !== status && statusB.current) {
      shown.current.status = status;
      statusB.current.textContent = status;
    }
  };

  // Reduced motion: show the chosen step, still.
  useEffect(() => {
    if (motion !== "reduced") return;
    const m = momentAt(STEPS[step]);
    draw(m, still(m, STEPS[step]));
    root.current?.setAttribute("data-live", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion, step]);

  // Full motion: pour once when the hero is in view; pause when it is not.
  useEffect(() => {
    if (motion !== "full") return;
    const el = root.current;
    if (!el) return;

    const surfaces = [new Surface(), new Surface()];
    const totals = [new Level(), new Level()];
    const bounds = [new Level(), new Level()];
    const landed = [false, false, false];
    let t = 0;
    let last = 0;
    let frame = 0;
    let visible = false;
    let done = false;

    draw(momentAt(0), still(momentAt(0)));
    el.setAttribute("data-live", "");

    const tick = (now: number) => {
      // The pour keeps to real time even when frames are slow; only a long
      // gap (a tab in the background) is cut short. The physics takes small
      // fixed steps, so it behaves the same at 20 or 120 frames a second.
      const dt = Math.min((now - (last || now)) / 1000, 0.1);
      last = now;
      t += dt;
      const m = momentAt(t);
      const sub = Math.max(Math.ceil(dt * 240), 1);

      // Levels follow the money, with a little inertia.
      for (let k = 0; k < sub; k++) {
        for (const i of [0, 1] as const) {
          totals[i].step(m.others[i] + m.yours[i], dt / sub);
          bounds[i].step(m.others[i], dt / sub);
        }
      }

      // Streams push the surfaces they land on.
      const landings = STREAMS.map((s) => {
        if (s.into === "ground") return GROUND;
        const bowl = BOWLS[s.into];
        const dome = s.into === 0 && aOverCap(t) ? DOME : 0;
        return surfaceY(bowl, Math.min(totals[s.into].x, 1)) - dome;
      });
      STREAMS.forEach((s, i) => {
        if (s.into === "ground") return;
        const { g, v0 } = FALL;
        const since = t - s.start;
        const head = s.from + v0 * since + 0.5 * g * since * since;
        const flowing = since > 0 && head >= landings[i] && t < s.end + 0.25;
        if (!flowing) return;
        const surface = surfaces[s.into];
        const u = surfaceU(BOWLS[s.into], Math.min(totals[s.into].x, 1), s.x);
        const strength = s.width / 15;
        if (!landed[i]) {
          landed[i] = true;
          surface.push(u, 120 * strength);
        }
        surface.push(u, 260 * strength * (0.4 + Math.random() * 1.2) * dt);
      });
      for (let k = 0; k < sub; k++) surfaces.forEach((s) => s.step(dt / sub));

      // Draw.
      for (const i of [0, 1] as const) {
        const total = totals[i].x;
        const bound = Math.min(bounds[i].x, total);
        const full = total >= 0.995;
        const dome = i === 0 ? (aOverCap(t) ? DOME : 0) : full ? DOME * 0.6 : 0;
        const hasYours = total - bound > 1e-4;
        const top = Math.min(total, 1);
        others[i].current?.setAttribute(
          "d",
          layerPath(BOWLS[i], 0, Math.min(bound, top), hasYours ? undefined : surfaces[i].h, hasYours ? 0 : dome),
        );
        yours[i].current?.setAttribute("d", hasYours ? layerPath(BOWLS[i], bound, top, surfaces[i].h, dome) : "");
        seams[i].current?.setAttribute("d", hasYours ? interfacePath(BOWLS[i], bound) : "");
      }
      STREAMS.forEach((s, i) => {
        streams[i].current?.setAttribute("d", streamPath(s, t, landings[i], s.width > 6 ? 0.6 : 0.25));
      });
      pool.current?.setAttribute("d", poolPath(m.figures.home));
      writeFigures(m);

      const calm =
        t > DURATION + 0.6 &&
        surfaces.every((s) => s.calm) &&
        totals.every((l) => l.calm) &&
        bounds.every((l) => l.calm);
      if (calm) {
        done = true;
        draw(SETTLED, still(SETTLED));
        return;
      }
      if (visible) frame = requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !done) {
          last = 0;
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(tick);
        } else {
          cancelAnimationFrame(frame);
        }
      },
      { threshold: 0.35 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion, run]);

  const settled = still(SETTLED);
  const replay = () => {
    if (motion === "reduced") setStep((s) => (s + 1) % STEPS.length);
    else setRun((r) => r + 1);
  };
  const stepNames = [
    "Everyone else's money is in",
    "Your $20,000 goes into Raise A",
    "Its overflow fills Raise B",
    "What is left comes home",
  ];

  return (
    <figure
      ref={root}
      data-pour=""
      data-active={active ?? undefined}
      className="pour @container relative grid gap-y-8"
    >
      <svg
        viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
        preserveAspectRatio="xMinYMin slice"
        className="block aspect-[392/520] h-auto w-full max-w-md overflow-hidden @min-[32rem]:aspect-[560/520] @min-[32rem]:max-w-none"
        role="img"
        aria-label={`Your ${money.format(dollars.deposit)} goes into Raise A, which is ten times over its cap and keeps ${money.format(dollars.keptA)}. The other ${money.format(dollars.rolled)} rolls into Raise B, which reaches its minimum and keeps ${money.format(dollars.keptB)}. ${money.format(dollars.home)} comes back to you.`}
      >
        <path ref={streams[0]} className="fill-amber" d={settled.streams[0]} />
        {BOWLS.map((bowl, i) => (
          <g key={i} className="bowl" data-bowl={i} onMouseEnter={() => setActive(i as 0 | 1)} onMouseLeave={() => setActive(null)}>
            <path d={wallPath(bowl)} className="wall fill-none stroke-ink" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
            <path ref={others[i]} className="liquid fill-pewter" d={settled.others[i]} />
            <path ref={yours[i]} className="liquid fill-amber" d={settled.yours[i]} />
            <path ref={seams[i]} className="liquid fill-none stroke-porcelain" strokeWidth={1.25} vectorEffect="non-scaling-stroke" d={settled.seams[i]} />
            {i === 0 && <path ref={streams[1]} className="fill-amber" d={settled.streams[1]} />}
          </g>
        ))}
        <path ref={streams[2]} className="fill-amber" d={settled.streams[2]} />
        <path ref={pool} className="liquid fill-amber" d={settled.pool} />
      </svg>

      <div className="flex flex-col gap-7 text-caption @min-[32rem]:contents" aria-hidden="true">
        <Figure
          at={LABELS.a}
          name="Raise A"
          lit={active === 0}
          onHover={(on) => setActive(on ? 0 : null)}
        >
          <span className="block text-slate">
            {whole.format(dollars.othersA)} from others for a {whole.format(dollars.capA)} cap
          </span>
          <span className="block">
            Keeps <Live ref={figures.keptA} value={SETTLED.figures.keptA} /> of your {whole.format(dollars.deposit)}
          </span>
          <span className="block">
            <Live ref={figures.rolled} value={SETTLED.figures.rolled} /> rolls on
          </span>
        </Figure>
        <Figure
          at={LABELS.b}
          name="Raise B"
          lit={active === 1}
          onHover={(on) => setActive(on ? 1 : null)}
        >
          <span ref={statusB} className="live block text-slate">
            Reached its {whole.format(dollars.minimumB)} minimum
          </span>
          <span className="block">
            Keeps <Live ref={figures.keptB} value={SETTLED.figures.keptB} /> of yours
          </span>
        </Figure>
        <Figure at={LABELS.home} name="Back to you" lit={active === 2} onHover={(on) => setActive(on ? 2 : null)}>
          <span className="block">
            <Live ref={figures.home} value={SETTLED.figures.home} />
          </span>
        </Figure>
      </div>

      <figcaption className="flex flex-wrap items-baseline gap-x-6 gap-y-2 text-caption text-slate">
        <span>
          A test run on devnet, 29 Dec 2026, with test money.{" "}
          <a href={explorer} className="text-ink underline decoration-1 underline-offset-[0.24em] hover:decoration-2">
            See the roll on the explorer
          </a>
        </span>
        <button
          type="button"
          onClick={replay}
          className="min-h-11 cursor-pointer text-ink underline decoration-1 underline-offset-[0.24em] hover:decoration-2"
        >
          {motion === "reduced" ? `Show each step (${step + 1} of ${STEPS.length})` : "Play again"}
        </button>
        {motion === "reduced" && <span aria-live="polite">{stepNames[step]}</span>}
      </figcaption>
    </figure>
  );
}

function Figure({
  at,
  name,
  lit,
  onHover,
  children,
}: {
  at: { x: number; y: number };
  name: string;
  lit: boolean;
  onHover: (on: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="figure text-caption transition-opacity duration-200 @min-[32rem]:absolute @min-[32rem]:right-0 @min-[32rem]:top-(--y) @min-[32rem]:left-(--x)"
      style={{ "--x": `${(at.x / VIEW.width) * 100}%`, "--y": `${(at.y / VIEW.width) * 100}cqw` } as React.CSSProperties}
      data-lit={lit || undefined}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      <span className="block text-body text-ink">{name}</span>
      {children}
    </div>
  );
}

function Live({ value, ref }: { value: number; ref: React.Ref<HTMLSpanElement> }) {
  return (
    <span ref={ref} className="live tabular text-amber-deep">
      {money.format(value)}
    </span>
  );
}
