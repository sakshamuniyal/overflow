import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "./coins";

/** Counts from the last value to the new one. Drops fast, climbs slower. */
export function AnimatedNumber({ value, format }: { value: number; format: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const current = useRef(value);

  useEffect(() => {
    const from = current.current;
    if (from === value || prefersReducedMotion()) {
      current.current = value;
      setShown(value);
      return;
    }
    const duration = value < from ? 250 : 750;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const p = Math.min(1, (now - start) / duration);
      const v = p === 1 ? value : from + (value - from) * (1 - (1 - p) ** 3);
      current.current = v;
      setShown(v);
      if (p < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <span className="num">{format(shown)}</span>;
}
