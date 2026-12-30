import assert from "node:assert/strict";
import { test } from "node:test";
import { plan } from "./plan";

const H = 3600;

test("with nothing open: four raises an hour apart, hot first", () => {
  assert.deepEqual(plan([], 0, 4, H), [
    { end: H, kind: "hot" },
    { end: 2 * H, kind: "quiet" },
    { end: 3 * H, kind: "hot" },
    { end: 4 * H, kind: "quiet" },
  ]);
});

test("enough open but none closing within the hour: one more, closing in an hour, taking turns with the last to close", () => {
  const raises = [
    { end: -100, kind: "hot" as const },
    ...[4, 5, 6, 7].map((h, i) => ({ end: h * H, kind: (i % 2 ? "quiet" : "hot") as "hot" | "quiet" })),
  ];
  assert.deepEqual(plan(raises, 0, 4, H), [{ end: H, kind: "quiet" }]);
});

test("one closing within the hour and four open: nothing to do", () => {
  const raises = [1800, 5400, 9000, 12600].map((end, i) => ({ end, kind: (i % 2 ? "quiet" : "hot") as "hot" | "quiet" }));
  assert.deepEqual(plan(raises, 0, 4, H), []);
});

test("the soonest closes in five minutes: the next is opened now, so the hour never goes empty", () => {
  const raises = [300, 3900 + H, 3900 + 2 * H, 3900 + 3 * H].map((end, i) => ({ end, kind: (i % 2 ? "quiet" : "hot") as "hot" | "quiet" }));
  const wanted = plan(raises, 0, 4, H);
  assert.equal(wanted.length, 1);
  assert.equal(wanted[0].end, H);
});

test("a raise closing within two minutes does not count as open", () => {
  const raises = [{ end: 60, kind: "hot" as const }, ...[2, 3, 4].map((h) => ({ end: h * H, kind: "quiet" as const }))];
  const wanted = plan(raises, 0, 4, H);
  // Three open, so one more: the one closing within the hour makes four.
  assert.deepEqual(wanted, [{ end: H, kind: "quiet" }]); // after the hot one

});

test("fewer than four open: the gap is filled after the last one, an interval apart", () => {
  const raises = [{ end: 1800, kind: "hot" as const }, { end: 1800 + H, kind: "quiet" as const }];
  assert.deepEqual(plan(raises, 0, 4, H), [
    { end: 1800 + 2 * H, kind: "hot" },
    { end: 1800 + 3 * H, kind: "quiet" },
  ]);
});

const kinds = (ends: number[]) => ends.map((end, i) => ({ end, kind: (i % 2 ? "quiet" : "hot") as "hot" | "quiet" }));

test("the hourly raise waits if it would close within 30 minutes of another", () => {
  const far = [4 * H, 5 * H, 6 * H];
  // Closing 75 and 85 minutes from now: an hourly raise would close 15 and 25 minutes before it.
  assert.deepEqual(plan(kinds([75 * 60, ...far]), 0, 4, H), []);
  assert.deepEqual(plan(kinds([85 * 60, ...far]), 0, 4, H), []);
  // 95 minutes: 35 minutes apart, so it opens.
  assert.deepEqual(plan(kinds([95 * 60, ...far]), 0, 4, H).map((r) => r.end), [H]);
});

test("a short interval is stretched to 30 minutes", () => {
  assert.deepEqual(plan([], 0, 4, 600).map((r) => r.end), [H, H + 1800, H + 3600, H + 5400]);
});

test("whatever is open, nothing new closes within 30 minutes of another raise", () => {
  let seed = 7;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let run = 0; run < 2000; run++) {
    const now = 1_800_000_000;
    const raises = Array.from({ length: Math.floor(random() * 7) }, () => ({
      end: now + Math.floor(random() * 7 * H) - H,
      kind: (random() < 0.5 ? "hot" : "quiet") as "hot" | "quiet",
    }));
    const every = [60, 600, 1800, 3600, 5400][Math.floor(random() * 5)];
    const wanted = plan(raises, now, 4, every).map((r) => r.end);
    const others = raises.filter((r) => r.end > now).map((r) => r.end);
    wanted.forEach((end, i) => {
      assert.ok(end > now + 600, `run ${run}: closes too soon`);
      for (const e of [...others, ...wanted.filter((_, j) => j !== i)])
        assert.ok(Math.abs(end - e) >= 1800, `run ${run}: ${end - now} is within 30 minutes of ${e - now}`);
    });
  }
});
