import { toDollars } from "./math";

const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const asDollars = (v: bigint | number) => (typeof v === "bigint" ? toDollars(v) : v);
const trimZeros = (s: string) => s.replace(/\.?0+$/, "");

/** $20,000 or $18,039.22: cents only when there are some. */
export function money(v: bigint | number): string {
  const n = asDollars(v);
  return Math.abs(n - Math.round(n)) < 0.005 ? usd0.format(n) : usd2.format(n);
}

/** $100K, $1.02M, $58,039: for caps and totals. */
export function compact(v: bigint | number): string {
  const n = asDollars(v);
  if (n >= 1e6) return `$${trimZeros((n / 1e6).toFixed(2))}M`;
  if (n >= 1e3 && Math.abs(n % 1000) < 0.5) return `$${Math.round(n / 1000)}K`;
  return usd0.format(n);
}

/** 10.2× */
export function times(total: bigint, cap: bigint): string {
  const x = toDollars(total) / toDollars(cap);
  return `${x >= 100 ? x.toFixed(0) : x.toFixed(1)}×`;
}
