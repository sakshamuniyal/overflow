"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { chainOffset } from "./chain";

/** The chain’s clock in unix seconds, ticking every second. Undefined until it has been read once. */
export function useChainNow(): number | undefined {
  const [offset, setOffset] = useState<number>();
  const [, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    const read = () =>
      chainOffset()
        .then((o) => live && setOffset(o))
        .catch(() => live && setOffset((o) => o ?? 0));
    read();
    const tick = setInterval(() => setTick((t) => t + 1), 1_000);
    const again = setInterval(read, 60_000);
    return () => {
      live = false;
      clearInterval(tick);
      clearInterval(again);
    };
  }, []);
  return offset === undefined ? undefined : Date.now() / 1000 + offset;
}

export interface Polled<T> {
  data: T | undefined;
  /** Set once several reads in a row have failed; `data` keeps the last good value. */
  error: unknown;
  refresh: () => void;
}

/** Public devnet refuses a request now and then when it is busy. The page says
 * it is not answering only after this many failed reads in a row. */
const FAILURES_BEFORE_ERROR = 3;

/** Reads `load` now and every `ms`, and again on `refresh()`. The timed reads pause while the tab is hidden,
 * and wait while the last read is still going. */
export function usePoll<T>(load: (() => Promise<T>) | undefined, ms: number, key: string): Polled<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [failures, setFailures] = useState(0);
  const [round, setRound] = useState(0);
  const latest = useRef(load);
  latest.current = load;

  useEffect(() => {
    setData(undefined);
    setError(undefined);
    setFailures(0);
  }, [key]);

  useEffect(() => {
    const run = latest.current;
    if (!run) return;
    let live = true;
    let reading = false;
    const read = (force = false) => {
      if ((document.hidden || reading) && !force) return;
      reading = true;
      run()
        .then(
          (d) => {
            if (!live) return;
            setData(d);
            setError(undefined);
            setFailures(0);
          },
          (e) => {
            if (!live) return;
            setError(e ?? new Error("failed"));
            setFailures((n) => n + 1);
          }
        )
        .finally(() => {
          reading = false;
        });
    };
    // The first read, and the one after refresh(), happen even in a hidden tab:
    // a wallet's window may cover the page just as a transaction lands.
    read(true);
    const tick = () => read();
    const id = setInterval(tick, ms);
    document.addEventListener("visibilitychange", tick);
    return () => {
      live = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [key, ms, round]);

  const refresh = useCallback(() => setRound((r) => r + 1), []);
  return { data, error: failures >= FAILURES_BEFORE_ERROR ? error : undefined, refresh };
}
