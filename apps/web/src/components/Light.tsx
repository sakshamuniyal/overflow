"use client";
import { useEffect, useRef } from "react";
import { reducedMotion } from "@/lib/glass";

/**
 * The soft light behind every page. It drifts at a twentieth of the scroll, once
 * a frame at most, and slower on long pages: it hangs a fifth of the window past
 * each edge, and never drifts so far that its edge comes into view.
 */
export function Light() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (reducedMotion()) return;
    let queued = 0;
    const move = () => {
      queued = 0;
      const room = document.documentElement.scrollHeight - window.innerHeight;
      const rate = room > 0 ? Math.min(0.05, (window.innerHeight * 0.17) / room) : 0;
      if (el.current) el.current.style.transform = `translate3d(0, ${(Math.max(0, window.scrollY) * -rate).toFixed(1)}px, 0)`;
    };
    const onScroll = () => {
      if (!queued) queued = requestAnimationFrame(move);
    };
    move();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(queued);
    };
  }, []);
  return <div ref={el} className="light" aria-hidden="true" />;
}
