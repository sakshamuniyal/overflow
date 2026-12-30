/**
 * GET /health: 200 while the bot keeps finishing rounds, 503 once it has
 * stalled. The body says what it has done, for a dashboard or an uptime check.
 */
import http from "node:http";
import { log, reason } from "./log";

export const stats = {
  startedAt: new Date().toISOString(),
  wallet: "",
  /** When the last full round over every route finished. */
  lastRoundAt: 0,
  rounds: 0,
  routes: 0,
  finished: 0,
  sent: 0,
  /** Calls a simulation refused, usually because another bot got there first. */
  refused: 0,
  /** Rounds that stopped early on an error. */
  failedRounds: 0,
};

export function startHealth(port: number, pollMs: number) {
  if (port === 0) return;
  const server = http.createServer((req, res) => {
    if (req.method !== "GET" || req.url !== "/health") {
      res.writeHead(404).end();
      return;
    }
    // Healthy if a round finished within three poll intervals (a round can be slow on a busy RPC).
    const ok = stats.lastRoundAt > 0 && Date.now() - stats.lastRoundAt < 3 * pollMs + 30_000;
    res
      .writeHead(ok ? 200 : 503, { "content-type": "application/json" })
      .end(JSON.stringify({ ok, ...stats, lastRoundAt: stats.lastRoundAt ? new Date(stats.lastRoundAt).toISOString() : null }));
  });
  // A second bot on the same machine keeps running without its own health check.
  server.on("error", (e) => log("warn", "health check not started", { port, reason: reason(e) }));
  server.listen(port, () => log("info", "health check listening", { url: `http://localhost:${port}/health` }));
}
