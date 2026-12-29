/** When the scheduled job opens test raises. No chain access here, so it can be tested alone. */
export type KindName = "hot" | "quiet";

/**
 * What `keep` should open now. One raise should close between 10 and 70
 * minutes from now, so a visitor can always watch a roll within the hour, and
 * at least KEEP_OPEN raises should be open, closing an interval apart. Hot and
 * quiet take turns in closing order, so a hot raise's refund has a quiet one to
 * roll into.
 */
export function plan(raises: { end: number; kind: KindName }[], now: number, keepOpen: number, everySeconds: number) {
  const open = raises.filter((r) => r.end > now + 120).map((r) => r.end);
  const ends: number[] = [];
  if (!open.some((e) => e > now + 600 && e <= now + 4200)) ends.push(now + 3600);
  let last = Math.max(now, ...open, ...ends);
  while (open.length + ends.length < keepOpen) {
    last += everySeconds;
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
