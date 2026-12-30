// Rank your raises: ticking a raise never moves the rows below it (at 1280,
// 390 and 320 px); on phones a bar after a pick jumps to the panel below the
// rows; and "Get test money" sits under the message whenever the amount is
// more than the wallet holds.
//
//   BASE_URL=http://localhost:3000 node apps/web/e2e/rank-raises.mjs
//   E2E_WALLET=/path/to/key.json ...   also checks test money: the wallet must hold less than $20,000,
//                                      and gets topped up to $20,000 by the site's faucet.
//
// For the rows, every raise in devnet's reply gets a twin that closes at the
// same moment, so the note for a clash shows too. Nothing is sent.
import { getAddressDecoder, getAddressEncoder } from "@solana/kit";
import { byText, open, readKey, sleep, step, typeInto } from "./browser.mjs";

const PRESALE = "presSVxnf9UU8jMxhgSMqaRwNiT36qeBdNeTRKjTdbj";
let failed = false;
const check = (ok, what) => {
  console.log(`  ${ok ? "ok" : "FAILED"}: ${what}`);
  if (!ok) failed = true;
};

/** The same address with its last byte changed: a raise that is not on chain. */
const twin = (address) => {
  const bytes = Uint8Array.from(getAddressEncoder().encode(address));
  bytes[31] ^= 0x5a;
  return getAddressDecoder().decode(bytes);
};

async function twinRaises(page) {
  page.on("Fetch.requestPaused", async ({ requestId, request, responseStatusCode }) => {
    try {
      const body = request.postData ?? "";
      if (responseStatusCode === 200 && body.includes('"getProgramAccounts"') && body.includes(PRESALE)) {
        const { body: raw, base64Encoded } = await page.cdp("Fetch.getResponseBody", { requestId });
        const json = JSON.parse(base64Encoded ? Buffer.from(raw, "base64").toString() : raw);
        json.result = json.result.flatMap((e) => [e, { ...e, pubkey: twin(e.pubkey) }]);
        await page.cdp("Fetch.fulfillRequest", {
          requestId,
          responseCode: 200,
          responseHeaders: [
            { name: "content-type", value: "application/json" },
            { name: "access-control-allow-origin", value: "*" },
          ],
          body: Buffer.from(JSON.stringify(json)).toString("base64"),
        });
        return;
      }
      await page.cdp("Fetch.continueRequest", { requestId });
    } catch {
      await page.cdp("Fetch.continueRequest", { requestId }).catch(() => {});
    }
  });
  await page.cdp("Fetch.enable", { patterns: [{ urlPattern: "*api.devnet.solana.com*", requestStage: "Response" }] });
}

const rows = `JSON.stringify([...document.querySelectorAll('main fieldset label')].map((l) => { const r = l.getBoundingClientRect(); return [Math.round(r.top + scrollY), Math.round(r.height)]; }))`;
const tick = (i) => `document.querySelectorAll('main fieldset label input')[${i}].click()`;
const shown = (i, text) =>
  `[...document.querySelectorAll('main fieldset label')[${i}].querySelectorAll('span')].some((s) => s.textContent.trim() === ${JSON.stringify(text)} && getComputedStyle(s).visibility === 'visible')`;

