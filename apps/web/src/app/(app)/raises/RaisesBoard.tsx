"use client";
/**
 * The four raises closing soonest, as bowls, nearest and biggest first; then
 * every other raise as a list. Each one can be picked and opens on Solana
 * Explorer. A bowl holds the raise's cap; its grey is what others offered.
 */
import { Fragment, useEffect, useRef } from "react";
import { Notice } from "@/components/Notice";
import { animate, bowl, reducedMotion, Spring } from "@/lib/glass";
import { explorer, fetchRaises, type RaiseView } from "@/lib/chain";
import { clock, countdown } from "@/lib/format";
import { useChainNow, usePoll } from "@/lib/hooks";
import { brief, noneOpen, phaseOf, raiseName, standing, type Phase } from "@/lib/raises";

const CLOSED_SHOWN = 6;
const NEAR = 4;
/** Rank your raises leaves out a raise closing sooner than this. */
const TOO_SOON = 60;

export function RaisesBoard() {
  const { data: raises, error, refresh } = usePoll(fetchRaises, 15_000, "raises");
  const now = useChainNow();

  if (!raises || now === undefined) {
    return error ? <Unreachable onRetry={refresh} /> : (
      <>
        <Notice className="board-note js-only">Reading the raises from devnet…</Notice>
        <p className="notice soft board-note no-js">
          The raises are read live from devnet, which needs JavaScript. Each one is also on Solana Explorer, under Meteora&rsquo;s presale program.
        </p>
      </>
    );
  }
  const open = raises.filter((r) => phaseOf(r, now) === "open").sort((a, b) => a.end - b.end);
  const upcoming = raises.filter((r) => phaseOf(r, now) === "upcoming").sort((a, b) => a.start - b.start);
  const closed = raises
    .filter((r) => phaseOf(r, now) === "closed")
    .sort((a, b) => b.end - a.end)
    .slice(0, CLOSED_SHOWN);
  const near = open.slice(0, NEAR);
  const later = open.slice(NEAR);

  return (
    <>
      {error ? <Unreachable onRetry={refresh} stale /> : null}
      {near.length > 0 ? (
        <section aria-label="Closing soonest" className="near">
          {/* Each bowl, then its own caption: on a phone they stack in this order; wide, each takes its own row and column. */}
          {near.map((r, i) => (
            <Fragment key={r.address}>
              <Cup r={r} i={i} />
              <Caption r={r} i={i} now={now} />
            </Fragment>
          ))}
        </section>
      ) : (
        <section aria-label="Open now" className="empty-board">
          <svg viewBox="0 0 420 262" aria-hidden="true" dangerouslySetInnerHTML={{ __html: bowl({ x: 210, y: 38, r: 203 }) }} />
          <p className="lead">{noneOpen(raises, now)}</p>
        </section>
      )}
      {later.length > 0 && <List title="Closing later" raises={later} phase="open" now={now} />}
      {upcoming.length > 0 && <List title="Opening soon" raises={upcoming} phase="upcoming" now={now} />}
      {closed.length > 0 && <List title="Closed" raises={closed} phase="closed" now={now} />}
    </>
  );
}

function Unreachable({ onRetry, stale = false }: { onRetry: () => void; stale?: boolean }) {
  return (
    <Notice tone="problem" className="board-note">
      {stale ? "Devnet stopped answering, so these figures may be out of date." : "Devnet can’t be reached right now."} The page
      tries again every 15 seconds.{" "}
      <button type="button" onClick={onRetry} className="link">
        Try now
      </button>
    </Notice>
  );
}

const fillOf = (r: RaiseView) => Math.min(1, Number(r.offered) / Number(r.cap));
/** Over its cap, the bowl domes and spills: `over` is how many times its cap it has been offered. */
const cupArt = (r: RaiseView, tip = 0) => bowl({ x: 210, y: 38, r: 203, o: fillOf(r), over: Number(r.offered) / Number(r.cap), tip });

/** A bowl that sways when the pointer comes to it, then settles. */
function Cup({ r, i }: { r: RaiseView; i: number }) {
  const svg = useRef<SVGSVGElement>(null);
  const tip = useRef(new Spring(0, 55, 4.5));
  const stop = useRef<() => void>(undefined);
  const fill = fillOf(r);
  useEffect(() => {
    // New figures from devnet: redraw at rest, unless it is swaying.
    if (!stop.current && svg.current) svg.current.innerHTML = cupArt(r);
  }, [fill, r]);
  useEffect(() => () => stop.current?.(), []);
  const sway = () => {
    if (reducedMotion()) return;
    tip.current.v += 38;
    stop.current ??= animate((dt) => {
      const going = tip.current.step(dt);
      if (svg.current) svg.current.innerHTML = cupArt(r, tip.current.x);
      if (!going) stop.current = undefined;
      return going;
    });
  };
  return (
    <div className={`cup${i ? "" : " big"}`} data-cup={r.address} style={{ gridRow: 1, gridColumn: i + 1, paddingBottom: `calc(${i * 17} * var(--u))` }} onPointerEnter={sway} aria-hidden="true">
      <svg ref={svg} viewBox="0 0 420 262" dangerouslySetInnerHTML={{ __html: cupArt(r) }} />
    </div>
  );
}

function Caption({ r, i, now }: { r: RaiseView; i: number; now: number }) {
  const soon = r.end - now <= TOO_SOON;
  const pick = soon ? (
    <span className="soft">Closing now, too soon to pick</span>
  ) : (
    <a href={`/new?pick=${r.address}`} className={i ? "strong" : "btn"}>
      Pick {raiseName(r)}
    </a>
  );
  return (
    <div className={`cap${i ? "" : " big"}`} data-cap={r.address} style={{ gridRow: 2, gridColumn: i + 1 }}>
      {i === 0 ? (
        <>
          <h2>{raiseName(r)}</h2>
          <p className="when n">
            Closes in <b className="strong">{countdown(r.end - now)}</b>
          </p>
          <p className="soft n">{standing(r, "open")}</p>
          <div className="acts" style={{ marginTop: "var(--s3)" }}>
            {pick}
            <a href={explorer.address(r.address)}>See it on Solana Explorer</a>
          </div>
        </>
      ) : (
        <>
          <h3>{raiseName(r)}</h3>
          <p className="n">Closes {clock(r.end)}</p>
          <p className="soft n">{brief(r, "open")}</p>
          <p className="cap-links">
            {pick}
            <a href={explorer.address(r.address)} className="soft" aria-label={`See ${raiseName(r)} on Solana Explorer`}>
              Explorer
            </a>
          </p>
        </>
      )}
    </div>
  );
}

function List({ title, raises, phase, now }: { title: string; raises: RaiseView[]; phase: Phase; now: number }) {
  return (
    <section aria-label={title} className="later-block">
      <h2>{title}</h2>
      <ul className="later n">
        {raises.map((r) => (
          <li key={r.address}>
            <span className="when-col">{timing(r, phase)}</span>
            <b className="strong">{raiseName(r)}</b>
            <span className="soft st">{phase === "closed" ? standing(r, phase) : brief(r, phase)}</span>
            <span className="acts">
              {phase === "open" && r.end - now > TOO_SOON && <a href={`/new?pick=${r.address}`}>Pick {raiseName(r)}</a>}
              <a href={explorer.address(r.address)} className={phase === "open" ? "soft" : undefined} aria-label={`See ${raiseName(r)} on Solana Explorer`}>
                Explorer
              </a>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The time that matters under each heading: when it closes or closed, or when it opens. The heading says which. */
function timing(r: RaiseView, phase: Phase): string {
  return clock(phase === "upcoming" ? r.start : r.end);
}
