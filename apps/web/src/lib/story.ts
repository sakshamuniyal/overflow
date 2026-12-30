/**
 * What My picks says about a route: where the money is now, the drawing's
 * bowls and labels, and the timeline. All of it from the route as devnet has
 * it, nextAction() from @overflow/client, and the route's transactions.
 */
import { LegStatus, nextAction, type NextAction } from "@overflow/client";
import { toDollars } from "@overflow/math";
import type { Signature } from "@solana/kit";
import { cents, clamp, DEEP, type Line, SLATE } from "./glass";
import { clock, countdown, duration, money, shortAddress } from "./format";
import type { Step } from "./history";
import type { PickBowl, Picture, Roll } from "./picture";
import { keptBy, type LegView, type RouteView, timesOf } from "./picks";
import { times } from "./raises";

const INK = "#1A211E";

export const nameOf = (l: LegView | undefined) => (l ? (l.number ? `Raise ${l.number}` : `the raise at ${shortAddress(l.leg.presale)}`) : "");
/** The same, starting a sentence. */
export const nameAtStart = (l: LegView | undefined) => {
  const name = nameOf(l);
  return name.charAt(0).toUpperCase() + name.slice(1);
};

export const closesAt = (l: LegView) => Number(l.presale.presaleEndTime);
const opensAt = (l: LegView) => Number(l.presale.presaleStartTime);
/** It closed below its minimum, so every deposit came back. */
const missed = (l: LegView) => l.leg.status === LegStatus.Failed;

export const actionOf = (view: RouteView, now: number) => nextAction(view.route, timesOf(view), view.vault, Math.floor(now));

export const finished = (view: RouteView) => view.route.stopped || view.route.current >= view.route.legCount;

/** What came back to the wallet, once the route is finished and swept. */
export const homeOf = (view: RouteView) => view.route.initialDeposit - view.legs.reduce((sum, l) => sum + keptBy(l), 0n);

/** The bots send a step within seconds of it falling due. For its first minute the page says what is happening, instead of offering a button. */
const BOTS_SECONDS = 60;
export function inProgress(view: RouteView, action: NextAction, now: number): { h: string; lead: string } | undefined {
  const { legs, route } = view;
  const recent = (t: number) => now - t < BOTS_SECONDS;
  const soon = "This usually takes a few seconds.";
  switch (action.kind) {
    case "rollInto":
      return recent(closesAt(legs[action.leg]))
        ? { h: `Moving your refund into ${nameOf(legs[action.next])}.`, lead: `${nameAtStart(legs[action.leg])} has closed. ${soon}` }
        : undefined;
    case "roll":
      return recent(closesAt(legs[action.leg]))
        ? { h: `Collecting your refund from ${nameOf(legs[action.leg])}.`, lead: `${nameAtStart(legs[action.leg])} has closed. ${soon}` }
        : undefined;
    case "enter":
      return recent(opensAt(legs[action.leg]))
        ? { h: `Putting your money into ${nameOf(legs[action.leg])}.`, lead: `${nameAtStart(legs[action.leg])} has opened. ${soon}` }
        : undefined;
    case "sweep": {
      if (route.stopped) return undefined;
      const lastClose = Math.max(...legs.map(closesAt).filter((t) => t <= now));
      return recent(lastClose) ? { h: "Sending your money back to you.", lead: `${money(view.vault)} is on its way to your wallet. ${soon}` } : undefined;
    }
    default:
      return undefined;
  }
}

/** The headline and the sentence under it: where the money is now, and what happens next. */
const COUNT = ["no", "one", "two", "three"];

