/**
 * The full route in a real browser, against devnet: connect a test wallet,
 * get test money, pick raises, deposit with one signature, then find the
 * picks on My picks with the wallet remembered. While the money waits in the
 * first raise, My picks says the page can be closed and the tab counts down.
 *
 *   E2E_WALLET=/path/to/throwaway-key.json node apps/web/e2e/full-route.mjs
 *
 * BASE_URL (default http://localhost:3000), CHROMIUM (default "chromium"),
 * SHOTS (a folder for screenshots), AMOUNT (default "1,000").
 * ONLY_PICKS=1 skips the deposit and only checks My picks for this wallet.
 * The key must be a throwaway devnet key: the test wallet signs without asking.
 */
import { byText, open, readKey, step, typeInto } from "./browser.mjs";

if (!process.env.E2E_WALLET) throw new Error("Set E2E_WALLET to a throwaway devnet key file.");
const AMOUNT = process.env.AMOUNT ?? "1,000";
const page = await open({ wallet: { key: readKey(process.env.E2E_WALLET) } });
const { js, until, shot, go } = page;

async function connectFromPage() {
  await until("the connect prompt", `Boolean(${byText("main button", "Connect")})`);
  await js(`${byText("main button", "Connect")}.click()`);
  await until("the wallet list", `Boolean(${byText("main button", "Test wallet")})`);
  await js(`${byText("main button", "Test wallet")}.click()`);
}

try {
  if (process.env.ONLY_PICKS) {
    step("open My picks and connect");
    await go("/route");
    await connectFromPage();
  } else {
    step("open Rank your raises");
    await go("/new");
    await until("the open raises", "document.querySelectorAll('main input[type=checkbox]').length > 0", 45_000);
    await shot("1-raises");

    step("connect the test wallet");
    await connectFromPage();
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
    await js(typeInto("#amount-input", AMOUNT));
    await until("the forecast", "Boolean(document.querySelector('#forecast'))");
    await shot("2-ready");

    step("deposit with one signature");
    await until("the deposit button", `!${byText("main button", "Deposit")}?.disabled`);
    await js(`${byText("main button", "Deposit")}.click()`);
    console.log(`  ${await until("the deposit to land", "document.querySelector('#done')?.textContent", 120_000)}`);
    const signed = await js("window.__TEST_WALLET_SIGNED ?? 0");
    if (signed !== 1) throw new Error(`Expected one signature, the wallet signed ${signed}.`);
    await shot("3-done");

    step("find the picks on My picks, with the wallet remembered");
    await go("/route");
  }
  await until("the route", "Boolean(document.querySelector('[data-route]'))", 45_000);
  await shot("4-my-picks");
  console.log(`  ${(await js("document.querySelector('[data-route]').innerText")).split("\n").filter(Boolean).slice(0, 2).join(" | ")}`);

  if (!process.env.ONLY_PICKS) {
    step("while the money waits in the raise: the line, and the countdown in the tab");
    await until("the waiting line", "document.querySelector('[data-route] .away')?.textContent === 'You can close this page. Your refund moves without you.'", 30_000);
    const first = await until("the tab's countdown", "/^\\d+:\\d\\d(:\\d\\d)? to go, Raise \\d+$/.test(document.title) && document.title", 15_000);
    await new Promise((r) => setTimeout(r, 2_100));
    const later = await js("document.title");
    const left = (t) => t.split(" ")[0].split(":").reduce((a, n) => a * 60 + Number(n), 0);
    if (!(left(later) < left(first) && later.endsWith(first.slice(first.indexOf(" to go,"))))) throw new Error(`The tab's countdown didn't count down: "${first}", then "${later}".`);
    console.log(`  the tab says "${first}", then "${later}"`);
  }

  if (page.problems.length) throw new Error(`The page threw:\n${page.problems.join("\n")}`);
  console.log("Full route: passed.");
} catch (e) {
  console.error(`Full route: FAILED. ${e.message}`);
  process.exitCode = 1;
} finally {
  await page.close();
}
