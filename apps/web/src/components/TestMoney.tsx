"use client";
import { useCallback, useState } from "react";
import { explorer } from "@/lib/chain";
import { money } from "@/lib/format";

export interface TestMoney {
  kind: "idle" | "asking" | "done" | "problem";
  text?: string;
  signature?: string;
  ask: () => void;
}

/**
 * Asks the site’s faucet for $20,000 in test dollars, plus devnet SOL for fees
 * if the wallet has almost none. The answer is kept here, above the button, so
 * "Sent …" stays on screen after the new balance hides the button.
 */
export function useTestMoney(wallet: string | undefined, onDone: () => void): TestMoney {
  const [state, setState] = useState<Omit<TestMoney, "ask">>({ kind: "idle" });
  const ask = useCallback(async () => {
    if (!wallet) return;
    setState({ kind: "asking" });
    try {
      const res = await fetch("/api/test-money", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string; signature?: string; dollars?: string; sol?: string };
      if (!res.ok) {
        setState({ kind: "problem", text: body.message ?? "The faucet didn’t answer. Try again in a minute." });
        return;
      }
      const got = [
        body.dollars && body.dollars !== "0" ? `${money(BigInt(body.dollars))} in test dollars` : "",
        body.sol && body.sol !== "0" ? `${Number(body.sol) / 1e9} devnet SOL for fees` : "",
      ].filter(Boolean);
      setState({ kind: "done", text: `Sent ${got.join(" and ")}.`, signature: body.signature });
      onDone();
    } catch {
      setState({ kind: "problem", text: "The faucet can’t be reached right now. Check your connection and try again." });
    }
  }, [wallet, onDone]);
  return { ...state, ask };
}

export function TestMoneyButton({ money: m }: { money: TestMoney }) {
  return (
    <div>
      <button type="button" disabled={m.kind === "asking"} onClick={m.ask} className="link strong">
        {m.kind === "asking" ? "Sending test money…" : "Get test money"}
      </button>
    </div>
  );
}

/** What the faucet said. Stays after the balance updates. */
export function TestMoneyNote({ money: m }: { money: TestMoney }) {
  if (!m.text) return null;
  return (
    <p role={m.kind === "problem" ? "alert" : "status"} className={m.kind === "problem" ? "strong" : "soft"}>
      {m.text}{" "}
      {m.signature && <a href={explorer.tx(m.signature)}>See it on Solana Explorer</a>}
    </p>
  );
}
