import {
  InsufficientFundsError,
  ReservationError,
  addMicroUsd,
  microUsd,
  subtractMicroUsd,
} from "@carl/core";
import type { LedgerEntry, MicroUsd, ReservationId } from "@carl/core";

export interface LedgerState {
  readonly available: MicroUsd;
  readonly open: ReadonlyMap<ReservationId, MicroUsd>;
  readonly seen: ReadonlySet<string>;
  readonly closed: ReadonlySet<ReservationId>;
}

export function emptyLedger(): LedgerState {
  return { available: microUsd(0), open: new Map(), seen: new Set(), closed: new Set() };
}

export function clampSettlement(reserved: MicroUsd, actual: MicroUsd) {
  const charged = microUsd(Math.min(actual, reserved));
  return {
    charged,
    overrun: subtractMicroUsd(actual, charged),
    unused: subtractMicroUsd(reserved, charged),
  };
}

export function applyEntry(
  state: LedgerState,
  entry: LedgerEntry,
): { state: LedgerState; overrun: MicroUsd } {
  let overrun = microUsd(0);
  if (state.seen.has(entry.idempotencyKey)) return { state, overrun };

  let { available, open, closed } = state;
  switch (entry.kind) {
    case "topup":
      available = addMicroUsd(available, entry.amount);
      break;
    case "refund":
    case "reserve": {
      if (entry.amount > available) throw new InsufficientFundsError();
      available = subtractMicroUsd(available, entry.amount);
      if (entry.kind === "reserve") {
        if (open.has(entry.reservationId) || closed.has(entry.reservationId))
          throw new ReservationError("Reservation already exists");
        open = new Map(open).set(entry.reservationId, entry.amount);
      }
      break;
    }
    case "settle":
    case "release": {
      const reserved = open.get(entry.reservationId);
      if (reserved === undefined) throw new ReservationError("Reservation is not open");
      const settlement = clampSettlement(
        reserved,
        entry.kind === "release" ? microUsd(0) : entry.amount,
      );
      overrun = settlement.overrun;
      available = addMicroUsd(available, settlement.unused);
      const remaining = new Map(open);
      remaining.delete(entry.reservationId);
      open = remaining;
      closed = new Set(closed).add(entry.reservationId);
      break;
    }
  }

  return {
    state: { available, open, closed, seen: new Set(state.seen).add(entry.idempotencyKey) },
    overrun,
  };
}
