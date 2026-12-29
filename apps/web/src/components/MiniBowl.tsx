import { bowl, depthOf, halfWidthAt, layerPath, wallPath } from "@/lib/vessel";

const V = bowl(30, 6, 27, 2);

/**
 * A raise as a small bowl, drawn like the hero's: the bowl holds the cap,
 * pewter is what everyone else has offered, and a tick on the wall marks the
 * minimum. A raise over its cap is full, with a dome above the rim.
 */
export function MiniBowl({ offered, cap, minimum, label }: { offered: bigint; cap: bigint; minimum: bigint; label: string }) {
  const level = cap > 0n ? Math.min(Number((offered * 10_000n) / cap) / 10_000, 1) : 0;
  const over = offered > cap;
  const min = cap > 0n ? Math.min(Number((minimum * 10_000n) / cap) / 10_000, 1) : 0;
  const d = depthOf(V, min);
  const tickY = V.rim + d;
  const tickX = V.cx + halfWidthAt(V, d) + V.gap;
  return (
    <svg viewBox="0 0 62 36" role="img" aria-label={label} className="h-9 w-[62px] shrink-0">
      {level > 0 && <path d={layerPath(V, 0, level, undefined, over ? 4 : 0)} className="fill-pewter" />}
      <path d={wallPath(V)} fill="none" className="stroke-ink" strokeWidth={1.25} />
      {min > 0 && min < 1 && <path d={`M${tickX} ${tickY}h4`} className="stroke-ink" strokeWidth={1.25} />}
    </svg>
  );
}
