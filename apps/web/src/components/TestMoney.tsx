"use client";
import { useState } from "react";
import { explorer } from "@/lib/chain";
import { money } from "@/lib/format";

/** Asks the site’s faucet for $20,000 in test dollars, plus devnet SOL for fees if the wallet has almost none. */
export function TestMoneyButton({ wallet, onDone }: { wallet: string; onDone: () => void }) {
  const [state, setState] = useState<{ kind: "idle" | "asking" | "done" | "problem"; text?: string; signature?: string }>({ kind: "idle" });
  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={state.kind === "asking"}
        onClick={async () => {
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
        }}
        className="min-h-11 py-2.5 text-body underline decoration-1 underline-offset-[0.24em] hover:decoration-2 disabled:opacity-60"
      >
        {state.kind === "asking" ? "Sending test money…" : "Get test money"}
      </button>
      {state.text && (
        <p role={state.kind === "problem" ? "alert" : "status"} className={`mt-2 text-caption ${state.kind === "problem" ? "font-[620]" : "text-slate"}`}>
          {state.text}{" "}
          {state.signature && (
            <a href={explorer.tx(state.signature)} className="underline underline-offset-[0.24em]">
              See it on Solana Explorer
            </a>
          )}
        </p>
      )}
    </div>
  );
}
