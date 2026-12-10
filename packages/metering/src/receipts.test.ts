import { memberId, microUsd, reservationId, taskId } from "@carl/core";
import type { LedgerEntry, SpendKind } from "@carl/core";
import { expect, it } from "vitest";
import { applyFee } from "./cost.js";
import { buildReceipt, splitFee } from "./receipts.js";

const task = taskId.parse("task-1");

function row(
  kind: "reserve" | "settle" | "release",
  spendKind: SpendKind,
  id: string,
  amount: number,
  createdAt = 1,
): LedgerEntry {
  return {
    kind,
    spendKind,
    reservationId: reservationId.parse(id),
    memberId: memberId.parse("member"),
    taskId: task,
    priceTableVersion: "test",
    amount: microUsd(amount),
    idempotencyKey: `${kind}:${id}`,
    createdAt,
  };
}

// What the hosted gate settles: the cost plus its fee.
const charged = (cost: number, bps = 2_000) => cost + applyFee(microUsd(cost), bps);

it("splits a charge back into its cost and fee", () => {
  for (const cost of [0, 1, 3, 7, 99, 1_234, 56_789, 1_000_001]) {
    const total = microUsd(charged(cost));
    expect(splitFee(total, 2_000)).toEqual({ cost, fee: total - cost });
  }
  expect(splitFee(microUsd(0), 2_000)).toEqual({ cost: 0, fee: 0 });
  // A charge no fee rounding produces still splits into a cost and a fee that add up.
  const odd = splitFee(microUsd(1_000), 977);
  expect(odd.cost + odd.fee).toBe(1_000);
});

it("builds a receipt with model, server time and the fee as their own lines", () => {
  const model = charged(10_000);
  const sandbox = charged(10_000);
  const receipt = buildReceipt(
    [
      row("reserve", "model", "m1", charged(20_000), 10),
      row("settle", "model", "m1", model, 11),
      row("reserve", "sandbox", "s1", charged(50_000), 12),
      row("settle", "sandbox", "s1", sandbox, 40),
    ],
    2_000,
  );
  expect(receipt).toEqual({
    taskId: task,
    at: 40,
    ownKey: false,
    usedSandbox: true,
    model: 10_000,
    sandbox: 10_000,
    tools: 0,
    fee: 4_000,
    total: model + sandbox,
    feeBps: 2_000,
    pending: false,
  });
});

it("adds several settled steps and leaves open, released and unsettled holds out", () => {
  const receipt = buildReceipt(
    [
      row("reserve", "model", "a", charged(5_000)),
      row("settle", "model", "a", charged(1_000), 5),
      row("reserve", "model", "b", charged(5_000)),
      row("settle", "model", "b", charged(2_000), 9),
      row("reserve", "model", "c", charged(5_000)),
      row("release", "model", "c", 0, 10),
      row("reserve", "tool", "d", charged(5_000)),
    ],
    2_000,
  );
  expect(receipt).toMatchObject({ model: 3_000, fee: 600, total: 3_600, tools: 0, at: 9 });
  expect(receipt?.usedSandbox).toBe(false);
});

it("shows paid tools at cost with their own fee", () => {
  const receipt = buildReceipt(
    [row("reserve", "tool", "t", charged(5_000)), row("settle", "tool", "t", charged(5_000), 3)],
    2_000,
  );
  expect(receipt).toMatchObject({ tools: 5_000, fee: 1_000, total: 6_000, model: 0 });
});

it("marks a task on the workspace's own key, which cost nothing", () => {
  const receipt = buildReceipt(
    [
      row("reserve", "model", "m", 0),
      row("settle", "model", "m", 0, 2),
      row("reserve", "sandbox", "s", 0),
      row("settle", "sandbox", "s", 0, 6),
    ],
    2_000,
  );
  expect(receipt).toMatchObject({ ownKey: true, usedSandbox: true, fee: 0, total: 0, at: 6 });
});

it("is not on an own key when any model hold had a price, or there was no model call", () => {
  const mixed = buildReceipt(
    [
      row("reserve", "model", "m", 0),
      row("settle", "model", "m", 0),
      row("reserve", "model", "n", 5),
      row("settle", "model", "n", 5, 2),
    ],
    2_000,
  );
  expect(mixed?.ownKey).toBe(false);
  const noModel = buildReceipt(
    [row("reserve", "tool", "t", 12), row("settle", "tool", "t", 12)],
    2_000,
  );
  expect(noModel?.ownKey).toBe(false);
});

it("has no receipt until something settles", () => {
  expect(buildReceipt([], 2_000)).toBeUndefined();
  expect(buildReceipt([row("reserve", "model", "m", 100)], 2_000)).toBeUndefined();
  const topup: LedgerEntry = {
    kind: "topup",
    amount: microUsd(5),
    idempotencyKey: "t",
    createdAt: 1,
  };
  expect(buildReceipt([topup], 2_000)).toBeUndefined();
});

it("marks a receipt pending while a hold of the task is still open, and done once it settles", () => {
  const settled = [
    row("reserve", "model", "m1", charged(20_000), 10),
    row("settle", "model", "m1", charged(10_000), 11),
  ];
  const open = [...settled, row("reserve", "model", "m2", charged(20_000), 12)];
  expect(buildReceipt(open, 2_000)?.pending).toBe(true);
  // A hold released unused counts as closed, and so does one settled later.
  expect(buildReceipt([...open, row("release", "model", "m2", 0, 13)], 2_000)?.pending).toBe(false);
  expect(
    buildReceipt([...open, row("settle", "model", "m2", charged(5_000), 13)], 2_000)?.pending,
  ).toBe(false);
  expect(buildReceipt(settled, 2_000)?.pending).toBe(false);
});