export function headline(view: RouteView, action: NextAction, now: number): { h: string; lead: string } {
  const moving = inProgress(view, action, now);
  if (moving) return moving;
  const { route, legs, vault } = view;
  const here = legs[route.current];
  const next = legs[route.current + 1];
  const onward = (l: LegView | undefined) => (l ? `rolls into ${nameOf(l)}` : "comes back to you");
  const anyone = "Anyone can send this step, and the Overflow bot does while it runs.";
  switch (action.kind) {
    case "wait":
      if (here?.leg.status === LegStatus.Active)
        return {
          h: `${money(here.leg.deposited)} is in ${nameOf(here)}.`,
          lead: `It closes in ${countdown(action.until - now)}. Whatever it can’t take ${onward(next)}.`,
        };
      return { h: `${money(vault)} is waiting for ${nameOf(here)}.`, lead: `It opens in ${duration(action.until - now)}. Your money goes in then.` };
    case "enter":
      return { h: `${money(vault)} is ready to go into ${nameOf(legs[action.leg])}.`, lead: `${nameAtStart(legs[action.leg])} is open. ${anyone}` };
    case "rollInto": {
      const l = legs[action.leg];
      return {
        h: `${nameAtStart(l)} has closed.`,
        lead: missed(l)
          ? `It missed its goal, so all ${money(l.leg.deposited)} is ready to move into ${nameOf(legs[action.next])}. ${anyone}`
          : `What it couldn’t take is ready to move into ${nameOf(legs[action.next])}. ${anyone}`,
      };
    }
    case "roll":
      return { h: `${nameAtStart(legs[action.leg])} has closed.`, lead: `What it couldn’t take is ready to collect. ${anyone}` };
    case "skip":
      return {
        h: `${nameAtStart(legs[action.leg])} closed before your money reached it.`,
        lead: `It gets skipped, and your money goes on to the next pick. ${anyone}`,
      };
    case "sweep":
      return {
        h: `${money(vault)} is ready to come back to you.`,
        lead: `${route.stopped ? "You stopped these picks." : "Your picks are finished."} ${anyone}`,
      };
    case "done": {
      const home = homeOf(view);
      const kept = legs.filter((l) => keptBy(l) > 0n);
      const parts = kept.map((l, i) => `${i === 0 ? nameAtStart(l) : nameOf(l)} kept ${money(keptBy(l))}`);
      const said = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
      const open = kept.filter((l) => !(l.claimed !== undefined && l.claimed > 0n));
      const their = kept.length === 1 ? "Its" : "Their";
      const tokens = !kept.length
        ? ""
        : open.length === 0
          ? ` ${their} tokens are in your wallet.`
          : open.length === kept.length
            ? ` ${their} tokens are yours to claim.`
            : ` ${open.map(nameOf).join(" and ")}’s tokens are yours to claim.`;
      // First what reached founders, then what each kept and what came back.
      const reached = kept.reduce((sum, l) => sum + keptBy(l), 0n);
      if (reached === 0n)
        return {
          h: `All ${money(home > 0n ? home : route.initialDeposit)} came back to you.`,
          lead: route.stopped ? "You stopped these picks, so no raise kept any of it." : "No raise kept any of it.",
        };
      const back = home > 0n ? ` ${money(home)} came back to you.` : "";
      return {
        h: `${money(reached)} of your ${money(route.initialDeposit)} reached ${COUNT[kept.length] ?? kept.length} ${kept.length === 1 ? "raise" : "raises"}.`,
        lead: `${route.stopped ? "You stopped these picks. " : ""}${said}.${back}${tokens}`,
      };
    }
  }
}

// The drawing

const d = (units: bigint) => toDollars(units);

/** Where a raise stands, short for a phone or in full. */
function standingLine(l: LegView, short: boolean): string {
  const total = l.presale.totalDeposit;
  const cap = l.presale.presaleMaximumCap;
  const min = l.presale.presaleMinimumCap;
  if (total > cap) return `${times(total, cap)} times over`;
  if (total >= min) return short ? "Goal reached" : `Passed its ${money(min, { short: true })} goal`;
  return short ? `${money(min - total, { short: true })} to go` : `${money(total, { short: true })} of ${money(min, { short: true })}`;
}

