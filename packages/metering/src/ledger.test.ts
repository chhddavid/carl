import {
  InsufficientFundsError,
  ReservationError,
  ValidationError,
  memberId,
  microUsd,
  reservationId,
  taskId,
} from "@carl/core";
import type { LedgerEntry } from "@carl/core";
import fc from "fast-check";
import { expect, it } from "vitest";
import { applyEntry, emptyLedger, splitRefund, splitReservation } from "./ledger.js";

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

function money(kind: "topup" | "grant" | "refund", amount: number, idempotencyKey: string) {
  return { kind, amount: microUsd(amount), idempotencyKey, createdAt: 0 } as const;
}

it("opens and closes a zero-cost reservation on an empty ledger", () => {
  const reserve = {
    ...metadata,
    kind: "reserve",
    amount: microUsd(0),
    reservationId: id,
    idempotencyKey: "reserve",
  } as const;
  const reserved = applyEntry(emptyLedger(), reserve).state;
  expect(reserved.open.get(id)?.reserved).toBe(0);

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
  const funded = applyEntry(emptyLedger(), money("topup", 20, "fund")).state;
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
  expect(reserved.open.get(id)?.reserved).toBe(10);
});

const reserve = (amount: number, key = "reserve") =>
  ({
    ...metadata,
    kind: "reserve",
    amount: microUsd(amount),
    reservationId: id,
    idempotencyKey: key,
  }) as const;

it("keeps the two buckets apart and spends included credits first", () => {
  let state = applyEntry(emptyLedger(), money("topup", 50, "top")).state;
  state = applyEntry(state, money("grant", 30, "grant")).state;
  expect([state.included, state.purchased, state.available]).toEqual([30, 50, 80]);

  const held = applyEntry(state, reserve(40)).state;
  expect([held.included, held.purchased]).toEqual([0, 40]);
  expect(held.open.get(id)).toEqual({ reserved: 40, included: 30, purchased: 10, forfeit: false });

  const settled = applyEntry(held, { ...reserve(25, "settle"), kind: "settle" }).state;
  // 25 is charged: 25 from included, so 5 included and 10 purchased go back.
  expect([settled.included, settled.purchased]).toEqual([5, 50]);

  const released = applyEntry(held, { ...reserve(0, "release"), kind: "release" }).state;
  expect([released.included, released.purchased]).toEqual([30, 50]);
});

it("refuses a reservation the buckets cannot cover and keeps refunds to purchased credits", () => {
  const state = applyEntry(applyEntry(emptyLedger(), money("topup", 10, "t")).state, {
    ...money("grant", 5, "g"),
  }).state;
  expect(() => applyEntry(state, reserve(16))).toThrow(InsufficientFundsError);
  expect(() => applyEntry(state, money("refund", 11, "r"))).toThrow(InsufficientFundsError);
  expect(applyEntry(state, money("refund", 10, "r")).state.purchased).toBe(0);
  expect(applyEntry(state, reserve(15)).state.available).toBe(0);
});

it("wipes the whole included bucket on expire and forfeits unused included credits of open holds", () => {
  let state = applyEntry(emptyLedger(), money("topup", 20, "top")).state;
  state = applyEntry(state, money("grant", 30, "grant")).state;
  state = applyEntry(state, reserve(40)).state;
  state = applyEntry(state, money("grant", 7, "grant2")).state;
  const expire = {
    kind: "expire",
    amount: microUsd(7),
    idempotencyKey: "expire",
    createdAt: 0,
  } as const;
  expect(() => applyEntry(state, { ...expire, amount: microUsd(6) })).toThrow(ValidationError);
  state = applyEntry(state, expire).state;
  expect([state.included, state.purchased]).toEqual([0, 10]);

  // 40 was reserved (30 included, 10 purchased); 10 is charged, 20 included would have come back.
  const closed = applyEntry(state, { ...reserve(10, "settle"), kind: "settle" }).state;
  expect([closed.included, closed.purchased]).toEqual([0, 20]);
});

it("splits reservations and refunds without losing a unit", () => {
  expect(splitReservation(microUsd(3), microUsd(10))).toEqual({ included: 3, purchased: 7 });
  const hold = {
    reserved: microUsd(10),
    included: microUsd(3),
    purchased: microUsd(7),
    forfeit: false,
  };
  expect(splitRefund(hold, microUsd(2))).toEqual({ included: 1, purchased: 7 });
  expect(splitRefund(hold, microUsd(8))).toEqual({ included: 0, purchased: 2 });
  expect(splitRefund({ ...hold, forfeit: true }, microUsd(2))).toEqual({
    included: 0,
    purchased: 7,
  });
});

