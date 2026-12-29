/** When the scheduled job opens test raises. No chain access here, so it can be tested alone. */
export type KindName = "hot" | "quiet";

/**
 * No new raise closes less than this long before or after another open one.
 * GitHub often starts scheduled runs late, and two raises closing minutes
 * apart are hard to rank and to watch.
 */
export const MIN_GAP = 1800;

/**
 * What `keep` should open now. One raise should close between 10 and 70
 * minutes from now, so a visitor can always watch a roll within the hour, and
 * at least KEEP_OPEN raises should be open, closing an interval apart. Hot and
 * quiet take turns in closing order, so a hot raise's refund has a quiet one to
 * roll into.
 *
 * The hourly raise is skipped if it would close within MIN_GAP of another.
 * That only happens when one closes 70 to 90 minutes from now, and that one is
 * inside the hour by the time 20 minutes have passed.
 */
export function plan(raises: { end: number; kind: KindName }[], now: number, keepOpen: number, everySeconds: number) {
  const live = raises.filter((r) => r.end > now).map((r) => r.end);
  const open = live.filter((e) => e > now + 120);
  const ends: number[] = [];
  const clear = (end: number) => [...live, ...ends].every((e) => Math.abs(e - end) >= MIN_GAP);
  if (!open.some((e) => e > now + 600 && e <= now + 4200) && clear(now + 3600)) ends.push(now + 3600);
  let last = Math.max(now, ...live, ...ends);
  while (open.length + ends.length < keepOpen) {
    last += Math.max(everySeconds, MIN_GAP);
    ends.push(last);
  }
  const known = [...raises];
  return ends
    .sort((a, b) => a - b)
    .map((end) => {
      const before = known.filter((r) => r.end < end).sort((a, b) => b.end - a.end)[0];
      const after = known.filter((r) => r.end > end && r.end > now).sort((a, b) => a.end - b.end)[0];
      const next = before ? before.kind : after ? after.kind : "quiet";
      const kind: KindName = next === "hot" ? "quiet" : "hot";
      known.push({ end, kind });
      return { end, kind };
    });
}