/** The backer's own money, however small a share of the raise, stays a thin amber layer you can see. */
const seen = (m: number) => (m > 0 ? Math.max(m, 0.006) : 0);

function bowlOf(view: RouteView, l: LegView): PickBowl {
  const cap = d(l.presale.presaleMaximumCap);
  const total = d(l.presale.totalDeposit);
  const dep = d(l.leg.deposited);
  const kept = d(keptBy(l));
  const refunded = d(l.leg.refunded);
  const last = l.index === view.legs.length - 1;
  const later = view.legs.slice(l.index + 1).find((m) => m.leg.status !== LegStatus.Pending && m.leg.status !== LegStatus.Skipped);
  const head: (short: boolean) => Line[] = () => [{ words: nameAtStart(l), size: 25, w: 560, c: INK }];
  const soft = (words: string): Line => ({ words, size: 19, c: SLATE });
  const mine = (words: string): Line => ({ words, size: 20, w: 560, c: DEEP });
  const rolled = (k: number): Line[] =>
    refunded > 0.004 && (later || last || finished(view)) ? [mine(`${cents(refunded * k)} ${last || !later ? "came back" : "rolled on"}`)] : [];
  switch (l.leg.status) {
    case LegStatus.Pending:
    case LegStatus.Skipped:
      return {
        o: clamp(total / cap),
        m: 0,
        passed: false,
        lines: (_, short) => [
          ...head(short),
          soft(l.leg.status === LegStatus.Skipped ? "Skipped" : view.route.stopped ? "Not reached" : standingLine(l, short)),
        ],
      };
    case LegStatus.Active: {
      const full = Math.min(1, total / cap);
      const m = seen(total > 0 ? (dep / total) * full : 0);
      return {
        o: total > 0 ? Math.min(((total - dep) / total) * full, 1 - m) : 0,
        m,
        passed: false,
        lines: (k, short) => [...head(short), soft(standingLine(l, short)), mine(`Holds ${cents(dep * k)}${short ? "" : " of yours"}`)],
      };
    }
    case LegStatus.Settled: {
      const held = Math.min(total, cap);
      const m = seen(clamp(kept / cap));
      return {
        o: Math.min(clamp((held - kept) / cap), 1 - m),
        m,
        passed: refunded > 0.004,
        lines: (k, short) => [
          ...head(short),
          soft(short ? `Closed, ${clock(closesAt(l))}` : `Closed at ${clock(closesAt(l))}`),
          mine(`Kept ${cents(kept)}${short ? "" : " of yours"}`),
          ...rolled(k),
        ],
      };
    }
    case LegStatus.Failed:
      return {
        o: clamp((total - dep) / cap),
        m: 0,
        passed: refunded > 0.004,
        lines: (k, short) => [...head(short), soft(short ? "Missed its goal" : `Missed its ${money(l.presale.presaleMinimumCap, { short: true })} goal`), ...rolled(k)],
      };
    case LegStatus.Withdrawn:
      return { o: clamp((total - dep) / cap), m: 0, passed: false, lines: (_, short) => [...head(short), soft(short ? "Taken back" : "You took it back out")] };
  }
}

/** The drawing for a route as it stands. */
export function pictureOf(view: RouteView, now: number): Picture {
  const deposit = d(view.route.initialDeposit);
  const action = actionOf(view, now);
  const done = finished(view);
  let home: Picture["home"];
  if (done && view.vault === 0n) {
    const back = d(homeOf(view));
    home = {
      m: deposit > 0 ? clamp((back / deposit) * 0.85, 0, 0.9) : 0,
      op: 1,
      lines: (k) => [
        { words: "Back to you", size: 22, w: 560, c: INK },
        { words: cents(back * k), size: 21, w: 520, c: DEEP },
      ],
    };
  } else if (action.kind === "sweep" || (done && view.vault > 0n)) {
    const back = d(view.vault);
    home = {
      m: 0,
      op: 0.75,
      lines: (k) => [
        { words: "On its way back", size: 22, w: 560, c: INK },
        { words: cents(back * k), size: 21, w: 520, c: DEEP },
      ],
    };
  } else home = { m: 0, op: 0.5, lines: () => [{ words: "Your wallet, waiting", size: 20, c: SLATE }] };
  return { legs: view.legs.map((l) => bowlOf(view, l)), home };
}

