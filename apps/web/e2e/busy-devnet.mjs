// My picks while public devnet is busy: the test answers some or all of the
// page's devnet requests with 429 itself, as devnet does. Reads only: it sends
// nothing. The wallet needs picks in numbered test raises.
//
//   E2E_WALLET=/path/to/key.json BASE_URL=http://localhost:3000 node apps/web/e2e/busy-devnet.mjs
//
// Checks that raise names stay once read, that the raises list is read only
// for a missing name, that "Devnet stopped answering" waits for several failed
// reads in a row, and that a raise with no number reads "The raise at …".
import { byText, open, readKey, sleep, step } from "./browser.mjs";

if (!process.env.E2E_WALLET) throw new Error("Set E2E_WALLET to a throwaway devnet key file with picks.");
const key = readKey(process.env.E2E_WALLET);
const PRESALE = "presSVxnf9UU8jMxhgSMqaRwNiT36qeBdNeTRKjTdbj";
const STOPPED = "Devnet stopped answering";
const tooMany = Buffer.from(JSON.stringify({ jsonrpc: "2.0", error: { code: 429, message: "Too many requests" }, id: 1 })).toString("base64");

/** My picks on a fresh browser, connected, with every devnet request passing through `refuse`. */
async function openPicks() {
  const page = await open({ wallet: { key } });
  const counts = { requests: 0, raisesList: 0, refused: 0 };
  let refuse = () => false;
  page.on("Fetch.requestPaused", ({ requestId, request }) => {
    if (request.method !== "POST") return page.cdp("Fetch.continueRequest", { requestId }).catch(() => {});
    const body = request.postData ?? "";
    const raisesList = body.includes('"getProgramAccounts"') && body.includes(PRESALE);
    counts.requests++;
    if (raisesList) counts.raisesList++;
    if (refuse({ raisesList, n: counts.requests })) {
      counts.refused++;
      return page
        .cdp("Fetch.fulfillRequest", {
          requestId,
          responseCode: 429,
          responseHeaders: [
            { name: "content-type", value: "application/json" },
            { name: "access-control-allow-origin", value: "*" },
            { name: "retry-after", value: "10" },
          ],
          body: tooMany,
        })
        .catch(() => {});
    }
    return page.cdp("Fetch.continueRequest", { requestId }).catch(() => {});
  });
  await page.cdp("Fetch.enable", { patterns: [{ urlPattern: "*api.devnet.solana.com*", requestStage: "Request" }] });
  await page.go("/route");
  await page.until("connect", `Boolean(${byText("main button", "Connect")})`);
  await page.js(`${byText("main button", "Connect")}.click()`);
  await page.until("the wallet list", `Boolean(${byText("main button", "Test wallet")})`);
  await page.js(`${byText("main button", "Test wallet")}.click()`);
  return { page, counts, setRefuse: (f) => (refuse = f) };
}

const text = "document.querySelector('main')?.innerText ?? ''";
// Each pick's name, as the page lists it for screen readers.
const headings = `JSON.stringify([...document.querySelectorAll('[data-route] [data-leg-name]')].map((s) => s.textContent))`;

let failed = false;
const check = (ok, what) => {
  console.log(`  ${ok ? "ok" : "FAILED"}: ${what}`);
  if (!ok) failed = true;
};

/** Samples the page every 2 s for `ms`: names must stay, and the notice must not show. */
async function steady(page, ms) {
  let lost = 0;
  let notice = 0;
  for (const end = Date.now() + ms; Date.now() < end; await sleep(2_000)) {
    const said = await page.js(text);
    if (/the raise at/i.test(said)) lost++;
    if (said.includes(STOPPED)) notice++;
  }
  return { lost, notice };
}

try {
  step("a fresh page: names read once");
  let { page, counts, setRefuse } = await openPicks();
  await page.until("the picks", "document.querySelectorAll('[data-route]').length > 0", 45_000);
  await page.until("the names", `JSON.parse(${headings}).every((h) => /Raise \\d+$/.test(h))`, 30_000);
  const names = JSON.parse(await page.js(headings));
  console.log(`  ${names.length} picks: ${[...new Set(names)].join(", ")}`);
  const before = { ...counts };
  await sleep(40_000);
  check(counts.raisesList - before.raisesList === 0, `no raises-list reads in 40 s of polling (${counts.raisesList} in all, the first read)`);
  console.log(`  ${counts.requests - before.requests} devnet requests in those 40 s`);

  step("one request in three answered 429, for 70 s");
  setRefuse(({ n }) => n % 3 === 0);
  const some = await steady(page, 70_000);
  check(some.lost === 0, "every name stayed");
  check(some.notice === 0, `no "${STOPPED}" (${counts.refused} requests refused so far)`);

  step("every request answered 429");
  const t0 = Date.now();
  setRefuse(() => true);
  let lostWhileDown = 0;
  let shownAfter;
  while (Date.now() - t0 < 150_000) {
    const said = await page.js(text);
    if (/the raise at/i.test(said)) lostWhileDown++;
    if (said.includes(STOPPED)) {
      shownAfter = (Date.now() - t0) / 1000;
      break;
    }
    await sleep(1_000);
  }
  check(shownAfter !== undefined && shownAfter >= 25, `"${STOPPED}" shown only after several failed reads (${shownAfter ?? "never"} s)`);
  check(lostWhileDown === 0, "every name stayed while devnet refused everything");
  setRefuse(() => false);
  const t1 = Date.now();
  await page.until("the notice to go", `!(${text}).includes(${JSON.stringify(STOPPED)})`, 60_000);
  console.log(`  answering again: the notice went after ${((Date.now() - t1) / 1000).toFixed(0)} s`);
  check(page.problems.length === 0, `no page errors${page.problems.length ? `: ${page.problems.join(" | ")}` : ""}`);
  await page.close();

  step("a fresh page whose raises list is always refused: no numbers yet");
  ({ page, counts, setRefuse } = await openPicks());
  setRefuse(({ raisesList }) => raisesList);
  await page.until("the picks", "document.querySelectorAll('[data-route]').length > 0", 60_000);
  // The headline and the sentence under it, for each set of picks.
  const lines = JSON.parse(await page.js(`JSON.stringify([...document.querySelectorAll('[data-route] [data-said]')].map((p) => p.textContent))`));
  const nameless = lines.filter((l) => /raise at/i.test(l));
  console.log(`  ${nameless[0] ?? "(no line names a raise)"}`);
  check(nameless.length > 0 && nameless.every((l) => !/(^|\. )the raise at/.test(l)), 'a sentence starts "The raise at…", with a capital');
  setRefuse(() => false);
  const t2 = Date.now();
  await page.until("the names once the list answers", `JSON.parse(${headings}).every((h) => /Raise \\d+$/.test(h))`, 90_000);
  console.log(`  names back ${((Date.now() - t2) / 1000).toFixed(0)} s after the list answered`);
  check(page.problems.length === 0, "no page errors");
  await page.close();
} catch (e) {
  failed = true;
  console.error(`FAILED. ${e.message}`);
}
console.log(failed ? "Busy devnet: FAILED." : "Busy devnet: passed.");
process.exitCode = failed ? 1 : 0;
