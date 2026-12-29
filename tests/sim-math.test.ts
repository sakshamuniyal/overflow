import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { outcomeOf, parseDollars, refundOf, simulate, type Raise } from "../web/src/math";

type Settle = (mine: number, others: number, room: number, min: number) => { ok: boolean; back: number };

/** The refund rule the website runs: settle(), read out of web/index.html. */
function pageSettle(): Settle {
  const html = readFileSync(join(__dirname, "../web/index.html"), "utf8");
  const found = /const settle=(\([^)]*\)=>\{[\s\S]*?\n\});/.exec(html);
  assert.ok(found, "settle() not found in web/index.html");
  return runInNewContext(`(${found[1]})`);
}

const $ = (s: string) => {
  const v = parseDollars(s);
  assert.notEqual(v, null, `not an amount: ${s}`);
  return v as bigint;
};
const raise = (cap: string, minimum: string, others: string): Raise => ({
  cap: $(cap),
  minimum: $(minimum),
  others: $(others),
});

const A = raise("100,000", "50,000", "1,000,000");
const B = raise("50,000", "50,000", "40,000");

describe("simulator maths (web/src/math.ts)", () => {
  it("matches the refunds taken from the real program, to the last digit", () => {
    assert.equal(refundOf(A, $("20,000")), $("18,039.215686"));
    assert.equal(refundOf(B, $("18,039.215686")), $("2,498.675145"));
  });

  it("demo: today raise B fails, with Overflow it passes its minimum", () => {
    const today = simulate($("20,000"), [A, B], false);
    assert.equal(today.home, $("18,039.215686"));
    assert.equal(today.steps[1].deposit, 0n);
    assert.equal(today.steps[1].outcome, "failed");

    const rolled = simulate($("20,000"), [A, B], true);
    assert.equal(rolled.steps[1].deposit, $("18,039.215686"));
    assert.equal(rolled.steps[1].outcome, "oversubscribed");
    assert.equal(rolled.home, $("2,498.675145"));
    assert.equal(rolled.invested + rolled.home, $("20,000"));
  });

  it("refunds everything when a raise fails, and nothing when it is under its cap", () => {
    assert.equal(refundOf(raise("100k", "90k", "10k"), $("5k")), $("5k"));
    assert.equal(refundOf(raise("100k", "10k", "10k"), $("5k")), 0n);
    assert.equal(refundOf(raise("100k", "100k", "95k"), $("5k")), 0n); // exactly at cap and minimum
  });

  it("agrees with the $7.9M headline in docs/IDEA.md", () => {
    // $7.9M offered in all for a $100K cap: $1,000 buys $12.66, $987.34 comes back.
    const refund = refundOf(raise("100k", "0", "7,899,000"), $("1,000"));
    assert.equal(Math.round(Number(refund) / 1e4), 98734);
  });

  it("agrees with settle() on the website, to the cent", () => {
    const settle = pageSettle();
    // The page's two raises: A has room for $100K and a $50K minimum, B needs exactly $50K.
    const caps = [
      { room: 100_000, min: 50_000 },
      { room: 50_000, min: 50_000 },
    ];
    const deposits = [0.5, 1_000, 2_000, 5_000, 10_000, 18_039.215686, 20_000, 50_000, 100_000];
    const offers = [0, 10_000, 30_000, 40_000, 49_999, 50_000, 100_000, 1_000_000, 7_900_000];
    let checked = 0;
    for (const { room, min } of caps) {
      for (const deposit of deposits) {
        for (const others of offers) {
          const label = `deposit ${deposit}, others ${others}, room ${room}`;
          const raise: Raise = { cap: $(String(room)), minimum: $(String(min)), others: $(String(others)) };
          const page = settle(deposit, others, room, min);
          const ours = Number(refundOf(raise, $(String(deposit)))) / 1e6;
          assert.ok(Math.abs(page.back - ours) < 0.005, `${label}: page ${page.back}, math.ts ${ours}`);
          assert.equal(page.ok, outcomeOf(raise, raise.others + $(String(deposit))) !== "failed", label);
          checked++;
        }
      }
    }
    assert.equal(checked, 162);
  });

  it("reads amounts the way people type them", () => {
    assert.equal(parseDollars("$20,000"), 20_000_000_000n);
    assert.equal(parseDollars("7.9m"), 7_900_000_000_000n);
    assert.equal(parseDollars("1.5K"), 1_500_000_000n);
    assert.equal(parseDollars(".5"), 500_000n);
    assert.equal(parseDollars("0.0000019"), 1n); // rounds down past 6 decimals
    for (const bad of ["", "abc", "1.2.3", "-5", "$", "."]) assert.equal(parseDollars(bad), null, bad);
  });
});
