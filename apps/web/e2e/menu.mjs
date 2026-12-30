// The header on phones: one row with the logo, "Devnet" and a 48 px menu
// button. At 320 and 390 px it opens the menu, checks it, closes it each way
// (the button, Escape, a tap outside, a link), connects the test wallet inside
// the menu and goes to My picks. It also checks the wide header at 1280 px,
// the home page's menu (no wallet button), the links without JavaScript, and
// the menu with reduced motion. Taps and keys are real input events, where
// each control sits on screen.
//
//   BASE_URL=http://localhost:3000 node apps/web/e2e/menu.mjs
//   E2E_WALLET=/path/to/key.json ...   connects that wallet; without it, a new throwaway key is made here.
//
// Reads only: nothing is sent to devnet.
import { generateKeyPairSync } from "node:crypto";
import { open, readKey, sleep, step } from "./browser.mjs";

let failed = false;
const check = (ok, what) => {
  console.log(`  ${ok ? "ok" : "FAILED"}: ${what}`);
  if (!ok) failed = true;
};

/** A Solana key file's 64 numbers: the seed, then the public key. */
function throwawayKey() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const seed = privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32);
  const pub = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  return [...seed, ...pub];
}
const key = process.env.E2E_WALLET ? readKey(process.env.E2E_WALLET) : throwawayKey();

async function phone(width, { wallet = true, reduced = false, js = true } = {}) {
  const page = await open({ width: 500, height: 900, wallet: wallet ? { key } : undefined });
  await page.cdp("Emulation.setDeviceMetricsOverride", { width, height: 740, deviceScaleFactor: 2, mobile: true });
  if (reduced) await page.cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  if (!js) await page.cdp("Emulation.setScriptExecutionDisabled", { value: true });
  return page;
}

