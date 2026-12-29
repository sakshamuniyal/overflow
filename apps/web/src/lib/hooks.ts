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
  /** Set when the last read failed; `data` keeps the last good value. */
  error: unknown;
  refresh: () => void;
}

/** Reads `load` now and every `ms`, and again on `refresh()`. The timed reads pause while the tab is hidden. */
export function usePoll<T>(load: (() => Promise<T>) | undefined, ms: number, key: string): Polled<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [round, setRound] = useState(0);
  const latest = useRef(load);
  latest.current = load;

  useEffect(() => {
    setData(undefined);
    setError(undefined);
  }, [key]);

  useEffect(() => {
    const run = latest.current;
    if (!run) return;
    let live = true;
    const read = (force = false) => {
      if (document.hidden && !force) return;
      run().then(
        (d) => {
          if (!live) return;
          setData(d);
          setError(undefined);
        },
        (e) => live && setError(e ?? new Error("failed"))
      );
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
  return { data, error, refresh };
}
