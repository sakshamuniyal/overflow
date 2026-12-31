// The stream down the page starts only once the pour from Raise B reaches its lip.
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

const page = await open({ width: 1280, height: 1000 });
try {
  step("the stream handoff at Raise B's lip");
  await page.cdp("Page.addScriptToEvaluateOnNewDocument", {
    source: `
      window.__heroHandoff = null;
      window.addEventListener("overflow:hero", (event) => {
        if (event.detail !== "trickle") return;
        const svg = document.querySelector(".art-wide");
        const path = [...svg.querySelectorAll("path")].find((p) => {
          const r = p.getBBox();
          return r.x > 640 && r.x < 670 && r.width >= 35 && r.width <= 50 && r.height > 45;
        });
        if (!path) {
          window.__heroHandoff = { missing: true };
          return;
        }
        const box = path.getBBox();
        const scale = svg.getBoundingClientRect().width / 760;
        window.__heroHandoff = {
          streamBottom: svg.getBoundingClientRect().top + (box.y + box.height) * scale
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
    const fallTop = await page.js("document.querySelector('.fall').getBoundingClientRect().top");
    const gap = fallTop - handoff.streamBottom;
    check(gap <= 1, `the streams touch or overlap (${gap.toFixed(1)} px gap)`);
  }
  check(page.problems.length === 0, "no page errors");
} catch (e) {
  failed = true;
  console.error(`FAILED. ${e.message}`);
} finally {
  await page.close();
}

console.log(failed ? "Hero handoff: FAILED." : "Hero handoff: passed.");
process.exitCode = failed ? 1 : 0;
