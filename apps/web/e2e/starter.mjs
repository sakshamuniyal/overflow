// Rank your raises, the starter pair: with nothing picked, "New here? Try
// Raise X, then Raise Y" shows above the rows. X is the soonest-closing raise
// over its cap with at least 5 minutes left; Y closes after it and is short of
// its minimum. "Pick these two" picks X then Y and leaves the amount alone;
// the starter hides then, comes back when both are unpicked, and hides when no
// pair fits ($1,000 can't lift Y over its minimum). The rows never move.
// At 1280 and 390 px.
//
//   BASE_URL=http://localhost:3000 node apps/web/e2e/starter.mjs
//
// Reads only. Needs devnet's test raises: a hot one with 5 minutes left and a quiet one after it.
import { open, sleep, step, typeInto } from "./browser.mjs";

let failed = false;
const check = (ok, what) => {
  console.log(`  ${ok ? "ok" : "FAILED"}: ${what}`);
  if (!ok) failed = true;
};

const STARTER = "document.querySelector('[data-starter]')";
const starter = `(() => { const s = ${STARTER}; return s ? { shown: getComputedStyle(s).visibility === 'visible', text: s.querySelector('p').textContent.replace(/\\s+/g, ' ').trim() } : null; })()`;
const rows = `JSON.stringify([...document.querySelectorAll('main fieldset label')].map((l) => {
  const r = l.getBoundingClientRect();
  const minutes = /in (?:(\\d+) h )?(\\d+) min/.exec(l.textContent);
  return { name: l.querySelector('b').textContent, top: Math.round(r.top + scrollY), checked: l.querySelector('input').checked, badge: l.querySelector('.badge').textContent,
    over: /times over/.test(l.textContent), short: /of the \\$[\\d,.KM]+ it needs/.test(l.textContent), left: minutes ? Number(minutes[1] ?? 0) * 60 + Number(minutes[2]) : null, closes: /closes at ([^,]+(?:, [^,]+)?)/.exec(l.textContent)?.[1] };
}))`;
const tops = (list) => list.map((r) => r.top).join(",");

try {
  for (const width of [1280, 390]) {
    step(`the starter pair at ${width} px`);
    const page = await open({ width: Math.max(width, 500), height: 900 });
    if (width < 500) await page.cdp("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 2, mobile: true });
    await page.go("/new");
    await page.until("the rows", "document.querySelectorAll('main fieldset label').length > 1", 60_000);
    await sleep(1000);
    const s = await page.js(starter);
    const list = JSON.parse(await page.js(rows));
    if (!s?.shown) throw new Error(`no starter pair shows; the rows are ${list.map((r) => `${r.name}${r.over ? " (over its cap)" : r.short ? " (short of its minimum)" : ""}`).join(", ")}`);
    const [, x, y] = /^New here\? Try (Raise \d+), then (Raise \d+)$/.exec(s.text) ?? [];
    check(Boolean(x && y), `it says "${s.text}"`);
    const xi = list.findIndex((r) => r.name === x);
    const yi = list.findIndex((r) => r.name === y);
    check(xi >= 0 && list[xi].over, `${x} is over its cap`);
    if (width >= 500) {
      check(list[xi].left >= 5, `${x} closes in ${list[xi].left} min, at least 5`);
      check(list.slice(0, xi).every((r) => !r.over || r.left < 5), "no raise over its cap with 5 minutes left closes before it");
    }
    check(yi > xi && list[yi].short && list[yi].closes !== list[xi].closes, `${y} closes after it and is short of its minimum`);
    check(list.slice(xi + 1, yi).every((r) => !r.short || r.closes === list[xi].closes), `${y} is the first such raise after ${x}`);

    const amount = await page.js("document.getElementById('amount-input').value");
    const before = tops(list);
    await page.js(`${STARTER}.querySelector('button').click()`);
    await sleep(500);
    const picked = JSON.parse(await page.js(rows));
    const on = picked.filter((r) => r.checked);
    check(on.length === 2 && on[0].name === x && on[0].badge === "1" && on[1].name === y && on[1].badge === "2", `"Pick these two" picked ${on.map((r) => `${r.name} (${r.badge})`).join(" and ")}`);
    check((await page.js("document.getElementById('amount-input').value")) === amount, `the amount stays ${amount}`);
    check(!(await page.js(starter)).shown, "the starter hides once anything is picked");
    check(tops(picked) === before, "the rows didn't move");
    check((await page.js("document.activeElement?.value")) === (await page.js(`[...document.querySelectorAll('main fieldset label')].find((l) => l.querySelector('b').textContent === ${JSON.stringify(x)}).querySelector('input').value`)), `focus is on ${x}'s row`);

    for (const name of [x, y]) await page.js(`[...document.querySelectorAll('main fieldset label')].find((l) => l.querySelector('b').textContent === ${JSON.stringify(name)}).querySelector('input').click()`);
    await sleep(400);
    check((await page.js(starter)).shown && tops(JSON.parse(await page.js(rows))) === before, "unpicking both brings it back, rows still in place");

    await page.js(typeInto("#amount-input", "1,000"));
    await sleep(400);
    const none = await page.js(starter);
    check(!none.shown && tops(JSON.parse(await page.js(rows))) === before, `with $1,000 no pair fits: it hides and the rows stay put`);
    await page.js(typeInto("#amount-input", "20,000"));
    await sleep(400);
    check((await page.js(starter)).shown, "back at $20,000 it shows again");
    const wide = await page.js("document.documentElement.scrollWidth");
    check(wide <= width, `no sideways scroll (${wide} px)`);
    check(page.problems.length === 0, "no page errors");
    await page.close();
  }

  step("a pick in the address: no starter");
  {
    const page = await open({ width: 1280, height: 900 });
    await page.go("/new");
    await page.until("the rows", "document.querySelectorAll('main fieldset label').length > 1", 60_000);
    const first = await page.js("document.querySelector('main fieldset input').value");
    await page.go(`/new?pick=${first}`);
    await page.until("the rows", "document.querySelectorAll('main fieldset input:checked').length === 1", 60_000);
    await sleep(800);
    check((await page.js(STARTER)) === null, "nothing shows and nothing is held for it");
    await page.close();
  }
} catch (e) {
  failed = true;
  console.error(`FAILED. ${e.message}`);
}
console.log(failed ? "Starter pair: FAILED." : "Starter pair: passed.");
process.exitCode = failed ? 1 : 0;
