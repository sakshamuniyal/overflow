/**
 * The states a visitor can meet besides the happy path, each checked in a
 * real browser: no wallet, a wallet on another network, too little test
 * money, a signature refused in the wallet, and devnet out of reach.
 * Nothing here sends a transaction.
 *
 *   E2E_WALLET=/path/to/throwaway-key.json node apps/web/e2e/states.mjs
 */
import { byText, open, readKey, step, typeInto } from "./browser.mjs";

if (!process.env.E2E_WALLET) throw new Error("Set E2E_WALLET to a throwaway devnet key file.");
const key = readKey(process.env.E2E_WALLET);
let failed = 0;

async function check(name, wallet, run) {
  step(name);
  const page = await open({ wallet });
  try {
    await run(page);
    if (page.problems.length) throw new Error(`The page threw:\n${page.problems.join("\n")}`);
  } catch (e) {
    failed++;
    console.error(`  FAILED: ${e.message}`);
  } finally {
    await page.close();
  }
}

async function connect({ js, until }) {
  await until("the connect prompt", `Boolean(${byText("main button", "Connect")})`);
  await js(`${byText("main button", "Connect")}.click()`);
  await until("the wallet list", `Boolean(${byText("main button", "Test wallet")})`);
  await js(`${byText("main button", "Test wallet")}.click()`);
}

await check("no wallet in the browser", undefined, async ({ go, js, until, shot }) => {
  await go("/new");
  await until("the connect prompt", `Boolean(${byText("main button", "Connect")})`);
  await js(`${byText("main button", "Connect")}.click()`);
  await until("the no-wallet line", "document.querySelector('main').innerText.includes('No Solana wallet in this browser')");
  await shot("state-no-wallet");
});

await check("a wallet on another network", { key, chains: ["solana:mainnet"] }, async (page) => {
  await page.go("/new");
  await connect(page);
  await page.until("the network line", "document.querySelector('main').innerText.includes('set up for devnet')");
  await page.shot("state-wrong-network");
});

await check("more than the wallet holds", { key }, async (page) => {
  await page.go("/new");
  await page.until("the open raises", "document.querySelectorAll('main input[type=checkbox]').length > 0", 45_000);
  await connect(page);
  await page.until("the balance", "document.querySelector('#amount-help')?.textContent.includes('Your wallet has')");
  await page.js("document.querySelector('main input[type=checkbox]:not(:checked)')?.click()");
  await page.js(typeInto("#amount-input", "9,999,999"));
  // Under $20,000 the wallet is offered test money; at $20,000 or more it is told test money stops there.
  await page.until("the too-much line", "/Enter less(, or get more test money)?\\./.test(document.querySelector('#amount-help [role=alert]')?.innerText ?? '')");
  const disabled = await page.js(`${byText("main button", "Deposit")}.disabled`);
  if (!disabled) throw new Error("The deposit button should be off.");
  await page.shot("state-no-funds");
});

await check("a signature refused in the wallet", { key, reject: true }, async (page) => {
  await page.go("/new");
  await page.until("the open raises", "document.querySelectorAll('main input[type=checkbox]').length > 0", 45_000);
  await connect(page);
  await page.until("the balance", "document.querySelector('#amount-help')?.textContent.includes('Your wallet has')");
  await page.js("document.querySelector('main input[type=checkbox]:not(:checked)')?.click()");
  await page.js(typeInto("#amount-input", "10"));
  await page.until("the deposit button", `!${byText("main button", "Deposit")}?.disabled`);
  await page.js(`${byText("main button", "Deposit")}.click()`);
  await page.until("the cancelled line", "document.querySelector('main').innerText.includes('You cancelled in your wallet. Nothing was sent.')", 45_000);
  await page.shot("state-rejected");
});

await check("devnet out of reach", undefined, async ({ cdp, go, until, shot }) => {
  await cdp("Network.enable");
  await cdp("Network.setBlockedURLs", { urls: ["*api.devnet.solana.com*", "*solana.com*"] });
  await go("/raises");
  // The page says so after three failed reads in a row, 15 seconds apart.
  await until("the unreachable line", "document.querySelector('main').innerText.includes(\"can’t be reached right now\")", 45_000);
  await shot("state-network-down");
});

console.log(failed ? `States: ${failed} FAILED.` : "States: passed.");
process.exitCode = failed ? 1 : 0;
