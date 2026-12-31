"use client";
/**
 * The hero: a $20,000 deposit pours into Raise A, its overflow into Raise B,
 * and a trickle runs off the page toward "Back to you". The server draws both
 * the first and the settled picture; before JavaScript runs, a script in the
 * page head chooses which shows. Then one animation loop writes the visible
 * drawing's SVG each frame, without React, and stops when the pour is still.
 */
import { useEffect, useRef, useState } from "react";
import { animate, Pen, reducedMotion, scaleOf, Spring } from "@/lib/glass";
import {
  HERO_END,
  HERO_STEPS,
  HERO_STORY,
  HERO_VIEWBOX,
  HERO_WIDTH,
  heroFrame,
  trickleHasReachedLip,
  type HeroLayout,
  TRICKLE_AT,
} from "@/lib/hero";

/** The server's pictures: the first moment and the settled one, at the narrowest width each layout is drawn at. */
const SERVER_SCALE: Record<HeroLayout, number> = { wide: 468 / 760, narrow: 278 / 640 };
function still(layout: HeroLayout) {
  const start = heroFrame(new Pen(`h0${layout[0]}`).begin(SERVER_SCALE[layout]), 0, layout);
  const settled = heroFrame(new Pen(`h9${layout[0]}`).begin(SERVER_SCALE[layout]), 99, layout);
  return `<g class="start">${start}</g><g class="settled">${settled}</g>`;
}
const STILL = { wide: still("wide"), narrow: still("narrow") };

/** Tells the stream down the page that the pour has started over, or that the trickle reached Raise B's lip. */
export const HERO_EVENT = "overflow:hero";
const tell = (phase: "start" | "trickle" | "settled") => window.dispatchEvent(new CustomEvent(HERO_EVENT, { detail: phase }));

export function HeroPour({ explorer }: { explorer: string }) {
  const root = useRef<HTMLElement>(null);
  const wide = useRef<SVGSVGElement>(null);
  const narrow = useRef<SVGSVGElement>(null);
  const [calm, setCalm] = useState(false);
  const [run, setRun] = useState(0);
  const [step, setStep] = useState(HERO_STEPS.length - 1);

  useEffect(() => {
    const figure = root.current;
    if (!figure) return;
    const reduced = reducedMotion();
    setCalm(reduced);
    figure.dataset.live = "";
    const pens = { wide: new Pen("hw"), narrow: new Pen("hn") };
    const visible = (): [HeroLayout, SVGSVGElement] | undefined => {
      if (narrow.current?.getClientRects().length) return ["narrow", narrow.current];
      if (wide.current?.getClientRects().length) return ["wide", wide.current];
      return undefined;
    };
    const paint = (t: number, tilt = { a: 0, b: 0 }, ripple = 1) => {
      const v = visible();
      if (!v) return;
      const [layout, el] = v;
      el.innerHTML = heroFrame(pens[layout].begin(scaleOf(el)), t, layout, tilt, ripple);
    };

    if (reduced) {
      paint(99);
      tell("settled");
      const onResize = () => paint(99);
      window.addEventListener("resize", onResize);
      return () => window.removeEventListener("resize", onResize);
    }

    let onScreen = true;
    const seen = new IntersectionObserver(([e]) => (onScreen = e.isIntersecting));
    seen.observe(figure);
    const tipA = new Spring(0, 55, 5);
    const tipB = new Spring(0, 55, 5);
    let t = 0;
    let kicked = 0;
    let trickled = false;
    tell("start");
    paint(0);
    const stop = animate((dt) => {
      t += dt;
      if (t > 1.6 && kicked < 1) {
        kicked = 1;
        tipA.v = 26;
      }
      if (t > 2.35 && kicked < 2) {
        kicked = 2;
        tipB.v = -34;
      }
      const moving = tipA.step(dt) || tipB.step(dt);
      if (onScreen) paint(t, { a: tipA.x, b: tipB.x });
      if (!trickled && t > TRICKLE_AT && trickleHasReachedLip(t - TRICKLE_AT)) {
        trickled = true;
        tell("trickle");
      }
      if (t > HERO_END && !moving) {
        paint(99);
        return false;
      }
      return true;
    });
    // A new width may need the other drawing, or bigger labels.
    const onResize = () => paint(Math.max(t, 0.001) > HERO_END ? 99 : t);
    window.addEventListener("resize", onResize);
    return () => {
      stop();
      seen.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [run]);

  // With reduced motion, "Show each step" shows one still moment at a time.
  useEffect(() => {
    if (!calm) return;
    for (const [layout, el] of [["wide", wide.current], ["narrow", narrow.current]] as const) {
      if (el?.getClientRects().length) el.innerHTML = heroFrame(new Pen(`h${layout[0]}`).begin(scaleOf(el)), HERO_STEPS[step].t, layout);
    }
  }, [calm, step]);

  return (
    <figure ref={root} data-pour="">
      <p className="sr-only">{HERO_STORY}</p>
      <svg ref={wide} className="art-wide" viewBox={HERO_VIEWBOX.wide} width={HERO_WIDTH.wide} height={590} style={{ width: "100%", height: "auto" }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: STILL.wide }} />
      <svg ref={narrow} className="art-narrow" viewBox={HERO_VIEWBOX.narrow} width={HERO_WIDTH.narrow} height={590} style={{ width: "100%", height: "auto" }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: STILL.narrow }} />
      <figcaption>
        <span>
          A test run on devnet, 29 Dec 2026, with test money. <a href={explorer}>See the roll on the explorer</a>
        </span>
        <br />
        <button type="button" className="link" onClick={() => (calm ? setStep((s) => (s + 1) % HERO_STEPS.length) : setRun((r) => r + 1))}>
          {calm ? `Show each step (${step + 1} of ${HERO_STEPS.length})` : "Play again"}
        </button>
        {calm && <span aria-live="polite">{HERO_STEPS[step].name}</span>}
      </figcaption>
    </figure>
  );
}