/**
 * The roll the page just saw, if one happened between two reads of the same
 * route: a pick that was open has closed and sent money on.
 */
export function rollBetween(was: RouteView, now: RouteView, at: number): Roll | undefined {
  if (was.address !== now.address || was.legs.length !== now.legs.length) return undefined;
  const from = now.legs.findIndex(
    (l, i) =>
      was.legs[i].leg.status === LegStatus.Active &&
      (l.leg.status === LegStatus.Settled || l.leg.status === LegStatus.Failed) &&
      l.leg.refunded > 0n
  );
  if (from < 0) return undefined;
  return { before: pictureOf(was, at), from, to: targetOf(now, from) };
}

/** Where the money from pick `from` went: the next pick it entered, or home. */
function targetOf(view: RouteView, from: number): number {
  const to = view.legs.findIndex((l, i) => i > from && l.leg.status !== LegStatus.Pending && l.leg.status !== LegStatus.Skipped);
  return to < 0 ? view.legs.length : to;
}

/** The latest roll on a route, rebuilt from where it stands now, to play again. */
export function lastRoll(view: RouteView, at: number): Roll | undefined {
  let from = -1;
  view.legs.forEach((l, i) => {
    if ((l.leg.status === LegStatus.Settled || l.leg.status === LegStatus.Failed) && l.leg.refunded > 0n) from = i;
  });
  if (from < 0) return undefined;
  const to = targetOf(view, from);
  const legs = view.legs.map((l, i) => {
    if (i === from) return { ...l, leg: { ...l.leg, status: LegStatus.Active, refunded: 0n } };
    if (i === to)
      return {
        ...l,
        leg: { ...l.leg, status: LegStatus.Pending, deposited: 0n, refunded: 0n },
        presale: { ...l.presale, totalDeposit: l.presale.totalDeposit - l.leg.deposited },
      };
    return l;
  });
  // Before the roll the route was still at `from`, with nothing yet on its way home.
  const before: RouteView = { ...view, legs, vault: 0n, route: { ...view.route, current: from, stopped: false } };
  return { before: pictureOf(before, at), from, to };
}

// The timeline

export type Part = string | { mine: string };

export interface Entry {
  key: string;
  state: "done" | "now" | "todo" | "grey";
  time: string;
  text: Part[];
  tx?: Signature;
  /** The pick whose tokens can be claimed here. */
  claim?: number;
  claimed?: boolean;
  /** Where the stop button goes. */
  stop?: boolean;
}

/** "1:05:00 PM" for a step that has happened, to the second, as on the explorer. */
function stamp(unix: number): string {
  const d = new Date(unix * 1000);
  const today = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true }).replace(/\b(am|pm)\b/, (m) => m.toUpperCase());
  if (today) return time;
  return `${d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${time}`;
}

