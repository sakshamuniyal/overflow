/**
 * Geometry of a vessel, flat side up: the half bowl from the logo, or the
 * shallow dish that money comes home to. Both are a piece of a circle cut by
 * the rim; a bowl is cut through the centre, a dish below it.
 *
 * A vessel fills by area, not by height: it is narrow at the bottom, so the
 * first dollars rise fastest. Pure functions, shared by the server render and
 * the animation loop.
 */

export interface Vessel {
  /** Centre of the rim. */
  cx: number;
  /** Height of the rim. */
  rim: number;
  /** Radius of the wall's circle. */
  r: number;
  /** How far the wall reaches below the rim: `r` for a half bowl, less for a dish. */
  depth: number;
  /** Gap between the wall and the liquid. */
  gap: number;
}

/** A half bowl: the circle is cut through its centre. */
export const bowl = (cx: number, rim: number, r: number, gap: number): Vessel => ({ cx, rim, r, depth: r, gap });

/** A shallow dish, `half` wide each side of its centre and `depth` deep. */
export function dish(cx: number, rim: number, half: number, depth: number, gap: number): Vessel {
  return { cx, rim, r: (half * half + depth * depth) / (2 * depth), depth, gap };
}

/** How far the circle's centre sits above the rim (0 for a half bowl). */
const lift = (v: Vessel) => v.r - v.depth;

/** Area of a unit circle below a chord at height `h` above its lowest point. */
function capArea(h: number): number {
  const c = Math.min(Math.max(1 - h, -1), 1);
  return Math.acos(c) - c * Math.sqrt(1 - c * c);
}

const TABLE_SIZE = 512;
/** For each filled fraction, the liquid's height as a fraction of the inner depth. Keyed by depth / radius. */
const tables = new Map<number, Float64Array>();
function tableFor(ratio: number): Float64Array {
  const cached = tables.get(ratio);
  if (cached) return cached;
  const table = new Float64Array(TABLE_SIZE + 1);
  const whole = capArea(ratio);
  for (let i = 0; i <= TABLE_SIZE; i++) {
    const want = (i / TABLE_SIZE) * whole;
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 48; k++) {
      const mid = (lo + hi) / 2;
      if (capArea(mid * ratio) < want) lo = mid;
      else hi = mid;
    }
    table[i] = (lo + hi) / 2;
  }
  tables.set(ratio, table);
  return table;
}

/** How far below the rim the surface sits when the vessel is `fraction` full. */
export function depthOf(v: Vessel, fraction: number): number {
  const r = v.r - v.gap;
  const depth = v.depth - v.gap;
  const table = tableFor(depth / r);
  const f = Math.min(Math.max(fraction, 0), 1) * TABLE_SIZE;
  const i = Math.min(Math.floor(f), TABLE_SIZE - 1);
  const t = f - i;
  return depth * (1 - (table[i] * (1 - t) + table[i + 1] * t));
}

/** Half the width of the liquid at depth `d` below the rim. */
export function halfWidthAt(v: Vessel, d: number): number {
  const r = v.r - v.gap;
  const y = d + lift(v);
  return Math.sqrt(Math.max(r * r - y * y, 0));
}

const n = (v: number) => (Math.round(v * 100) / 100).toString();

/** Where the wall meets the rim, each side of the centre. */
export const rimHalf = (v: Vessel) => Math.sqrt(v.r * v.r - lift(v) * lift(v));

/** The wall: an open arc from rim to rim. */
export function wallPath(v: Vessel): string {
  const a = rimHalf(v);
  return `M${n(v.cx - a)} ${n(v.rim)}A${n(v.r)} ${n(v.r)} 0 0 0 ${n(v.cx + a)} ${n(v.rim)}`;
}

/**
 * One layer of liquid between two fill levels, as fractions of the vessel's
 * area measured from the bottom (`below` < `above`). `wave` displaces the top
 * surface: one value per point, ends pinned to the wall. `dome` lifts the
 * middle of a brim-full surface above the rim, as a full glass does.
 */
export function layerPath(
  v: Vessel,
  below: number,
  above: number,
  wave?: ArrayLike<number>,
  dome = 0,
): string {
  if (above - below < 1e-5) return "";
  const r = v.r - v.gap;
  const d1 = depthOf(v, above);
  const d2 = depthOf(v, below);
  const w1 = halfWidthAt(v, d1);
  const w2 = halfWidthAt(v, d2);
  const y1 = v.rim + d1;
  const y2 = v.rim + d2;

  let top = `M${n(v.cx - w1)} ${n(y1)}`;
  const points = wave ? wave.length : 0;
  if (points > 2 || dome > 0) {
    const steps = Math.max(points - 1, 24);
    for (let i = 1; i < steps; i++) {
      const u = i / steps;
      const h = wave ? sample(wave, u) : 0;
      const rise = dome > 0 ? dome * Math.sqrt(1 - (2 * u - 1) ** 2) : 0;
      top += `L${n(v.cx - w1 + 2 * w1 * u)} ${n(y1 + h - rise)}`;
    }
  }
  top += `L${n(v.cx + w1)} ${n(y1)}`;

  if (below <= 1e-5) {
    // Down the wall, round the bottom and back up.
    return `${top}A${n(r)} ${n(r)} 0 0 1 ${n(v.cx - w1)} ${n(y1)}Z`;
  }
  return (
    `${top}A${n(r)} ${n(r)} 0 0 1 ${n(v.cx + w2)} ${n(y2)}` +
    `L${n(v.cx - w2)} ${n(y2)}A${n(r)} ${n(r)} 0 0 1 ${n(v.cx - w1)} ${n(y1)}Z`
  );
}

/** The line where two layers meet, for the porcelain hairline between them. */
export function interfacePath(v: Vessel, level: number): string {
  if (level <= 1e-4 || level >= 1 - 1e-4) return "";
  const d = depthOf(v, level);
  const w = halfWidthAt(v, d);
  return `M${n(v.cx - w)} ${n(v.rim + d)}H${n(v.cx + w)}`;
}

/** Where the surface is at a fill level, for streams landing on it. */
export function surfaceY(v: Vessel, level: number): number {
  return v.rim + depthOf(v, level);
}

function sample(values: ArrayLike<number>, u: number): number {
  const f = u * (values.length - 1);
  const i = Math.min(Math.floor(f), values.length - 2);
  const t = f - i;
  return values[i] * (1 - t) + values[i + 1] * t;
}