try {
  for (const width of [1280, 390, 320]) {
    step(`rows at ${width} px`);
    const page = await open({ width: Math.max(width, 500), height: 900 });
    if (width < 500) await page.cdp("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 2, mobile: true });
    await twinRaises(page);
    await page.go("/new");
    await page.until("the raises", "document.querySelectorAll('main fieldset label').length >= 4", 60_000);
    await sleep(500);
    const before = await page.js(rows);
    const count = JSON.parse(before).length;
    const after = [];
    for (const [i, what] of [[0, "tick the first"], [2, "tick another"], [0, "untick the first"], [2, "untick the other"]]) {
      await page.js(tick(i));
      await sleep(400);
      after.push([what, await page.js(rows)]);
      if (what === "tick the first") {
        check(await page.js(shown(0, "Your first pick")), `"Your first pick" shows on the ticked row`);
        check(await page.js(shown(1, "Closes with one of your picks.")), "its twin shows the clash note");
      }
    }
    for (const [what, now] of after) check(now === before, `${what}: all ${count} rows stay where they were`);

    // On phones the panel is below the rows: after a pick, a bar at the bottom jumps to it.
    const bar = "(() => { const b = document.querySelector('.jump .btn'); return b && getComputedStyle(b.parentElement).display !== 'none' ? b.textContent : ''; })()";
    check((await page.js(bar)) === "", "no bar before a pick");
    await page.js(tick(0));
    await page.js(tick(2));
    await sleep(500);
    if (width < 500) {
      check((await page.js(bar)) === "2 picked. See where your money goes", `after two picks the bar says "2 picked. See where your money goes"`);
      const box = JSON.parse(await page.js("JSON.stringify(document.querySelector('.jump').getBoundingClientRect())"));
      check(box.bottom <= 844 && box.top > 844 - 120, "it sits at the bottom of the screen");
      await page.js("document.querySelector('.jump .btn').click()");
      await sleep(1500);
      const top = await page.js("Math.round(document.querySelector('#panel').getBoundingClientRect().top)");
      check(top >= 0 && top < 100, `it jumps to the panel (panel top at ${top} px)`);
      check((await page.js(bar)) === "", "and hides while the panel is on screen");
      await page.js("scrollTo({ top: 0, behavior: 'instant' })");
      // Headless Chrome is slow to report what is on screen, so this waits up to 5 seconds.
      check(Boolean(await page.until("the bar again", bar, 5_000).catch(() => "")), "it comes back once the panel is off screen");
    } else check((await page.js(bar)) === "", "no bar on a wide screen, where the panel is beside the rows");
    await page.js(tick(0));
    await page.js(tick(2));
    await sleep(400);
    check((await page.js(bar)) === "", "no bar once nothing is picked");

    const wide = await page.js("document.documentElement.scrollWidth");
    check(wide <= width, `no sideways scroll (${wide} px)`);
    check(page.problems.length === 0, "no page errors");
    await page.close();
  }

  if (process.env.E2E_WALLET) {
    step("test money for a wallet holding less than the amount");
    const page = await open({ wallet: { key: readKey(process.env.E2E_WALLET) } });
    await page.go("/new");
    await page.until("connect", `Boolean(${byText("main button", "Connect")})`);
    await page.js(`${byText("main button", "Connect")}.click()`);
    await page.until("the wallet list", `Boolean(${byText("main button", "Test wallet")})`);
    await page.js(`${byText("main button", "Test wallet")}.click()`);
    await page.until("the balance", "document.querySelector('#amount-help')?.textContent.includes('Your wallet has')", 45_000);
    await page.js(typeInto("#amount-input", "20,000"));
    const message = await page.until("the message", "document.querySelector('#amount-help [role=alert]')?.textContent", 15_000);
    console.log(`  ${message}`);
    const under = await page.js(
      "(() => { const alert = document.querySelector('#amount-help [role=alert]'); const next = alert?.nextElementSibling; return Boolean(next?.querySelector('button')?.textContent === 'Get test money'); })()"
    );
    check(under, "the button is right under that message");
    check((await page.js(`[...document.querySelectorAll('main button')].filter((b) => b.textContent === 'Get test money').length`)) === 1, "only one test-money button");
    await page.js(`${byText("main button", "Get test money")}.click()`);
    console.log(`  ${await page.until("the test money", "[...document.querySelectorAll('#amount-help p')].find((p) => p.textContent.startsWith('Sent '))?.textContent", 60_000)}`);
    await page.until("the message to go", "!document.querySelector('#amount-help [role=alert]')", 45_000);
    check(true, "the message went once the wallet held enough");
    await page.until("the new balance", "document.querySelector('#amount-help')?.textContent.includes('Your wallet has $20,000.00')", 45_000);
    await sleep(3_000);
    const stays = "[...document.querySelectorAll('#amount-help p')].some((p) => p.textContent.startsWith('Sent ') && p.querySelector('a')?.textContent === 'See it on Solana Explorer')";
    check(await page.js(stays), "the Sent line and its explorer link stay after the balance updates");
    await page.js(typeInto("#amount-input", "25,000"));
    const over = await page.until("the message over $20,000", "document.querySelector('#amount-help [role=alert]')?.textContent", 15_000);
    console.log(`  ${over}`);
    check(over.includes("only tops a wallet up to $20,000") && !(await page.js(`Boolean(${byText("main button", "Get test money")})`)), "over $20,000: says so, and no button");
    check(page.problems.length === 0, "no page errors");
    await page.close();
  }
} catch (e) {
  failed = true;
  console.error(`FAILED. ${e.message}`);
}
console.log(failed ? "Rank your raises: FAILED." : "Rank your raises: passed.");
process.exitCode = failed ? 1 : 0;
