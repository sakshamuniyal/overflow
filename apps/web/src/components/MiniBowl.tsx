import { bowl, depthOf, halfWidthAt, interfacePath, layerPath, wallPath } from "@/lib/vessel";

const V = bowl(36, 7, 32, 2);

const ratio = (a: bigint, b: bigint) => (b > 0n ? Number((a * 1_000_000n) / b) / 1_000_000 : 0);

/**
 * A raise as a small bowl, drawn like the hero's: the bowl holds the cap,
 * pewter is everyone else's money, amber is the backer's own, with a
 * porcelain hairline between them, and a tick on the wall marks the minimum.
 * A raise over its cap is full, shared in proportion, with a dome above the rim.
 */
export function MiniBowl({
  offered,
  cap,
  minimum,
  yours = 0n,
  label,
  className = "h-[42px] w-[74px]",
}: {
  offered: bigint;
  cap: bigint;
  minimum: bigint;
  /** The backer's part of `offered`. */
  yours?: bigint;
  label: string;
  className?: string;
}) {
  const over = offered > cap;
  const top = over ? 1 : Math.min(ratio(offered, cap), 1);
  const split = yours > 0n ? top * (1 - ratio(yours, offered)) : top;
  const min = Math.min(ratio(minimum, cap), 1);
  const d = depthOf(V, min);
  const tickY = V.rim + d;
  const tickX = V.cx + halfWidthAt(V, d) + V.gap;
  return (
    <svg viewBox="0 0 74 42" role={label ? "img" : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true} className={`shrink-0 ${className}`}>
      {split > 0 && <path d={layerPath(V, 0, split, undefined, over && split >= top ? 4 : 0)} className="fill-pewter" />}
      {yours > 0n && <path d={layerPath(V, split, top, undefined, over ? 4 : 0)} className="fill-amber" />}
      {yours > 0n && split > 0 && <path d={interfacePath(V, split)} className="stroke-porcelain" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />}
      <path d={wallPath(V)} fill="none" className="stroke-ink" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
      {min > 0 && min < 1 && <path d={`M${tickX} ${tickY}h4`} className="stroke-ink" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}
