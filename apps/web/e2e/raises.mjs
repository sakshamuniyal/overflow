// Raises: on narrow screens every bowl is followed straight away by its own
// caption (at 390 and 320 px), and on a wide one every bowl has its caption.
//
//   BASE_URL=http://localhost:3000 node apps/web/e2e/raises.mjs
//
// Reads only. Needs at least one open raise on devnet.
import { open, sleep, step } from "./browser.mjs";

let failed = false;
const check = (ok, what) => {
  console.log(`  ${ok ? "ok" : "FAILED"}: ${what}`);
  if (!ok) failed = true;
};

/** Every bowl and caption, top to bottom, with where each sits on the page. */
const layout = `JSON.stringify([...document.querySelectorAll('.near [data-cup], .near [data-cap]')].map((el) => {
  const r = el.getBoundingClientRect();
  return { cup: el.dataset.cup, cap: el.dataset.cap, top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right, name: el.dataset.cap ? el.querySelector('h2, h3, b, strong')?.textContent.trim() : undefined };
}))`;

try {
  for (const width of [390, 320, 1280]) {
    step(`bowls and captions at ${width} px`);
    const page = await open({ width: Math.max(width, 500), height: 900 });
    if (width < 500) await page.cdp("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 2, mobile: true });
    await page.go("/raises");
    await page.until("the raises", "document.querySelectorAll('.near [data-cup]').length > 0", 60_000);
    await sleep(800);
    const items = JSON.parse(await page.js(layout));
    const cups = items.filter((i) => i.cup);
    const caps = items.filter((i) => i.cap);
    check(cups.length > 0 && cups.length === caps.length && cups.every((c) => caps.some((p) => p.cap === c.cup)), `${cups.length} bowls, each with its own caption`);
    if (width < 500) {
      const inOrder = [...items].sort((a, b) => a.top - b.top || a.left - b.left);
      for (const cup of cups) {
        const cap = caps.find((p) => p.cap === cup.cup);
        const next = inOrder[inOrder.indexOf(cup) + 1];
        const gap = cap.top - cup.bottom;
        const across = Math.min(cup.right, cap.right) - Math.max(cup.left, cap.left);
        check(next === cap && gap >= -1 && gap < 60 && across > 0, `${cap.name ?? cup.cup}: its caption is directly under its bowl (${Math.round(gap)} px below)`);
      }
    }
    const wide = await page.js("document.documentElement.scrollWidth");
    check(wide <= width, `no sideways scroll (${wide} px)`);
    check(page.problems.length === 0, "no page errors");
    await page.close();
  }
} catch (e) {
  failed = true;
  console.error(`FAILED. ${e.message}`);
}
console.log(failed ? "Raises: FAILED." : "Raises: passed.");
process.exitCode = failed ? 1 : 0;
