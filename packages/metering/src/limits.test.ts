import { SpendLimitError, memberId, microUsd, reservationId, taskId } from "@carl/core";
import type { LedgerEntry } from "@carl/core";
import { expect, it } from "vitest";
import { checkLimits, monthlyPeriod, summarizeOpenReservations, summarizeUsage } from "./limits.js";

const member = memberId.parse("member");
const other = memberId.parse("other");
const date = Date.parse("2026-12-04T10:00:00Z");
const period = monthlyPeriod(date);

it("uses UTC month boundaries, including across year-end", () => {
  expect(period).toEqual({
    from: Date.parse("2026-12-01T00:00:00Z"),
    until: Date.parse("2027-01-01T00:00:00Z"),
  });
});

it("includes open commitments and allows a request that exactly uses the limit", () => {
  const values = {
    cap: microUsd(20),
    memberLimit: microUsd(10),
    spentThisPeriod: microUsd(12),
    memberSpent: microUsd(4),
    reservedOpen: microUsd(5),
    memberReservedOpen: microUsd(3),
    request: microUsd(3),
  };
  expect(() => {
    checkLimits(values);
  }).not.toThrow();
  expect(() => {
    checkLimits({ ...values, request: microUsd(4) });
  }).toThrow(SpendLimitError);
  expect(() => {
    checkLimits({ ...values, reservedOpen: microUsd(4), request: microUsd(4) });
  }).toThrow("Monthly member spend limit reached");
  const { memberReservedOpen, ...shared } = values;
  expect(memberReservedOpen).toBe(3);
  expect(() => {
    checkLimits({ ...shared, memberLimit: microUsd(11) });
  }).toThrow("Monthly member spend limit reached");
});

it("summarizes settled spend by member and kind, and counts open holds across months", () => {
  const fields = {
    memberId: member,
    taskId: taskId.parse("task"),
    reservationId: reservationId.parse("old"),
    spendKind: "model",
    priceTableVersion: "test",
    createdAt: date,
  } as const;
  const settled = {
    ...fields,
    kind: "settle",
    amount: microUsd(7),
    idempotencyKey: "final-old",
  } as const;
  const otherSettled = {
    ...settled,
    memberId: other,
    spendKind: "tool",
    amount: microUsd(4),
    idempotencyKey: "final-other",
  } as const;
  const pending = {
    ...fields,
    reservationId: reservationId.parse("pending"),
    kind: "reserve",
    amount: microUsd(9),
    createdAt: period.from - 1,
    idempotencyKey: "hold",
  } as const;
  const entries: LedgerEntry[] = [
    settled,
    settled,
    otherSettled,
    { ...settled, idempotencyKey: "before", createdAt: period.from - 1 },
    { ...settled, idempotencyKey: "after", createdAt: period.until },
    { ...pending, reservationId: fields.reservationId, idempotencyKey: "old-hold" },
    pending,
    {
      ...pending,
      memberId: other,
      reservationId: reservationId.parse("other-pending"),
      idempotencyKey: "other-hold",
    },
  ];

  expect(summarizeUsage(entries, period)).toEqual({
    total: 11,
    byMember: new Map([
      [member, 7],
      [other, 4],
    ]),
    byKind: new Map([
      ["model", 7],
      ["tool", 4],
    ]),
  });
  expect(summarizeOpenReservations(entries, member)).toEqual({ total: 18, member: 9 });
});
