import { BN } from "@coral-xyz/anchor";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextAction, PresaleTimes } from "../client";

const raise = (start: number, end: number): PresaleTimes => ({ start, end, buyerMinimum: new BN(10) });
const raises = [raise(0, 100), raise(50, 200)];
const route = (current: number, statuses: string[], stopped = false) =>
  ({ current, legCount: 2, stopped, legs: statuses.map((s) => ({ status: { [s]: {} } })) }) as any;
const act = (r: any, balance: number, now: number, list = raises) =>
  nextAction(r, list, new BN(balance), now);

describe("what the bot does next", () => {
  it("enters an open raise and waits for one that has not started", () => {
    assert.deepEqual(act(route(0, ["pending", "pending"]), 500, 10), { kind: "enter", leg: 0 });
    assert.deepEqual(act(route(0, ["pending", "pending"]), 500, 10, [raise(40, 100), raises[1]]), { kind: "wait", until: 40 });
  });
  it("waits while money is in a live raise, then rolls straight into the next", () => {
    assert.deepEqual(act(route(0, ["active", "pending"]), 0, 99), { kind: "wait", until: 100 });
    assert.deepEqual(act(route(0, ["active", "pending"]), 0, 100), { kind: "rollInto", leg: 0, next: 1 });
  });
  it("only collects the refund when the next raise is not open", () => {
    assert.deepEqual(act(route(0, ["active", "pending"]), 0, 250), { kind: "roll", leg: 0 });
    assert.deepEqual(act(route(0, ["active", "pending"]), 0, 120, [raises[0], raise(150, 200)]), { kind: "roll", leg: 0 });
    assert.deepEqual(act(route(1, ["settled", "active"]), 0, 250), { kind: "roll", leg: 1 });
  });
  it("skips a raise that closed or that the balance is too small for", () => {
    assert.deepEqual(act(route(1, ["settled", "pending"]), 500, 250), { kind: "skip", leg: 1 });
    assert.deepEqual(act(route(1, ["settled", "pending"]), 9, 120), { kind: "skip", leg: 1 });
  });
  it("returns leftovers at the end, then stops", () => {
    assert.deepEqual(act(route(2, ["settled", "settled"]), 5, 300), { kind: "sweep" });
    assert.deepEqual(act(route(2, ["settled", "settled"]), 0, 300), { kind: "done" });
    assert.deepEqual(act(route(0, ["withdrawn", "pending"], true), 0, 10), { kind: "done" });
  });
});
