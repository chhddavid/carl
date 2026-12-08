import { backgroundTaskId, memberId, microUsd, reservationId, taskId } from "@carl/core";
import type { LedgerEntry } from "@carl/core";
import { expect, it } from "vitest";
import { isoWeek, usageSummary, weeklyUsage } from "../src/spend-summary.js";

it("keys weekly reports by ISO week, including year boundaries", () => {
  expect(isoWeek(Date.parse("2026-12-07T15:00:00Z"))).toBe("2026-W50");
  expect(isoWeek(Date.parse("2026-12-13T23:59:59Z"))).toBe("2026-W50");
  expect(isoWeek(Date.parse("2026-12-14T00:00:00Z"))).toBe("2026-W51");
  expect(isoWeek(Date.parse("2027-01-01T00:00:00Z"))).toBe("2026-W53");
  expect(isoWeek(Date.parse("2024-12-30T00:00:00Z"))).toBe("2025-W01");
});

it("leaves background spend out of member figures but keeps it in totals", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  const installer = memberId.parse("U_INSTALLER");
  const settled = (task: string, amount: number): LedgerEntry => ({
    kind: "settle",
    idempotencyKey: task,
    amount: microUsd(amount),
    createdAt: now - 1_000,
    reservationId: reservationId.parse(`r-${task}`),
    memberId: installer,
    taskId: taskId.parse(task),
    spendKind: "model",
    priceTableVersion: "test",
  });
  const entries = [settled("Ev_1", 900), settled(backgroundTaskId("C1"), 5_000)];
  const limitFor = () => microUsd(1_000);

  const summary = usageSummary(entries, now, installer, limitFor);
  expect(summary.member.spent).toBe(900);
  expect(summary.month.total).toBe(5_900);
  expect(summary.month.top).toEqual([{ memberId: installer, spent: 900 }]);
  expect(summary.nearLimit).toEqual([{ memberId: installer, spent: 900, limit: 1_000 }]);
  expect(weeklyUsage(entries, now, limitFor).week.top).toEqual([
    { memberId: installer, spent: 900 },
  ]);
});
