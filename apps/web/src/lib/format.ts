import { ONE_DOLLAR } from "@overflow/math";

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** "$1,960.78": exact, to the cent, rounded down as the program rounds. Whole dollars drop ".00" when `short`. */
export function money(units: bigint, { short = false } = {}): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const cents = (abs * 100n) / ONE_DOLLAR;
  const whole = group((cents / 100n).toString());
  const part = (cents % 100n).toString().padStart(2, "0");
  return `${negative ? "−" : ""}$${whole}${short && part === "00" ? "" : `.${part}`}`;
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
  });
}

/** The first and last four characters of an address. */
export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