const operation = fc.record({
  kind: fc.constantFrom("topup", "grant", "expire", "reserve", "settle", "release", "refund"),
  cents: fc.integer({ min: 0, max: 200 }),
  reservation: fc.integer({ min: 0, max: 8 }),
  key: fc.integer({ min: 0, max: 30 }),
  replay: fc.boolean(),
});

interface ModelHold {
  reserved: number;
  included: number;
  purchased: number;
  forfeit: boolean;
}

it("conserves both buckets over random valid, rejected, and replayed entries", () => {
  fc.assert(
    fc.property(fc.array(operation, { minLength: 5, maxLength: 120 }), (operations) => {
      let state = emptyLedger();
      let included = 0;
      let purchased = 0;
      let inflow = 0;
      let outflow = 0;
      const open = new Map<string, ModelHold>();
      const used = new Set<string>();
      const seen = new Map<string, LedgerEntry>();

      for (const operation of operations) {
        const idempotencyKey = String(operation.key);
        // An expire entry must carry exactly what the included bucket holds.
        const cents = operation.kind === "expire" ? included : operation.cents * 10_000;
        const fields = { ...metadata, idempotencyKey, amount: microUsd(cents) };
        const entry: LedgerEntry =
          operation.kind === "topup" ||
          operation.kind === "refund" ||
          operation.kind === "grant" ||
          operation.kind === "expire"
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

        if (entry.kind === "refund" && entry.amount > purchased) {
          expect(() => applyEntry(state, entry)).toThrow(InsufficientFundsError);
          continue;
        }
        if (entry.kind === "reserve") {
          if (entry.amount - Math.min(included, entry.amount) > purchased) {
            expect(() => applyEntry(state, entry)).toThrow(InsufficientFundsError);
            continue;
          }
          if (used.has(entry.reservationId)) {
            expect(() => applyEntry(state, entry)).toThrow(ReservationError);
            continue;
          }
        }
        if (entry.kind === "settle" || entry.kind === "release") {
          const hold = open.get(entry.reservationId);
          if (hold === undefined) {
            expect(() => applyEntry(state, entry)).toThrow(ReservationError);
            continue;
          }
          const charged = entry.kind === "settle" ? Math.min(hold.reserved, entry.amount) : 0;
          const chargedIncluded = Math.min(hold.included, charged);
          const backIncluded = hold.forfeit ? 0 : hold.included - chargedIncluded;
          included += backIncluded;
          purchased += hold.purchased - (charged - chargedIncluded);
          outflow += charged + (hold.forfeit ? hold.included - chargedIncluded : 0);
          open.delete(entry.reservationId);
        }

        switch (entry.kind) {
          case "topup":
            purchased += entry.amount;
            inflow += entry.amount;
            break;
          case "grant":
            included += entry.amount;
            inflow += entry.amount;
            break;
          case "expire":
            outflow += included;
            included = 0;
            for (const hold of open.values()) hold.forfeit = true;
            break;
          case "refund":
            purchased -= entry.amount;
            outflow += entry.amount;
            break;
          case "reserve": {
            const fromIncluded = Math.min(included, entry.amount);
            included -= fromIncluded;
            purchased -= entry.amount - fromIncluded;
            open.set(entry.reservationId, {
              reserved: entry.amount,
              included: fromIncluded,
              purchased: entry.amount - fromIncluded,
              forfeit: false,
            });
            used.add(entry.reservationId);
            break;
          }
        }
        const before = state;
        state = applyEntry(state, entry).state;
        seen.set(idempotencyKey, entry);
        expect(before.seen.has(idempotencyKey)).toBe(false);
        expect(state.included).toBe(included);
        expect(state.purchased).toBe(purchased);
        expect(state.included).toBeGreaterThanOrEqual(0);
        expect(state.purchased).toBeGreaterThanOrEqual(0);
        expect(state.available).toBe(included + purchased);
        // Every unit that came in is still held, in a hold, or gone for a recorded reason.
        const held = [...open.values()].reduce((sum, hold) => sum + hold.reserved, 0);
        expect(state.available + held + outflow).toBe(inflow);
        expect(state.open).toEqual(open);
      }
    }),
    { numRuns: 400 },
  );
});
