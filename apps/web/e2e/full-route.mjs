/**
 * The full route in a real browser, against devnet: connect a test wallet,
 * get test money, pick raises, deposit with one signature, then find the
 * picks on My picks. Saves a screenshot of each step.
 *
 *   E2E_WALLET=/path/to/throwaway-key.json node apps/web/e2e/full-route.mjs
 *
 * BASE_URL (default http://localhost:3000), CHROMIUM (default "chromium"),
 * SHOTS (a folder for screenshots, default none), AMOUNT (default "1,000").
 * ONLY_PICKS=1 skips the deposit and only checks My picks for this wallet.
 * The key must be a throwaway devnet key: the test wallet signs without asking.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const KEY = process.env.E2E_WALLET;
if (!KEY) throw new Error("Set E2E_WALLET to a throwaway devnet key file.");
const key = JSON.parse(readFileSync(KEY, "utf8"));
const walletSource = readFileSync(new URL("./test-wallet.js", import.meta.url), "utf8");
const SHOTS = process.env.SHOTS;
const AMOUNT = process.env.AMOUNT ?? "1,000";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(path.join(tmpdir(), "overflow-e2e-"));
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(
  process.env.CHROMIUM ?? "chromium",
  ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${port}`, "--window-size=1280,1000", `--user-data-dir=${profile}`, "about:blank"],
  { stdio: "ignore" }
);

let ws;
let id = 0;
const pending = new Map();
const problems = [];
async function connect() {
  for (let i = 0; i < 80; i++) {
    await sleep(150);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r) => ws.addEventListener("open", r, { once: true }));
        ws.addEventListener("message", (e) => {
          const msg = JSON.parse(e.data);
          if (msg.id && pending.has(msg.id)) {
            pending.get(msg.id)(msg);
            pending.delete(msg.id);
          } else if (msg.method === "Runtime.exceptionThrown") {
            problems.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
          }
        });
        return;
      }
    } catch {}
  }
  throw new Error("Chromium did not start.");
}
const cdp = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const n = ++id;
    pending.set(n, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
async function js(expression) {
  const { result, exceptionDetails } = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}
async function shot(name) {
  if (!SHOTS) return;
  const { data } = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(data, "base64"));
}
/** Waits until `expression` is truthy in the page; returns its value. */
async function until(what, expression, ms = 30_000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await js(expression).catch(() => undefined);
    if (value) return value;
    if (Date.now() > end) {
      await shot(`failed-${what.replace(/\W+/g, "-")}`);
      throw new Error(`Timed out waiting for ${what}. Page says: ${await js("document.querySelector('main')?.innerText.slice(0, 600)")}`);
    }
    await sleep(500);
  }
}
const step = (text) => console.log(`- ${text}`);
const byText = (selector, text) =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}))`;

try {
  await connect();
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `window.__TEST_WALLET_KEY = ${JSON.stringify(key)};\n${walletSource}` });

  if (process.env.ONLY_PICKS) {
    step("open My picks and connect");
    await cdp("Page.navigate", { url: `${BASE}/route` });
    await until("the connect prompt", `Boolean(${byText("main button", "Connect a wallet")})`);
    await js(`${byText("main button", "Connect a wallet")}.click()`);
    await until("the wallet list", `Boolean(${byText("main button", "Test wallet")})`);
    await js(`${byText("main button", "Test wallet")}.click()`);
  } else {
  step("open Rank your raises");
  await cdp("Page.navigate", { url: `${BASE}/new` });
  await until("the open raises", "document.querySelectorAll('main input[type=checkbox]').length > 0", 45_000);
  await shot("1-raises");

  step("connect the test wallet");
  await js(`${byText("main button", "Connect a wallet")}.click()`);
  await until("the wallet list", `Boolean(${byText("main button", "Test wallet")})`);
  await js(`${byText("main button", "Test wallet")}.click()`);
  await until("the balance", "document.querySelector('#amount-help')?.textContent.includes('Your wallet has')");

  if (await js(`Boolean(${byText("main button", "Get test money")})`)) {
    step("get test money");
    await js(`${byText("main button", "Get test money")}.click()`);
    await until("the test money", "document.querySelector('#amount-help')?.textContent.includes('Sent ')", 60_000);
    await until("the new balance", `!${byText("main button", "Get test money")}`, 30_000);
  }

  step("pick the first two raises, in closing order");
  const picked = await js(`(() => {
    const boxes = [...document.querySelectorAll('main input[type=checkbox]')];
    for (const box of boxes.slice(0, 2)) if (!box.checked && !box.disabled) box.click();
    return boxes.filter((b) => b.checked).length;
  })()`);
  if (picked < 1) throw new Error("No raise could be picked.");

  step(`enter ${AMOUNT}`);
  await js(`(() => {
    const input = document.querySelector('#amount-input');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(input, ${JSON.stringify(AMOUNT)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await until("the forecast", "Boolean(document.querySelector('#forecast'))");
  await shot("2-ready");

  step("deposit with one signature");
  await until("the deposit button", `!${byText("main button", "Deposit")}?.disabled`);
  await js(`${byText("main button", "Deposit")}.click()`);
  const done = await until("the deposit to land", "document.querySelector('#done')?.textContent", 120_000);
  console.log(`  ${done}`);
  const signed = await js("window.__TEST_WALLET_SIGNED ?? 0");
  if (signed !== 1) throw new Error(`Expected one signature, the wallet signed ${signed}.`);
  await shot("3-done");

  step("find the picks on My picks, with the wallet remembered");
  await cdp("Page.navigate", { url: `${BASE}/route` });
  }
  await until("the route", "Boolean(document.querySelector('[data-route]'))", 45_000);
  await shot("4-my-picks");
  console.log(`  ${(await js("document.querySelector('[data-route]').innerText")).split("\n").slice(0, 4).join(" | ")}`);

  if (problems.length) throw new Error(`The page threw:\n${problems.join("\n")}`);
  console.log("Full route: passed.");
} catch (e) {
  console.error(`Full route: FAILED. ${e.message}`);
  process.exitCode = 1;
} finally {
  ws?.close();
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