export function timeline(view: RouteView, steps: Step[] | undefined, now: number): Entry[] {
  const { route, legs, vault } = view;
  const find = (kind: Step["kind"], leg?: number) => steps?.find((s) => s.kind === kind && (leg === undefined || s.leg === leg));
  const out: Entry[] = [];
  const open = find("open");
  out.push({
    key: "open",
    state: "done",
    time: stamp(open?.time || Number(route.createdAt)),
    text: ["You deposited ", { mine: money(route.initialDeposit) }],
    tx: open?.signature,
  });
  legs.forEach((l, i) => {
    const enter = find("enter", i);
    const roll = find("roll", i);
    const name = nameAtStart(l);
    // An entry sent on its own, not with the deposit or a roll.
    if (enter && enter.signature !== open?.signature && !steps?.some((s) => s.kind === "roll" && s.signature === enter.signature))
      out.push({ key: `enter${i}`, state: "done", time: stamp(enter.time), text: [{ mine: money(l.leg.deposited) }, ` went into ${nameOf(l)}`], tx: enter.signature });
    switch (l.leg.status) {
      case LegStatus.Pending:
        if (!route.stopped)
          out.push({ key: `close${i}`, state: "todo", time: clock(closesAt(l)), text: [now < opensAt(l) ? `${name} opens, then closes` : `${name} closes`] });
        else out.push({ key: `close${i}`, state: "grey", time: clock(closesAt(l)), text: [`${name}: not reached, because you stopped first`] });
        break;
      case LegStatus.Active:
        out.push({ key: `close${i}`, state: "todo", time: clock(closesAt(l)), text: [now < closesAt(l) ? `${name} closes` : `${name} has closed`] });
        break;
      case LegStatus.Settled:
        out.push({
          key: `close${i}`,
          state: "done",
          time: stamp(closesAt(l)),
          text: [`${name} closed and kept `, { mine: money(keptBy(l)) }],
          // The same transaction moves the refund on; its link goes there.
          tx: l.leg.refunded > 0n && targetOf(view, i) < legs.length ? undefined : roll?.signature,
          claim: i,
          claimed: l.claimed !== undefined && l.claimed > 0n,
        });
        break;
      case LegStatus.Failed:
        out.push({
          key: `close${i}`,
          state: "done",
          time: stamp(closesAt(l)),
          text: [`${name} missed its goal, so it kept none of your money`],
          tx: targetOf(view, i) < legs.length ? undefined : roll?.signature,
        });
        break;
      case LegStatus.Skipped: {
        const skip = find("skip", i);
        out.push({ key: `close${i}`, state: "grey", time: clock(closesAt(l)), text: [`${name} was skipped: it closed before your money reached it`], tx: skip?.signature });
        break;
      }
      case LegStatus.Withdrawn: {
        const stop = find("stop", i);
        out.push({
          key: `close${i}`,
          state: "done",
          time: stop ? stamp(stop.time) : "",
          text: ["You stopped and took ", { mine: money(l.leg.deposited) }, ` back out of ${nameOf(l)}`],
          tx: stop?.signature,
        });
        break;
      }
    }
    // The refund moving on, in the same transaction as the next entry.
    if ((l.leg.status === LegStatus.Settled || l.leg.status === LegStatus.Failed) && l.leg.refunded > 0n) {
      const to = targetOf(view, i);
      if (to < legs.length)
        out.push({ key: `roll${i}`, state: "done", time: roll ? stamp(roll.time) : "", text: [{ mine: money(l.leg.refunded) }, ` rolled into ${nameOf(legs[to])}`], tx: roll?.signature });
    }
  });
  const sweep = find("sweep");
  if (finished(view) && vault === 0n) {
    const home = homeOf(view);
    if (home > 0n) out.push({ key: "home", state: "done", time: sweep ? stamp(sweep.time) : "", text: [{ mine: money(home) }, " came back to you"], tx: sweep?.signature });
  } else if (finished(view))
    out.push({ key: "home", state: "todo", time: "Next", text: [{ mine: money(vault) }, " comes back to your wallet"] });
  else {
    const last = legs[legs.length - 1];
    out.push({
      key: "home",
      state: "todo",
      time: "After that",
      text: [`Whatever ${legs.length > 1 ? nameOf(last) : "it"} can’t take comes back to you`],
      stop: true,
    });
  }
  // The latest step that has happened leads on to what has not.
  const firstTodo = out.findIndex((e) => e.state === "todo");
  if (firstTodo > 0 && out[firstTodo - 1].state === "done") out[firstTodo - 1].state = "now";
  return out;
}
