"use client";
import { useEffect, useRef } from "react";
import { reducedMotion } from "@/lib/glass";

/** The soft light behind every page. It drifts at a twentieth of the scroll, once a frame at most. */
export function Light() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (reducedMotion()) return;
    let queued = 0;
    const move = () => {
      queued = 0;
      if (el.current) el.current.style.transform = `translate3d(0, ${(window.scrollY * -0.05).toFixed(1)}px, 0)`;
    };
    const onScroll = () => {
      if (!queued) queued = requestAnimationFrame(move);
    };
    move();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(queued);
    };
  }, []);
  return <div ref={el} className="light" aria-hidden="true" />;
}
