/**
 * Geometry of a vessel: the half-bowl from the logo, flat side up.
 *
 * A raise's cap is the bowl's whole area, so money fills it by area, not by
 * height: a bowl is narrow at the bottom, so the first dollars rise fastest.
 * Pure functions, shared by the server render and the animation loop.
 */

export interface Bowl {
  /** Centre of the rim. */
  cx: number;
  /** Height of the rim, which is also the centre of the circle. */
  rim: number;
  /** Radius of the wall. */
  r: number;
  /** Gap between the wall and the liquid. */
  gap: number;
}

/** Area below a line `d` under the rim, for a half-disc of radius `r`. */
function areaBelow(d: number, r: number): number {
  const c = Math.min(Math.max(d / r, 0), 1);
  return r * r * (Math.acos(c) - c * Math.sqrt(1 - c * c));
}

const TABLE_SIZE = 512;
/** depth / r for each filled fraction, from full (0) to empty (1). */
const depthTable = (() => {
  const table = new Float64Array(TABLE_SIZE + 1);
  const whole = Math.PI / 2;
  for (let i = 0; i <= TABLE_SIZE; i++) {
    const want = (i / TABLE_SIZE) * whole;
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 48; k++) {
      const mid = (lo + hi) / 2;
      if (areaBelow(mid, 1) > want) lo = mid;
      else hi = mid;
    }
    table[i] = (lo + hi) / 2;
  }
  return table;
})();

/** How far below the rim the surface sits when the bowl is `fraction` full. */
export function depthOf(fraction: number, r: number): number {
  const f = Math.min(Math.max(fraction, 0), 1) * TABLE_SIZE;
  const i = Math.min(Math.floor(f), TABLE_SIZE - 1);
  const t = f - i;
  return (depthTable[i] * (1 - t) + depthTable[i + 1] * t) * r;
}

/** Half the width of the liquid at depth `d`. */
export function halfWidthAt(d: number, r: number): number {
  return Math.sqrt(Math.max(r * r - d * d, 0));
}

const n = (v: number) => (Math.round(v * 100) / 100).toString();

/** The wall: an open arc from rim to rim. */
export function wallPath(b: Bowl): string {
  return `M${n(b.cx - b.r)} ${n(b.rim)}A${n(b.r)} ${n(b.r)} 0 0 0 ${n(b.cx + b.r)} ${n(b.rim)}`;
}

/**
 * One layer of liquid between two fill levels, as fractions of the bowl's
 * area measured from the bottom (`below` < `above`). `wave` displaces the top
 * surface: one value per point, ends pinned to the wall. `dome` lifts the
 * middle of a brim-full surface above the rim, as a full glass does.
 */
export function layerPath(
  b: Bowl,
  below: number,
  above: number,
  wave?: ArrayLike<number>,
  dome = 0,
): string {
  if (above - below < 1e-5) return "";
  const r = b.r - b.gap;
  const d1 = depthOf(above, r);
  const d2 = depthOf(below, r);
  const w1 = halfWidthAt(d1, r);
  const w2 = halfWidthAt(d2, r);
  const y1 = b.rim + d1;
  const y2 = b.rim + d2;

  let top = `M${n(b.cx - w1)} ${n(y1)}`;
  const points = wave ? wave.length : 0;
  if (points > 2 || dome > 0) {
    const steps = Math.max(points - 1, 24);
    for (let i = 1; i < steps; i++) {
      const u = i / steps;
      const h = wave ? sample(wave, u) : 0;
      const lift = dome > 0 ? dome * Math.sqrt(1 - (2 * u - 1) ** 2) : 0;
      top += `L${n(b.cx - w1 + 2 * w1 * u)} ${n(y1 + h - lift)}`;
    }
  }
  top += `L${n(b.cx + w1)} ${n(y1)}`;

  if (below <= 1e-5) {
    // Down the wall, round the bottom and back up.
    return `${top}A${n(r)} ${n(r)} 0 0 1 ${n(b.cx - w1)} ${n(y1)}Z`;
  }
  return (
    `${top}A${n(r)} ${n(r)} 0 0 1 ${n(b.cx + w2)} ${n(y2)}` +
    `L${n(b.cx - w2)} ${n(y2)}A${n(r)} ${n(r)} 0 0 1 ${n(b.cx - w1)} ${n(y1)}Z`
  );
}

/** The line where two layers meet, for the porcelain hairline between them. */
export function interfacePath(b: Bowl, level: number): string {
  if (level <= 1e-4 || level >= 1 - 1e-4) return "";
  const r = b.r - b.gap;
  const d = depthOf(level, r);
  const w = halfWidthAt(d, r);
  return `M${n(b.cx - w)} ${n(b.rim + d)}H${n(b.cx + w)}`;
}

/** Where the surface is at a fill level, for streams landing on it. */
export function surfaceY(b: Bowl, level: number): number {
  return b.rim + depthOf(level, b.r - b.gap);
}

function sample(values: ArrayLike<number>, u: number): number {
  const f = u * (values.length - 1);
  const i = Math.min(Math.floor(f), values.length - 2);
  const t = f - i;
  return values[i] * (1 - t) + values[i + 1] * t;
}
