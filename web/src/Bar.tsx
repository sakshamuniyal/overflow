import type { Ref } from "react";
import { compact } from "./format";
import { toDollars } from "./math";

interface BarProps {
  /** The amount that fills the whole bar. */
  scale: bigint;
  others: bigint;
  /** This backer's money in the raise. */
  mine: bigint;
  cap: bigint;
  minimum: bigint;
  /** Which line gets a label: the one that matters for this raise. */
  focus: "minimum" | "cap";
  /** Where incoming money lands, for the coins to aim at. */
  land?: { at: bigint; width: bigint; ref: Ref<HTMLSpanElement> };
}

export function Bar({ scale, others, mine, cap, minimum, focus, land }: BarProps) {
  const pct = (v: bigint) => (scale > 0n ? Math.min(100, (toDollars(v) / toDollars(scale)) * 100) : 0);
  const total = others + mine;
  const over = total > cap ? total - cap : 0n;
  const passed = total >= minimum;
  const labelAt = pct(focus === "minimum" ? minimum : cap);
  const align = labelAt < 14 ? "start" : labelAt > 86 ? "end" : "center";
  const label = focus === "minimum" ? `Minimum ${compact(minimum)}` : `Cap ${compact(cap)}`;

  return (
    <div
      className={`bar focus-${focus}${passed ? " is-passed" : ""}`}
      role="img"
      aria-label={`${compact(total)} offered. Cap ${compact(cap)}, minimum ${compact(minimum)}.`}
    >
      <div className="bar-labels">
        <span className={`bar-label align-${align}`} style={{ left: `${labelAt}%` }}>
          {focus === "minimum" && passed ? "✓ " : ""}
          {label}
        </span>
      </div>
      <div className="bar-body">
        <div className="bar-track">
          <div className="bar-fill bar-others" style={{ width: `${pct(others)}%` }} />
          <div className="bar-fill bar-mine" style={{ left: `${pct(others)}%`, width: `${pct(mine)}%` }} />
          <div className="bar-over" style={{ left: `${pct(cap)}%`, width: `${pct(over)}%` }} />
        </div>
        <span className="bar-line bar-line-min" style={{ left: `${pct(minimum)}%` }} />
        {cap !== minimum && <span className="bar-line bar-line-cap" style={{ left: `${pct(cap)}%` }} />}
        {land && (
          <span
            ref={land.ref}
            className="bar-land"
            style={{ left: `${pct(land.at)}%`, width: `${pct(land.width)}%` }}
          />
        )}
      </div>
    </div>
  );
}
