"use client";
/**
 * 79 lines of $100,000: what one raise was offered. They rise as the band
 * scrolls into view, the thick one first. Without JavaScript, or with reduced
 * motion, they stand at full height.
 */
import { useEffect, useRef } from "react";
import { clamp, easeOut, reducedMotion } from "@/lib/glass";

export function Bars() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || reducedMotion()) return;
    const bars = [...el.children] as HTMLElement[];
    let queued = 0;
    let near = false;
    const set = () => {
      queued = 0;
      const r = el.getBoundingClientRect();
      const p = clamp((window.innerHeight * 0.95 - r.top) / (window.innerHeight * 0.55));
      bars.forEach((b, i) => b.style.setProperty("--k", easeOut(p * 1.9 - i * 0.0115).toFixed(3)));
    };
    const onScroll = () => {
      if (near && !queued) queued = requestAnimationFrame(set);
    };
    const watch = new IntersectionObserver(([e]) => {
      near = e.isIntersecting;
      if (near) onScroll();
    }, { rootMargin: "200px 0px" });
    watch.observe(el);
    set();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      watch.disconnect();
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(queued);
    };
  }, []);
  return (
    <div ref={box} className="bars" role="img" aria-label="79 lines of $100,000 each. One thick line is the money that was accepted.">
      {Array.from({ length: 79 }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  );
}
