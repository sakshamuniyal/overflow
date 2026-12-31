"use client";
/**
 * The trickle that leaves Raise B in the hero keeps falling down the right
 * edge of the home page as you scroll, and lands in the "Back to you" bowl at
 * the foot. Once it lands it stays. With reduced motion it is shown landed.
 *
 * It is one absolutely placed element, stretched each frame; the bowl is
 * redrawn into its SVG. Both loops stop once everything is still.
 */
import { useEffect, useRef } from "react";
import { animate, clamp, Pen, reducedMotion, scaleOf, Spring, surface } from "@/lib/glass";
import { DISH, dishFrame, dishRadius, HERO_LIP, HERO_WIDTH, type HeroLayout } from "@/lib/hero";
import { HERO_EVENT } from "./HeroPour";

const visible = (els: NodeListOf<SVGSVGElement>): SVGSVGElement | undefined => [...els].find((e) => e.getClientRects().length > 0);
const layoutOf = (el: Element): HeroLayout => (el.classList.contains("narrow") || el.classList.contains("art-narrow") ? "narrow" : "wide");

export function HomeFall() {
  const fall = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const div = fall.current;
    const home = div?.parentElement;
    if (!div || !home) return;
    const calm = reducedMotion();
    const pen = new Pen("d");
    const landed = new Spring(0, 60, 9);
    let x = 0;
    let top = 0;
    let end = 1;
    let y = 0;
    let dishX = 0;
    let started = calm;
    let stayed = false;
    let t = 0;
    let ripple = 0;
    /** The amount only ever rises, even while the liquid settles. */
    let shown = 0;
    let stopFall: (() => void) | undefined;
    let stopDish: (() => void) | undefined;

    const parts = () => {
      const hero = visible(home.querySelectorAll<SVGSVGElement>("[data-pour] svg"));
      const dish = visible(home.querySelectorAll<SVGSVGElement>("svg[data-dish]"));
      return hero && dish ? { hero, dish } : undefined;
    };

    const drawDish = () => {
      const p = parts();
      if (!p) return;
      const layout = layoutOf(p.dish);
      shown = Math.max(shown, clamp(landed.x));
      p.dish.innerHTML = dishFrame(pen.begin(scaleOf(p.dish)), layout, dishX, landed.x, landed.v * 1.6, t, ripple, shown);
    };

    /** Where the stream runs and lands, in the page's own pixels. */
    const place = () => {
      const p = parts();
      if (!p) return;
      const m = home.getBoundingClientRect();
      const h = p.hero.getBoundingClientRect();
      const layout = layoutOf(p.hero);
      const s = h.width / HERO_WIDTH[layout];
      x = h.left - m.left + (HERO_LIP.x - (layout === "narrow" ? 40 : 0)) * s;
      top = h.top - m.top + HERO_LIP.y * s;
      div.style.setProperty("--stream-unit", `${s}px`);
      const d = p.dish.getBoundingClientRect();
      const k = d.width / DISH.W;
      dishX = (x - (d.left - m.left)) / k;
      end = d.top - m.top + surface(DISH.y, dishRadius(layoutOf(p.dish)), 0.3) * k;
      div.style.left = `${x}px`;
      div.style.top = `${top}px`;
      if (calm || stayed) y = end;
      paint(0);
      drawDish();
    };

    const paint = (speed: number) => {
      const length = Math.max(0, y - top);
      div.style.height = `${length}px`;
      div.style.opacity = started && length > 4 ? "1" : "0";
      div.style.transform = `scaleX(${calm ? 1 : (1 - clamp(Math.abs(speed) / 900) * 0.5).toFixed(3)})`;
      div.classList.toggle("landed", y > end - 6);
    };

    /** How far down the page the stream reaches: before any scrolling, off the bottom of the screen. */
    const goal = () =>
      clamp(Math.max(window.scrollY + window.innerHeight * 0.72, window.innerHeight) - (home.getBoundingClientRect().top + window.scrollY), top + 10, end);

    const dishLoop = () => {
      if (stopDish || calm) return;
      stopDish = animate((dt) => {
        t += dt;
        const moving = landed.step(dt);
        ripple = landed.t > 0 ? Math.max(0, ripple - dt / 2.5) : 0;
        drawDish();
        if (!moving && ripple <= 0.01) {
          stopDish = undefined;
          drawDish();
          return false;
        }
        return true;
      });
    };

    const fallLoop = () => {
      if (stopFall || !started || calm) return;
      stopFall = animate((dt) => {
        if (y < top) y = top;
        const want = stayed ? end : goal();
        const step = (want - y) * (1 - Math.exp(-dt * 10.5));
        y += step;
        paint(step / Math.max(dt, 1e-3));
        if (!stayed && y > end - 6) {
          stayed = true;
          landed.t = 1;
          ripple = 1;
          dishLoop();
        }
        if (Math.abs(want - y) < 0.5) {
          y = want;
          paint(0);
          stopFall = undefined;
          return false;
        }
        return true;
      });
    };

    const onHero = (e: Event) => {
      const phase = (e as CustomEvent<string>).detail;
      if (phase === "start") {
        started = false;
        stayed = false;
        y = top;
        landed.t = 0;
        landed.snap();
        shown = 0;
        stopFall?.();
        stopFall = undefined;
        paint(0);
        drawDish();
      } else {
        started = true;
        if (phase === "settled") {
          stayed = true;
          y = end;
          landed.t = 1;
          landed.snap();
          paint(0);
          drawDish();
        } else fallLoop();
      }
    };

    window.addEventListener(HERO_EVENT, onHero);
    const onScroll = () => fallLoop();
    window.addEventListener("scroll", onScroll, { passive: true });
    const sizes = new ResizeObserver(() => place());
    sizes.observe(home);
    if (calm) {
      landed.t = 1;
      landed.snap();
      stayed = true;
    }
    document.fonts?.ready.then(place);
    place();

    return () => {
      window.removeEventListener(HERO_EVENT, onHero);
      window.removeEventListener("scroll", onScroll);
      sizes.disconnect();
      stopFall?.();
      stopDish?.();
    };
  }, []);

  return <div ref={fall} className="fall" aria-hidden="true" />;
}