/** Presses the mouse where the element sits, like a tap. */
async function tap(page, expression) {
  const at = await page.js(`(() => { const r = (${expression}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (const type of ["mousePressed", "mouseReleased"]) await page.cdp("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", clickCount: 1 });
}
async function tapAt(page, x, y) {
  for (const type of ["mousePressed", "mouseReleased"]) await page.cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
}
const press = async (page, key, code = key) => {
  await page.cdp("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: key === "Escape" ? 27 : 9 });
  await page.cdp("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: key === "Escape" ? 27 : 9 });
};

const BUTTON = "document.querySelector('.menu-button')";
const PANEL = "document.getElementById('site-menu')";
const shownEl = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); return Boolean(e && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'); })()`;
const isOpen = `(${BUTTON}.getAttribute('aria-expanded') === 'true' && !${PANEL}.hidden)`;
const isClosed = `(${BUTTON}.getAttribute('aria-expanded') === 'false' && ${PANEL}.hidden)`;
const inMenu = (text) => `[...${PANEL}.querySelectorAll('a, button')].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}))`;

async function header(page, width) {
  const h = JSON.parse(
    await page.js(`JSON.stringify((() => {
      const head = document.querySelector('.site-header').getBoundingClientRect();
      const b = ${BUTTON}.getBoundingClientRect();
      const brand = document.querySelector('.nav .brand').getBoundingClientRect();
      const short = document.querySelector('.nav .net-short');
      return { height: head.height, button: [b.width, b.height], oneRow: Math.abs((brand.top + brand.height / 2) - (b.top + b.height / 2)) < 4,
        short: short.getClientRects().length > 0 && short.textContent, shortColor: getComputedStyle(short).color,
        links: document.querySelector('.nav .links').getClientRects().length, long: document.querySelector('.nav .net').getClientRects().length,
        connect: [...document.querySelectorAll('.site-header .nav > :not(.menu) button')].filter((x) => x.getClientRects().length).length,
        wide: document.documentElement.scrollWidth };
    })())`)
  );
  check(h.oneRow && h.height < 90, `one-row header, ${Math.round(h.height)} px tall`);
  check(h.button[0] === 48 && h.button[1] === 48, `menu button ${h.button.join("x")}`);
  check(h.short === "Devnet" && h.shortColor === "rgb(89, 98, 93)", `"Devnet" in slate (${h.shortColor})`);
  check(h.links === 0 && h.long === 0 && h.connect === 0, "no links, long devnet line or Connect in the header");
  check(h.wide <= width, `no sideways scroll (${h.wide} px)`);
}

try {
  for (const width of [320, 390]) {
    step(`the menu at ${width} px, on Rank your raises`);
    const page = await phone(width);
    await page.go("/new");
    await page.until("the page", "document.readyState === 'complete' && !!document.querySelector('.menu-button')", 30_000);
    await sleep(1500);
    await header(page, width);
    check(await page.js(isClosed), "closed to start, aria-expanded false");
    check((await page.js(`${BUTTON}.getAttribute('aria-controls')`)) === "site-menu", "aria-controls names the menu");

    await tap(page, BUTTON);
    await page.until("the menu open", isOpen, 5_000);
    await sleep(400); // the panel slides 8 px into place over 0.25 s
    const m = JSON.parse(
      await page.js(`JSON.stringify((() => {
        const p = ${PANEL}; const r = p.getBoundingClientRect(); const head = document.querySelector('.site-header').getBoundingClientRect();
        const links = [...p.querySelectorAll('nav a')].map((a) => ({ text: a.textContent, h: a.getBoundingClientRect().height, size: getComputedStyle(a).fontSize, line: getComputedStyle(a).textDecorationLine, current: a.getAttribute('aria-current') }));
        const btn = p.querySelector('.wallet-full .btn'); const inner = p.querySelector('.w').getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, headBottom: head.bottom, scrolled: scrollY, bg: getComputedStyle(p).backgroundColor, shadow: getComputedStyle(p).boxShadow !== 'none',
          links, wallet: btn ? [btn.textContent.trim(), btn.getBoundingClientRect().width, inner.width] : null, line: p.querySelector('p.soft')?.textContent,
          focusIn: p.contains(document.activeElement), focused: document.activeElement?.textContent, overflow: getComputedStyle(document.documentElement).overflow };
      })())`)
    );
    check(m.left === 0 && m.right === width && Math.abs(m.top - m.headBottom) < 1, `under the header, full width (${m.left} to ${m.right}, top ${Math.round(m.top)}, header bottom ${Math.round(m.headBottom)}, scrolled ${m.scrolled})`);
    check(m.bg === "rgb(251, 251, 250)" && m.shadow, `white with a shadow (${m.bg})`);
    check(m.links.map((l) => l.text).join(", ") === "Raises, Rank your raises, My picks", `links: ${m.links.map((l) => l.text).join(", ")}`);
    check(m.links.every((l) => l.h >= 56 && l.size === "30px"), `rows at least 56 px, 30 px text (${m.links.map((l) => Math.round(l.h)).join(", ")})`);
    check(m.links.every((l) => (l.current === "page") === (l.text === "Rank your raises") && (l.current === "page") === l.line.includes("underline")), "only the current page underlined");
    check(m.wallet && m.wallet[0] === "Connect a wallet" && Math.abs(m.wallet[1] - m.wallet[2]) < 1, `full-width wallet button: "${m.wallet?.[0]}", ${Math.round(m.wallet?.[1])} of ${Math.round(m.wallet?.[2])} px`);
    check(m.line === "Devnet, test money only. Any Solana wallet works.", `then "${m.line}"`);
    check(m.focusIn && m.focused === "Raises", `focus moved into the menu (${m.focused})`);
    const y0 = await page.js("scrollY");
    await page.cdp("Input.dispatchMouseEvent", { type: "mouseWheel", x: width / 2, y: 650, deltaX: 0, deltaY: 600 });
    await sleep(400);
    check(m.overflow === "hidden" && (await page.js("scrollY")) === y0, "the page behind doesn't scroll");

    await press(page, "Escape");
    await page.until("closed by Escape", isClosed, 3_000);
    check(await page.js(`document.activeElement === ${BUTTON}`), "Escape closes it, focus back on the button");
    check((await page.js("getComputedStyle(document.documentElement).overflow")) !== "hidden", "the page scrolls again");

    await tap(page, BUTTON);
    await page.until("open again", isOpen, 3_000);
    await tap(page, BUTTON);
    await page.until("closed by the button", isClosed, 3_000);
    check(true, "the button closes it");

    await tap(page, BUTTON);
    await page.until("open again", isOpen, 3_000);
    await tapAt(page, width / 2, 720);
    await page.until("closed by a tap outside", isClosed, 3_000);
    check(await page.js("location.pathname === '/new'"), "a tap outside closes it and presses nothing under it");

    step(`connect the test wallet inside the menu at ${width} px`);
    await tap(page, BUTTON);
    await page.until("open again", isOpen, 3_000);
    await tap(page, inMenu("Connect a wallet"));
    await page.until("the wallet list in the menu", `Boolean(${inMenu("Test wallet")})`, 5_000);
    const list = await page.js(`(() => { const l = ${PANEL}.querySelector('.wallet-menu').getBoundingClientRect(); const p = ${PANEL}.getBoundingClientRect(); return l.top >= p.top && l.bottom <= p.bottom + 1 && l.right <= p.right; })()`);
    check(list, "the wallet list opens inside the menu");
    await tap(page, inMenu("Test wallet"));
    await page.until("connected", `${PANEL}.querySelector('.wallet-full .btn')?.textContent.trim().startsWith('Wallet ')`, 10_000);
    const said = await page.js(`${PANEL}.querySelector('.wallet-full .btn').textContent.trim()`);
    check(/^Wallet \w{4}…\w{4}$/.test(said) && (await page.js(isOpen)), `the menu shows "${said}" and stays open`);
    await tap(page, inMenu("Wallet "));
    await page.until("the wallet's options", `Boolean(${inMenu("Disconnect")})`, 3_000);
    check(await page.js(`${PANEL}.textContent.includes('Connected with Test wallet')`), "its options: Connected with Test wallet, Disconnect");
    await press(page, "Escape");
    await sleep(300);
    check((await page.js(isOpen)) && !(await page.js(`Boolean(${inMenu("Disconnect")})`)), "Escape closes the wallet's options first, the menu stays open");

    await tap(page, inMenu("My picks"));
    await page.until("My picks", "location.pathname === '/route'", 10_000);
    await page.until("My picks with the wallet", "document.readyState === 'complete' && !!document.querySelector('.menu-button') && !document.querySelector('main')?.textContent.includes('Looking for a wallet')", 20_000);
    await page.until("the wallet's picks or none", "/Reading your picks|hasn’t ranked|is in Raise|came back|reached|waiting|ready/.test(document.querySelector('main').textContent)", 30_000);
    check(!(await page.js("document.querySelector('main').textContent.includes('Connect the wallet you deposited with')")), "My picks opens with the wallet connected");
    check(await page.js(isClosed), "choosing a link closed the menu");
    await tap(page, BUTTON);
    await page.until("open on My picks", isOpen, 3_000);
    check((await page.js(`${PANEL}.querySelector('a[aria-current]')?.textContent`)) === "My picks", "My picks is the underlined link there");
    check(page.problems.length === 0, `no page errors${page.problems.length ? `: ${page.problems[0]}` : ""}`);
    await page.close();
  }

  step("the home page's menu at 390 px: no wallet button");
  {
    const page = await phone(390, { wallet: false });
    await page.go("/");
    await page.until("home", "document.readyState === 'complete' && !!document.querySelector('.menu-button')", 30_000);
    await sleep(800);
    await header(page, 390);
    await tap(page, BUTTON);
    await page.until("open", isOpen, 3_000);
    check(!(await page.js(`Boolean(${PANEL}.querySelector('.wallet-full'))`)), "no wallet button in the menu");
    check((await page.js(`${PANEL}.querySelectorAll('nav a[aria-current]').length`)) === 0, "no page underlined on home");
    check(page.problems.length === 0, "no page errors");
    await page.close();
  }

  step("reduced motion at 390 px: the menu opens without animation");
  {
    const page = await phone(390, { reduced: true });
    await page.go("/raises");
    await page.until("raises", "document.readyState === 'complete' && !!document.querySelector('.menu-button')", 30_000);
    await tap(page, BUTTON);
    await page.until("open", isOpen, 3_000);
    const motion = await page.js(`[getComputedStyle(${PANEL}).animationName, getComputedStyle(${BUTTON}.firstElementChild).transitionDuration].join(' ')`);
    check(motion === "none 0s", `no animation (${motion})`);
    await page.close();
  }

  step("without JavaScript at 390 px: the links show in the header");
  {
    const page = await phone(390, { js: false });
    await page.go("/raises");
    await sleep(2500);
    const nojs = JSON.parse(await page.js(`JSON.stringify({ links: [...document.querySelectorAll('.nav .links a')].filter((a) => a.getClientRects().length).map((a) => a.textContent), button: document.querySelector('.menu-button').getClientRects().length })`));
    check(nojs.links.join(", ") === "Raises, Rank your raises, My picks" && nojs.button === 0, `links: ${nojs.links.join(", ")}; no menu button`);
    await page.close();
  }

  step("the wide header at 1280 px");
  {
    const page = await open({ width: 1280, height: 900, wallet: { key } });
    await page.go("/raises");
    await page.until("raises", "document.readyState === 'complete' && !!document.querySelector('.menu-button')", 30_000);
    await sleep(800);
    const wide = JSON.parse(await page.js(`JSON.stringify({ button: ${BUTTON}.getClientRects().length, short: document.querySelector('.net-short').getClientRects().length, links: [...document.querySelectorAll('.nav .links a')].filter((a) => a.getClientRects().length).length, net: document.querySelector('.nav .net').textContent, connect: [...document.querySelectorAll('.nav .actions button')].filter((x) => x.getClientRects().length).map((x) => x.textContent.trim()) })`));
    check(wide.button === 0 && wide.short === 0, "no menu button and no short Devnet");
    check(wide.links === 3 && wide.net === "Devnet, test money only" && wide.connect[0]?.startsWith("Connect"), `three links, "${wide.net}" and "${wide.connect[0]}"`);
    check(page.problems.length === 0, "no page errors");
    await page.close();
  }
} catch (e) {
  failed = true;
  console.error(`FAILED. ${e.message}`);
}
console.log(failed ? "Menu: FAILED." : "Menu: passed.");
process.exitCode = failed ? 1 : 0;
