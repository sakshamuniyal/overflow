// Raises: on narrow screens each bowl is followed by its caption; on wide
// screens, the smaller raises' captions and actions line up.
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
  for (const width of [390, 320, 1280, 1864]) {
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
    } else if (width >= 1280) {
      const actions = JSON.parse(await page.js(`JSON.stringify([...document.querySelectorAll('.near .cap:not(.big) .cap-links')].map((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, display: getComputedStyle(el).display, children: [...el.children].map((child) => {
          const box = child.getBoundingClientRect();
          return { top: box.top, bottom: box.bottom };
        }) };
      }))`));
      check(actions.length === Math.max(0, cups.length - 1) && Math.max(...actions.map((a) => a.top)) - Math.min(...actions.map((a) => a.top)) < 1, "the smaller raises' action groups align");
      check(actions.every((a) => a.display === "grid" && a.children.every((child, i) => i === 0 || child.top >= a.children[i - 1].bottom - 1)), "each smaller raise's actions use separate rows");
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
