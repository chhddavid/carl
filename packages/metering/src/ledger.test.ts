import {
  InsufficientFundsError,
  ReservationError,
  memberId,
  microUsd,
  reservationId,
  taskId,
} from "@carl/core";
import type { LedgerEntry } from "@carl/core";
import fc from "fast-check";
import { expect, it } from "vitest";
import { applyEntry, emptyLedger } from "./ledger.js";

const member = memberId.parse("member");
const task = taskId.parse("task");
const id = reservationId.parse("reservation");
const metadata = {
  createdAt: 0,
  memberId: member,
  taskId: task,
  spendKind: "tool",
  priceTableVersion: "test",
} as const;

it("opens and closes a zero-cost reservation on an empty ledger", () => {
  const reserve = {
    ...metadata,
    kind: "reserve",
    amount: microUsd(0),
    reservationId: id,
    idempotencyKey: "reserve",
  } as const;
  const reserved = applyEntry(emptyLedger(), reserve).state;
  expect(reserved.open.get(id)).toBe(0);

  const { state, overrun } = applyEntry(reserved, {
    ...reserve,
    kind: "settle",
    idempotencyKey: "settle",
  });
  expect(state.available).toBe(0);
  expect(overrun).toBe(0);
  expect(state.open.has(id)).toBe(false);
  expect(state.closed.has(id)).toBe(true);
  expect([...state.seen]).toEqual(["reserve", "settle"]);
});

it("clamps overruns and permits one terminal entry per reservation", () => {
  const funded = applyEntry(emptyLedger(), {
    kind: "topup",
    amount: microUsd(20),
    idempotencyKey: "fund",
    createdAt: 0,
  }).state;
  const reserve = {
    ...metadata,
    kind: "reserve",
    amount: microUsd(10),
    reservationId: id,
    idempotencyKey: "reserve",
  } as const;
  const reserved = applyEntry(funded, reserve).state;
  expect(applyEntry(reserved, reserve).state).toBe(reserved);
  expect(() => applyEntry(reserved, { ...reserve, idempotencyKey: "duplicate-id" })).toThrow(
    ReservationError,
  );

  const settle = {
    ...reserve,
    kind: "settle",
    amount: microUsd(17),
    idempotencyKey: "settle",
  } as const;
  const { state, overrun } = applyEntry(reserved, settle);
  expect(state.available).toBe(10);
  expect(overrun).toBe(7);
  expect(applyEntry(state, settle).state).toBe(state);
  expect(() => applyEntry(state, { ...reserve, idempotencyKey: "reopen" })).toThrow(
    ReservationError,
  );
  expect(() =>
    applyEntry(state, { ...settle, kind: "release", idempotencyKey: "release" }),
  ).toThrow(ReservationError);
  expect(reserved.open.get(id)).toBe(10);
});

const operation = fc.record({
  kind: fc.constantFrom("topup", "reserve", "settle", "release", "refund"),
  cents: fc.integer({ min: 0, max: 200 }),
  reservation: fc.integer({ min: 0, max: 8 }),
  key: fc.integer({ min: 0, max: 30 }),
  replay: fc.boolean(),
});

it("conserves balance over random valid, rejected, and replayed entries", () => {
  fc.assert(
    fc.property(fc.array(operation, { minLength: 5, maxLength: 100 }), (operations) => {
      let state = emptyLedger();
      let topups = 0;
      let refunds = 0;
      let settled = 0;
      const open = new Map<string, number>();
      const used = new Set<string>();
      const seen = new Map<string, LedgerEntry>();

      for (const operation of operations) {
        const idempotencyKey = String(operation.key);
        const fields = { ...metadata, idempotencyKey, amount: microUsd(operation.cents * 10_000) };
        const entry: LedgerEntry =
          operation.kind === "topup" || operation.kind === "refund"
            ? { ...fields, kind: operation.kind }
            : {
                ...fields,
                kind: operation.kind,
                reservationId: reservationId.parse(String(operation.reservation)),
              };

        const duplicate = seen.get(idempotencyKey);
        if (duplicate) {
          expect(applyEntry(state, operation.replay ? duplicate : entry).state).toBe(state);
          continue;
        }

        if (
          (entry.kind === "refund" || entry.kind === "reserve") &&
          entry.amount > state.available
        ) {
          expect(() => applyEntry(state, entry)).toThrow(InsufficientFundsError);
          continue;
        }

        if (entry.kind === "reserve" && used.has(entry.reservationId)) {
          expect(() => applyEntry(state, entry)).toThrow(ReservationError);
          continue;
        }
        if (entry.kind === "settle" || entry.kind === "release") {
          const maximum = open.get(entry.reservationId);
          if (maximum === undefined) {
            expect(() => applyEntry(state, entry)).toThrow(ReservationError);
            continue;
          }
          if (entry.kind === "settle") settled += Math.min(maximum, entry.amount);
          open.delete(entry.reservationId);
        }

        switch (entry.kind) {
          case "topup":
            topups += entry.amount;
            break;
          case "refund":
            refunds += entry.amount;
            break;
          case "reserve":
            open.set(entry.reservationId, entry.amount);
            used.add(entry.reservationId);
            break;
        }
        const before = state;
        state = applyEntry(state, entry).state;
        seen.set(idempotencyKey, entry);
        expect(before.seen.has(idempotencyKey)).toBe(false);
        expect(state.available).toBeGreaterThanOrEqual(0);
        expect(state.available).toBe(
          topups - refunds - settled - [...open.values()].reduce((a, b) => a + b, 0),
        );
        expect(state.open).toEqual(open);
      }
    }),
    { numRuns: 300 },
  );
});
