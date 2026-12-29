import { ONE_DOLLAR } from "@overflow/math";

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/**
 * "$1,960.78": to the nearest cent. The program counts in millionths of a
 * dollar, so a refund of $18,039.215686 shows as $18,039.22, as in the hero.
 * Whole dollars drop ".00" when `short`.
 */
export function money(units: bigint, { short = false } = {}): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const cents = (abs * 100n + ONE_DOLLAR / 2n) / ONE_DOLLAR;
  const whole = group((cents / 100n).toString());
  const part = (cents % 100n).toString().padStart(2, "0");
  return `${negative ? "−" : ""}$${whole}${short && part === "00" ? "" : `.${part}`}`;
}

/** "19,999.99" for an amount field: rounded down, so it is never more than `units`. */
export function amountText(units: bigint): string {
  const cents = (units * 100n) / ONE_DOLLAR;
  return `${group((cents / 100n).toString())}.${(cents % 100n).toString().padStart(2, "0")}`;
}

/** "2 h 14 min", "14 min", "45 s". */
export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  return `${Math.floor(h / 24)} days`;
}

/** "Wed 30 Dec, 4:42 PM" in the visitor's own time zone. */
export function when(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).replace(/\b(am|pm)\b/, (m) => m.toUpperCase());
}

/** The first and last four characters of an address. */
export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
