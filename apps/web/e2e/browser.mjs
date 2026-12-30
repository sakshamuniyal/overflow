/**
 * A headless Chromium driven over the DevTools protocol, for the browser
 * tests. No test framework: each test is a plain script that exits non-zero
 * on failure.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS;
const walletSource = readFileSync(new URL("./test-wallet.js", import.meta.url), "utf8");
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Starts a browser. `wallet` installs the test wallet before every page:
 * { key: [64 numbers], reject?: true, chains?: [...] }.
 */
export async function open({ wallet, width = 1280, height = 1000 } = {}) {
  const profile = mkdtempSync(path.join(tmpdir(), "overflow-e2e-"));
  const port = 9400 + Math.floor(Math.random() * 400);
  const chrome = spawn(
    process.env.CHROMIUM ?? "chromium",
    ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${port}`, `--window-size=${width},${height}`, `--user-data-dir=${profile}`, "about:blank"],
    { stdio: "ignore" }
  );
  let ws;
  for (let i = 0; i < 80 && !ws; i++) {
    await sleep(150);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r) => ws.addEventListener("open", r, { once: true }));
      }
    } catch {}
  }
  if (!ws) throw new Error("Chromium did not start.");

  let id = 0;
  const pending = new Map();
  const problems = [];
  const listeners = new Map();
  ws.addEventListener("message", (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    } else if (msg.method === "Runtime.exceptionThrown") {
      problems.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    }
    for (const listener of listeners.get(msg.method) ?? []) listener(msg.params);
  });
  /** Calls `listener` with the params of every CDP event named `method`. */
  const on = (method, listener) => listeners.set(method, [...(listeners.get(method) ?? []), listener]);
  const cdp = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      pending.set(n, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  const js = async (expression) => {
    const { result, exceptionDetails } = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const shot = async (name) => {
    if (!SHOTS) return;
    const { data } = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(data, "base64"));
  };
  /** Waits until `expression` is truthy in the page; returns its value. Return booleans or strings, not elements. */
  const until = async (what, expression, ms = 30_000) => {
    const end = Date.now() + ms;
    for (;;) {
      const value = await js(expression).catch(() => undefined);
      if (value) return value;
      if (Date.now() > end) {
        await shot(`failed-${what.replace(/\W+/g, "-")}`);
        const said = await js("document.querySelector('main')?.innerText.slice(0, 800)").catch(() => "");
        throw new Error(`Timed out waiting for ${what}. Page says: ${said}`);
      }
      await sleep(400);
    }
  };
  const go = (url) => cdp("Page.navigate", { url: url.startsWith("http") ? url : `${BASE}${url}` });
  const close = async () => {
    ws.close();
    chrome.kill();
    await sleep(300);
    rmSync(profile, { recursive: true, force: true });
  };

  await cdp("Page.enable");
  await cdp("Runtime.enable");
  // Headless Chromium marks a page hidden after a few seconds, which pauses
  // the pages' timed reads. A person looking at the page sees it visible.
  await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
  if (wallet) {
    const options = { reject: Boolean(wallet.reject), chains: wallet.chains ?? ["solana:devnet"] };
    await cdp("Page.addScriptToEvaluateOnNewDocument", {
      source: `window.__TEST_WALLET_KEY = ${JSON.stringify(wallet.key)};\nwindow.__TEST_WALLET = ${JSON.stringify(options)};\n${walletSource}`,
    });
  }
  return { cdp, on, js, until, shot, go, close, problems };
}

/** A page expression for the first `selector` whose text starts with `text`. */
export const byText = (selector, text) =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}))`;

/** Types into a React-controlled input. */
export const typeInto = (selector, value) => `(() => {
  const input = document.querySelector(${JSON.stringify(selector)});
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
  input.dispatchEvent(new Event('input', { bubbles: true }));
})()`;

export const readKey = (file) => JSON.parse(readFileSync(file, "utf8"));
export const step = (text) => console.log(`- ${text}`);
