"use client";
import { MiniBowl } from "@/components/MiniBowl";
import { Notice } from "@/components/Notice";
import { explorer, fetchRaises, type RaiseView } from "@/lib/chain";
import { duration, when } from "@/lib/format";
import { useChainNow, usePoll } from "@/lib/hooks";
import { phaseOf, raiseName, standing, type Phase } from "@/lib/raises";

const CLOSED_SHOWN = 6;

export function RaisesBoard() {
  const { data: raises, error, refresh } = usePoll(fetchRaises, 15_000, "raises");
  const now = useChainNow();

  if (!raises || now === undefined) {
    return error ? (
      <Unreachable onRetry={refresh} />
    ) : (
      <Notice className="mt-14">Reading the raises from devnet…</Notice>
    );
  }
  const open = raises.filter((r) => phaseOf(r, now) === "open").sort((a, b) => a.end - b.end);
  const upcoming = raises.filter((r) => phaseOf(r, now) === "upcoming").sort((a, b) => a.start - b.start);
  const closed = raises
    .filter((r) => phaseOf(r, now) === "closed")
    .sort((a, b) => b.end - a.end)
    .slice(0, CLOSED_SHOWN);

  return (
    <div className="mt-14">
      {error ? <Unreachable onRetry={refresh} stale /> : null}
      <section aria-labelledby="open-now">
        <h2 id="open-now" className="text-title">
          Open now
        </h2>
        {open.length > 0 ? (
          <RaiseList raises={open} phase="open" now={now} />
        ) : (
          <p className="mt-4 max-w-[52ch] text-slate">
            No raise is open right now. New test raises open every few hours, so come back soon.
          </p>
        )}
      </section>
      {upcoming.length > 0 && (
        <section aria-labelledby="opening" className="mt-14">
          <h2 id="opening" className="text-title">
            Opening soon
          </h2>
          <RaiseList raises={upcoming} phase="upcoming" now={now} />
        </section>
      )}
      {closed.length > 0 && (
        <section aria-labelledby="closed" className="mt-14">
          <h2 id="closed" className="text-title">
            Closed
          </h2>
          <RaiseList raises={closed} phase="closed" now={now} />
        </section>
      )}
    </div>
  );
}

function Unreachable({ onRetry, stale = false }: { onRetry: () => void; stale?: boolean }) {
  return (
    <Notice tone="problem" className={stale ? "mb-10" : "mt-14"}>
      {stale ? "Devnet stopped answering, so these figures may be out of date." : "Devnet can't be reached right now."} The
      page tries again every 15 seconds.{" "}
      <button type="button" onClick={onRetry} className="underline underline-offset-[0.24em]">
        Try now
      </button>
    </Notice>
  );
}

function RaiseList({ raises, phase, now }: { raises: RaiseView[]; phase: Phase; now: number }) {
  return (
    <ul className="mt-2">
      {raises.map((r) => (
        <li key={r.address} className="grid grid-cols-[74px_1fr] gap-x-5 py-5">
          <MiniBowl
            offered={r.offered}
            cap={r.cap}
            minimum={r.minimum}
            label={`${raiseName(r)}: ${r.offered > r.cap ? "over its cap" : r.offered < r.minimum ? "short of its minimum" : "between its minimum and cap"}`}
          />
          <div>
            <h3 className="flex flex-wrap items-baseline gap-x-4 text-body">
              <span className="font-[620]">{raiseName(r)}</span>
              <span className="tabular text-slate">{timing(r, phase, now)}</span>
            </h3>
            <p className="mt-1 max-w-[58ch] tabular">{standing(r, phase)}</p>
            <p className="mt-2 flex flex-wrap gap-x-6 text-caption">
              {phase === "open" && (
                <a href={`/new?pick=${r.address}`} className="py-1 underline underline-offset-[0.24em] hover:decoration-2">
                  Pick {raiseName(r)}
                </a>
              )}
              <a href={explorer.address(r.address)} className="py-1 text-slate underline underline-offset-[0.24em] hover:decoration-2">
                See it on Solana Explorer
              </a>
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function timing(r: RaiseView, phase: Phase, now: number): string {
  if (phase === "upcoming") return `Opens in ${duration(r.start - now)}`;
  if (phase === "open") return `Closes in ${duration(r.end - now)}, ${when(r.end)}`;
  return `Closed ${when(r.end)}`;
}
