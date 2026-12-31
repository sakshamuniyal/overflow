// The stream down the page starts at Raise B's lip and matches the pour's width.
//
//   BASE_URL=http://localhost:3000 node apps/web/e2e/hero-handoff.mjs
//
// Reads only. No wallet or funds needed.
import { open, step } from "./browser.mjs";

let failed = false;
const check = (ok, what) => {
  console.log(`  ${ok ? "ok" : "FAILED"}: ${what}`);
  if (!ok) failed = true;
};

try {
  for (const width of [1280, 390]) {
    step(`the stream handoff at ${width} px`);
    const page = await open({ width: Math.max(width, 500), height: 1000 });
    try {
      if (width < 500) await page.cdp("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 2, mobile: true });
      await page.cdp("Page.addScriptToEvaluateOnNewDocument", {
        source: `
          window.__heroHandoff = null;
          window.addEventListener("overflow:hero", (event) => {
            if (event.detail !== "trickle") return;
            const svg = [...document.querySelectorAll("[data-pour] svg")].find((el) => el.getClientRects().length);
            const path = [...svg.querySelectorAll("path")].find((p) => {
              const r = p.getBBox();
              return r.x > 640 && r.x < 670 && r.width >= 35 && r.width <= 50 && r.height > 45;
            });
            if (!path) {
              window.__heroHandoff = { missing: true };
              return;
            }
            const box = path.getBBox();
            const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
            window.__heroHandoff = {
              streamBottom: svg.getBoundingClientRect().top + (box.y + box.height) * scale,
              streamWidth: 7 * scale
            };
          });
        `,
      });
      await page.go("/");
      await page.until("the handoff", "Boolean(window.__heroHandoff)", 10_000);
      const handoff = JSON.parse(await page.js("JSON.stringify(window.__heroHandoff)"));
      check(!handoff.missing, "found the outgoing stream from Raise B");
      if (!handoff.missing) {
        await page.until("the continuing stream", "Number(document.querySelector('.fall')?.style.opacity) > 0", 5_000);
        await page.until("the stream at rest", "document.querySelector('.fall')?.style.transform === 'scaleX(1)'", 5_000);
        const flow = await page.js(`(() => {
          const el = document.querySelector('.fall');
          return {
            top: el.getBoundingClientRect().top,
            width: parseFloat(getComputedStyle(el).width)
          };
        })()`);
        const gap = flow.top - handoff.streamBottom;
        const widthDiff = Math.abs(flow.width - handoff.streamWidth);
        check(gap <= 1, `the streams touch or overlap (${gap.toFixed(1)} px gap)`);
        check(widthDiff <= 0.2, `the page stream matches the pour's width (${widthDiff.toFixed(2)} px difference)`);
      }
      check(page.problems.length === 0, "no page errors");
    } finally {
      await page.close();
    }
  }
} catch (e) {
  failed = true;
  console.error(`FAILED. ${e.message}`);
}

console.log(failed ? "Hero handoff: FAILED." : "Hero handoff: passed.");
process.exitCode = failed ? 1 : 0;
