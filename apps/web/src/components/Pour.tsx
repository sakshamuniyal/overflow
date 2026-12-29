"use client";

/**
 * The signature movement: money pouring from raise to raise.
 *
 * Levels, streams and figures all come from a layout's momentAt() in
 * lib/pour.ts, which takes its amounts from @overflow/math. There are two
 * drawings, for a narrow and a wide space, and CSS shows one of them. The
 * server renders both settled, so the page reads the same without JavaScript
 * or with reduced motion. With motion, one loop writes the shown drawing's SVG
 * paths directly (no React render per frame) and stops when the liquid is
 * calm or off screen.
 */
import { useEffect, useRef, useState, type RefObject } from "react";
import { FALL, NARROW, WIDE, aOverCap, dollars, type Layout, type Moment, type Point, type Stream } from "@/lib/pour";
import { depthOf, halfWidthAt, interfacePath, layerPath, surfaceY, wallPath, type Vessel } from "@/lib/vessel";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const whole = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const LAYOUTS = [NARROW, WIDE] as const;
type Which = 0 | 1;
const DOME = 2.6;
const NODES = 33;

type Figure = "keptA" | "rolled" | "keptB" | "home";
type Three<T> = [T, T, T];
type PathRef = RefObject<SVGPathElement | null>;

interface Paths {
  others: [string, string];
  yours: Three<string>;
  seams: [string, string];
  streams: Three<string>;
  trails: Three<string>;
}

const f = (v: number) => (Math.round(v * 100) / 100).toString();
const fallen = (dt: number) => FALL.v0 * dt + 0.5 * FALL.g * dt * dt;

/** Raise A domes over its rim once others' money is in; Raise B once it is full. */
const domesAt = (t: number, levelB: number): [number, number] => [
  aOverCap(t) ? DOME : 0,
  levelB >= 0.995 ? DOME * 0.6 : 0,
];

/** Where each stream meets the liquid it falls into. */
function landingsOf(L: Layout, levels: Three<number>, domes: [number, number]): Three<number> {
  const [a, b, d] = L.vessels;
  return [
    surfaceY(a, Math.min(levels[0], 1)) - domes[0],
    surfaceY(b, Math.min(levels[1], 1)) - domes[1],
    surfaceY(d, Math.max(levels[2], 0)),
  ];
}

/** The still picture of a moment, with flat surfaces, and any stream in mid-pour at time `t`. */
function still(L: Layout, m: Moment, t: number): Paths {
  const [a, b, d] = L.vessels;
  const levels: Three<number> = [m.others[0] + m.yours[0], m.others[1] + m.yours[1], m.yours[2]];
  const domes = domesAt(t, levels[1]);
  const landings = landingsOf(L, levels, domes);
  const layer = (v: Vessel, i: 0 | 1) => [
    layerPath(v, 0, m.others[i], undefined, m.yours[i] > 1e-4 ? 0 : domes[i]),
    layerPath(v, m.others[i], levels[i], undefined, domes[i]),
    m.yours[i] > 1e-4 ? interfacePath(v, m.others[i]) : "",
  ];
  const [othersA, yoursA, seamA] = layer(a, 0);
  const [othersB, yoursB, seamB] = layer(b, 1);
  return {
    others: [othersA, othersB],
    yours: [yoursA, yoursB, layerPath(d, 0, levels[2])],
    seams: [seamA, seamB],
    streams: L.streams.map((s, i) => streamPath(s, t, landings[i], 0)) as Three<string>,
    trails: L.streams.map((s, i) => trailPath(s, t, landings[i])) as Three<string>,
  };
}

/**
 * A falling stream between its tail and its head, thinning as it speeds up.
 * An overflow starts as a thin sheet that leaves the liquid's surface, arches
 * over the top of the wall without touching it, and falls outside it.
 */
function streamPath(s: Stream, t: number, landing: number, wobble: number): string {
  if (t < s.start) return "";
  const { g, v0 } = FALL;
  const head = Math.min(s.from + fallen(t - s.start), landing + 3);
  const detached = t > s.end;
  const tail = detached ? Math.min(s.from + fallen(t - s.end), landing + 3) : s.from;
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
    left.push(`${f(xAt(y) - w)} ${f(y)}`);
    right.push(`${f(xAt(y) + w)} ${f(y)}`);
  }
  const wHead = f(widthAt(head) / 2);
  const wTail = f(widthAt(tail) / 2);
  const headCap = head >= landing ? `L${right[steps]}` : `A${wHead} ${wHead} 0 0 0 ${right[steps]}`;
  let top = "";
  if (!detached && s.lip) top = lipPath(s);
  else if (tail > s.from) top = `A${wTail} ${wTail} 0 0 0 ${left[0]}`;
  return `M${left.join("L")}${headCap}L${right.reverse().join("L")}${top}Z`;
}

