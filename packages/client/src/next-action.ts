/**
 * What should happen to a route right now? The only copy of this logic: the
 * bot, the web app and the tests all call it, so they always agree.
 */
import { LegStatus, type Route } from "./generated/overflow";

/** The presale fields the decision needs. Times are unix seconds. */
export interface PresaleTimes {
  start: number;
  end: number;
  buyerMinimum: bigint;
}

/** The parts of a route the decision reads. A decoded `Route` fits. */
export type RouteProgress = Pick<Route, "stopped" | "current" | "legCount"> & {
  legs: readonly { status: LegStatus }[];
};

export type NextAction =
  | { kind: "wait"; until: number }
  | { kind: "enter" | "skip" | "roll"; leg: number }
  | { kind: "rollInto"; leg: number; next: number }
  | { kind: "sweep" }
  | { kind: "done" };

/** `presales` lines up with `route.legs`; `vaultBalance` is the route vault's quote balance. */
export function nextAction(
  route: RouteProgress,
  presales: readonly PresaleTimes[],
  vaultBalance: bigint,
  now: number
): NextAction {
  if (route.stopped || route.current >= route.legCount) {
    return vaultBalance === 0n ? { kind: "done" } : { kind: "sweep" };
  }
  const leg = route.current;
  const raise = presales[leg];
  if (route.legs[leg].status === LegStatus.Active) {
    if (now < raise.end) return { kind: "wait", until: raise.end };
    const next = leg + 1;
    const canEnterNext =
      next < route.legCount && now >= presales[next].start && now < presales[next].end;
    return canEnterNext ? { kind: "rollInto", leg, next } : { kind: "roll", leg };
  }
  if (now >= raise.end || vaultBalance === 0n || vaultBalance < raise.buyerMinimum) {
    return { kind: "skip", leg };
  }
  return now < raise.start ? { kind: "wait", until: raise.start } : { kind: "enter", leg };
}

export type LegStatusName = "pending" | "active" | "settled" | "failed" | "skipped" | "withdrawn";

/** A leg's status as a lower-case word, for logs and the page. */
export const legStatus = (leg: { status: LegStatus }): LegStatusName =>
  LegStatus[leg.status].toLowerCase() as LegStatusName;