/** From the top of the stream's right edge, back over the wall to its left edge. */
function lipPath(s: Stream): string {
  const { x: wx, y: rim, clear, sheet } = s.lip!;
  const crest = rim - clear - sheet;
  const xr = s.x + s.width / 2;
  const corner = Math.max(xr - Math.min(clear + sheet, s.width), wx + 1);
  return (
    `Q${f(xr)} ${f(crest)} ${f(corner)} ${f(crest)}` +
    `L${f(wx + 1)} ${f(crest)}` +
    `C${f(wx - 3)} ${f(crest)} ${f(wx - 6)} ${f(rim - 1)} ${f(wx - 7)} ${f(rim + 0.8)}` +
    `L${f(wx - clear)} ${f(rim + 0.8)}L${f(wx - clear)} ${f(rim)}` +
    `A${f(clear)} ${f(clear)} 0 0 1 ${f(wx + clear)} ${f(rim)}`
  );
}

/**
 * The thin line a stream leaves along its path once it has passed. It grows
 * behind the falling tail, and ends under the liquid it fell into.
 */
function trailPath(s: Stream, t: number, landing: number): string {
  if (t <= s.end) return "";
  const tail = Math.min(s.from + fallen(t - s.end), landing + 2);
  if (s.lip) {
    const { x: wx, y: rim, clear, sheet } = s.lip;
    const top = rim - clear - sheet / 2;
    const bend = top + (s.x - wx - 1);
    return (
      `M${f(wx - 7)} ${f(rim + 0.5)}C${f(wx - 4)} ${f(top)} ${f(wx - 1.5)} ${f(top)} ${f(wx + 1)} ${f(top)}` +
      `Q${f(s.x)} ${f(top)} ${f(s.x)} ${f(bend)}V${f(Math.max(tail, bend))}`
    );
  }
  const from = Math.max(s.from, 0);
  return tail > from ? `M${f(s.x)} ${f(from)}V${f(tail)}` : "";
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

/** A level that follows its target on a damped spring, so liquid settles rather than snaps. */
class Level {
  x = 0;
  v = 0;
  step(target: number, dt: number) {
    const w = 11;
    const zeta = 0.62;
    this.v += (w * w * (target - this.x) - 2 * zeta * w * this.v) * dt;
    this.x += this.v * dt;
  }
  calm(target: number) {
    return Math.abs(this.v) < 1e-4 && Math.abs(this.x - target) < 1e-4;
  }
}

function surfaceU(v: Vessel, level: number, x: number): number {
  const w = Math.max(halfWidthAt(v, depthOf(v, level)), 1);
  return (x - (v.cx - w)) / (2 * w);
}

interface Refs {
  svg: RefObject<SVGSVGElement | null>;
  others: [PathRef, PathRef];
  yours: Three<PathRef>;
  seams: [PathRef, PathRef];
  streams: Three<PathRef>;
  trails: Three<PathRef>;
}

function useDrawingRefs(): Refs {
  return {
    svg: useRef<SVGSVGElement>(null),
    others: [useRef<SVGPathElement>(null), useRef<SVGPathElement>(null)],
    yours: [useRef<SVGPathElement>(null), useRef<SVGPathElement>(null), useRef<SVGPathElement>(null)],
    seams: [useRef<SVGPathElement>(null), useRef<SVGPathElement>(null)],
    streams: [useRef<SVGPathElement>(null), useRef<SVGPathElement>(null), useRef<SVGPathElement>(null)],
    trails: [useRef<SVGPathElement>(null), useRef<SVGPathElement>(null), useRef<SVGPathElement>(null)],
  };
}

function apply(refs: Refs, p: Paths) {
  const set = (list: PathRef[], values: string[]) => list.forEach((r, i) => r.current?.setAttribute("d", values[i]));
  set(refs.others, p.others);
  set(refs.yours, p.yours);
  set(refs.seams, p.seams);
  set(refs.streams, p.streams);
  set(refs.trails, p.trails);
}

const SETTLED = LAYOUTS.map((L) => still(L, L.settled, Infinity));

export function Pour({ explorer }: { explorer: string }) {
  const root = useRef<HTMLElement>(null);
  const drawings = [useDrawingRefs(), useDrawingRefs()] as const;
  const figures = {
    keptA: useRef<HTMLSpanElement>(null),
    rolled: useRef<HTMLSpanElement>(null),
    keptB: useRef<HTMLSpanElement>(null),
    home: useRef<HTMLSpanElement>(null),
  } satisfies Record<Figure, unknown>;
  const statusB = useRef<HTMLSpanElement>(null);

  const [motion, setMotion] = useState<"unknown" | "full" | "reduced">("unknown");
  const [step, setStep] = useState(NARROW.steps.length - 1);
  const [run, setRun] = useState(0);
  const [active, setActive] = useState<null | 0 | 1 | 2>(null);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setMotion(query.matches ? "reduced" : "full");
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  /** Which drawing CSS is showing: the wide one from 32rem. */
  const shownLayout = (): Which => {
    const svg = drawings[1].svg.current;
    return svg && svg.getBoundingClientRect().width > 0 ? 1 : 0;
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
    const reached = m.bReached ? "yes" : "no";
    if (shown.current.reached !== reached) {
      shown.current.reached = reached;
      statusB.current?.toggleAttribute("data-reached", m.bReached);
    }
  };

  // Reduced motion: show the chosen step, still, in both drawings.
  useEffect(() => {
    if (motion !== "reduced") return;
    LAYOUTS.forEach((L, k) => apply(drawings[k], still(L, L.momentAt(L.steps[step]), L.steps[step])));
    const L = LAYOUTS[shownLayout()];
    writeFigures(L.momentAt(L.steps[step]));
    root.current?.setAttribute("data-live", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion, step]);

  // Full motion: pour once when the hero is in view; pause when it is not.
  useEffect(() => {
    if (motion !== "full") return;
    const el = root.current;
    if (!el) return;

    // Only the drawing on screen pours; the other one waits, settled.
    const k = shownLayout();
    const L = LAYOUTS[k];
    const refs = drawings[k];
    apply(drawings[k === 1 ? 0 : 1], SETTLED[k === 1 ? 0 : 1]);
    const [a, b, d] = L.vessels;
    /** Ripples are sized to the bowls, so both drawings move alike. */
    const scale = a.r / WIDE.vessels[0].r;

    const surfaces = [new Surface(), new Surface(), new Surface()];
    const totals = [new Level(), new Level(), new Level()];
    const bounds = [new Level(), new Level()];
    const landed = [false, false, false];
    const dishWave = new Float64Array(NODES);
    let t = 0;
    let last = 0;
    let frame = 0;
    let visible = false;
    let done = false;

    apply(refs, still(L, L.momentAt(0), 0));
    writeFigures(L.momentAt(0));
    el.setAttribute("data-live", "");

    const tick = (now: number) => {
      // The pour keeps to real time even when frames are slow; only a long
      // gap (a tab in the background) is cut short. The physics takes small
      // fixed steps, so it behaves the same at 20 or 120 frames a second.
      const dt = Math.min((now - (last || now)) / 1000, 0.1);
      last = now;
      t += dt;
      const m = L.momentAt(t);
      const target: Three<number> = [m.others[0] + m.yours[0], m.others[1] + m.yours[1], m.yours[2]];
      const sub = Math.max(Math.ceil(dt * 240), 1);

      // Levels follow the money on a damped spring.
      for (let s = 0; s < sub; s++) {
        totals.forEach((l, i) => l.step(target[i], dt / sub));
        bounds.forEach((l, i) => l.step(m.others[i], dt / sub));
      }
      const levels: Three<number> = [totals[0].x, totals[1].x, Math.max(totals[2].x, 0)];
      const domes = domesAt(t, levels[1]);
      const landings = landingsOf(L, levels, domes);

      // Streams push the surfaces they land on.
      L.streams.forEach((s, i) => {
        const since = t - s.start;
        const flowing = since > 0 && s.from + fallen(since) >= landings[i] && t < s.end + 0.25;
        if (!flowing) return;
        const surface = surfaces[s.into];
        const u = surfaceU(L.vessels[s.into], Math.min(levels[s.into], 1), s.x);
        const strength = (s.width / L.streams[0].width) * scale;
        if (!landed[i]) {
          landed[i] = true;
          surface.push(u, 120 * strength);
        }
        surface.push(u, 260 * strength * (0.4 + Math.random() * 1.2) * dt);
      });
      for (let s = 0; s < sub; s++) surfaces.forEach((surface) => surface.step(dt / sub));

      // Draw.
      ([a, b] as const).forEach((bowl, i) => {
        const total = levels[i];
        const bound = Math.min(bounds[i].x, total);
        const hasYours = total - bound > 1e-4;
        const top = Math.min(total, 1);
        const wave = surfaces[i].h;
        refs.others[i].current?.setAttribute(
          "d",
          layerPath(bowl, 0, Math.min(bound, top), hasYours ? undefined : wave, hasYours ? 0 : domes[i]),
        );
        refs.yours[i].current?.setAttribute("d", hasYours ? layerPath(bowl, bound, top, wave, domes[i]) : "");
        refs.seams[i].current?.setAttribute("d", hasYours ? interfacePath(bowl, bound) : "");
      });
      // The dish's liquid is thin: its ripples shrink to fit inside it.
      const thickness = surfaceY(d, 0) - surfaceY(d, levels[2]);
      const damp = Math.min(thickness / 6, 1);
      for (let i = 0; i < NODES; i++) dishWave[i] = surfaces[2].h[i] * damp;
      refs.yours[2].current?.setAttribute("d", layerPath(d, 0, levels[2], dishWave));
      L.streams.forEach((s, i) => {
        refs.streams[i].current?.setAttribute(
          "d",
          streamPath(s, t, landings[i], (s.width / L.streams[0].width > 0.5 ? 0.6 : 0.25) * scale),
        );
        refs.trails[i].current?.setAttribute("d", trailPath(s, t, landings[i]));
      });
      writeFigures(m);

      const calm =
        t > L.duration + 0.6 &&
        surfaces.every((s) => s.calm) &&
        totals.every((l, i) => l.calm(target[i])) &&
        bounds.every((l, i) => l.calm(m.others[i]));
      if (calm) {
        // Every level comes to rest on its exact amount.
        done = true;
        apply(refs, SETTLED[k]);
        writeFigures(L.settled);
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

  const replay = () => {
    if (motion === "reduced") setStep((s) => (s + 1) % NARROW.steps.length);
    else setRun((r) => r + 1);
  };
  const stepNames = [
    "Everyone else's money is in",
    "Your $20,000 goes into Raise A",
    "Its overflow fills Raise B",
    "What is left comes home",
  ];
  const story = `Your ${money.format(dollars.deposit)} goes into Raise A, which is ten times over its cap and keeps ${money.format(dollars.keptA)}. The other ${money.format(dollars.rolled)} rolls into Raise B, which reaches its minimum and keeps ${money.format(dollars.keptB)}. ${money.format(dollars.home)} comes back to you.`;
  const hover = (i: null | 0 | 1 | 2) => setActive(i);
  const at = (key: keyof Layout["labels"]): [Point, Point] => [NARROW.labels[key], WIDE.labels[key]];

  return (
    <figure ref={root} data-pour="" data-active={active ?? undefined} className="pour @container/pour grid gap-y-8">
      <div className="relative w-full max-w-[28rem] @min-[32rem]/pour:max-w-[45rem]">
        <Drawing which={0} refs={drawings[0]} label={story} onHover={hover} className="@min-[32rem]/pour:hidden" />
        <Drawing which={1} refs={drawings[1]} label={story} onHover={hover} className="hidden @min-[32rem]/pour:block" />

        <div className="contents text-caption" aria-hidden="true">
          <Figure at={at("a")} name="Raise A" lit={active === 0} onHover={(on) => hover(on ? 0 : null)}>
            <span className="block text-slate">
              <Phrase>{whole.format(dollars.othersA)} from others</Phrase>{" "}
              <Phrase>for a {whole.format(dollars.capA)} cap</Phrase>
            </span>
            <span className="block">
              <Phrase>
                Keeps <Live ref={figures.keptA} value={LAYOUTS[1].settled.figures.keptA} hold />
              </Phrase>{" "}
              <Phrase>of your {whole.format(dollars.deposit)}</Phrase>
            </span>
            <span className="block">
              <Phrase>
                <Live ref={figures.rolled} value={LAYOUTS[1].settled.figures.rolled} /> rolls on
              </Phrase>
            </span>
          </Figure>
          <Figure at={at("b")} name="Raise B" lit={active === 1} onHover={(on) => hover(on ? 1 : null)}>
            {/* Both wordings share one place, so nothing moves when the raise reaches its minimum. The first is never the longer, phrase by phrase. */}
            <span ref={statusB} className="status live grid text-slate" data-reached="">
              <span className="needs">
                <Phrase>{whole.format(dollars.othersB)} of</Phrase>{" "}
                <Phrase>{whole.format(dollars.minimumB)} needed</Phrase>
              </span>
              <span className="reached">
                <Phrase>Reached its</Phrase> <Phrase>{whole.format(dollars.minimumB)} minimum</Phrase>
              </span>
            </span>
            <span className="block">
              <Phrase>
                Keeps <Live ref={figures.keptB} value={LAYOUTS[1].settled.figures.keptB} hold />
              </Phrase>{" "}
              <Phrase>of yours</Phrase>
            </span>
          </Figure>
          <Figure at={at("home")} name="Back to you" lit={active === 2} onHover={(on) => hover(on ? 2 : null)}>
            <span className="block">
              <Live ref={figures.home} value={LAYOUTS[1].settled.figures.home} />
            </span>
          </Figure>
        </div>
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
          {motion === "reduced" ? `Show each step (${step + 1} of ${NARROW.steps.length})` : "Play again"}
        </button>
        {motion === "reduced" && <span aria-live="polite">{stepNames[step]}</span>}
      </figcaption>
    </figure>
  );
}

function Drawing({
  which,
  refs,
  label,
  onHover,
  className,
}: {
  which: Which;
  refs: Refs;
  label: string;
  onHover: (i: null | 0 | 1 | 2) => void;
  className: string;
}) {
  const L = LAYOUTS[which];
  const p = SETTLED[which];
  return (
    <svg
      ref={refs.svg}
      viewBox={`0 0 ${L.view.width} ${L.view.height}`}
      className={`h-auto w-full ${className}`}
      role="img"
      aria-label={label}
    >
      {/* Back to front: the paths money took, the streams, then the vessels. */}
      {refs.trails.map((r, i) => (
        <path
          key={`trail${i}`}
          ref={r}
          className="liquid fill-none stroke-amber-deep"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
          d={p.trails[i]}
        />
      ))}
      {refs.streams.map((r, i) => (
        <path key={`stream${i}`} ref={r} className="fill-amber" d={p.streams[i]} />
      ))}
      {L.vessels.map((v, i) => (
        <g
          key={i}
          data-vessel={i}
          onMouseEnter={() => onHover(i as 0 | 1 | 2)}
          onMouseLeave={() => onHover(null)}
        >
          <path d={wallPath(v)} className="wall fill-none stroke-ink" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
          {i < 2 && <path ref={refs.others[i]} className="liquid fill-pewter" d={p.others[i]} />}
          <path ref={refs.yours[i]} className="liquid fill-amber" d={p.yours[i]} />
          {i < 2 && (
            <path
              ref={refs.seams[i]}
              className="liquid fill-none stroke-porcelain"
              strokeWidth={1.25}
              vectorEffect="non-scaling-stroke"
              d={p.seams[i]}
            />
          )}
        </g>
      ))}
    </svg>
  );
}

const pct = (v: number) => `${(v * 100).toFixed(3)}%`;

/** A set of figures beside its vessel, placed for whichever drawing is shown. */
function Figure({
  at,
  name,
  lit,
  onHover,
  children,
}: {
  at: [Point, Point];
  name: string;
  lit: boolean;
  onHover: (on: boolean) => void;
  children: React.ReactNode;
}) {
  const style = {
    "--nx": pct(at[0].x / NARROW.view.width),
    "--ny": pct(at[0].y / NARROW.view.height),
    "--wx": pct(at[1].x / WIDE.view.width),
    "--wy": pct(at[1].y / WIDE.view.height),
  } as React.CSSProperties;
  return (
    <div
      className="figure absolute right-0 left-(--nx) top-(--ny) transition-opacity duration-200 @min-[32rem]/pour:left-(--wx) @min-[32rem]/pour:top-(--wy)"
      style={style}
      data-lit={lit || undefined}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      <span className="block text-body text-ink">{name}</span>
      {children}
    </div>
  );
}

/** Words that stay on one line; a line breaks only between phrases. */
function Phrase({ children }: { children: React.ReactNode }) {
  return <span className="@min-[19rem]/pour:whitespace-nowrap">{children}</span>;
}

/**
 * An amount that rolls. Mid-sentence it holds the width of its final value,
 * like an odometer, so the line never rewraps while the digits come in.
 */
function Live({ value, ref, hold = false }: { value: number; ref: React.Ref<HTMLSpanElement>; hold?: boolean }) {
  if (!hold) {
    return (
      <span ref={ref} className="live tabular text-amber-deep">
        {money.format(value)}
      </span>
    );
  }
  return (
    <span className="inline-grid justify-items-end">
      <span className="invisible col-start-1 row-start-1 tabular">{money.format(value)}</span>
      <span ref={ref} className="live tabular col-start-1 row-start-1 text-amber-deep">
        {money.format(value)}
      </span>
    </span>
  );
}
