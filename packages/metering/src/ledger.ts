import {
  InsufficientFundsError,
  ReservationError,
  ValidationError,
  addMicroUsd,
  microUsd,
  subtractMicroUsd,
} from "@carl/core";
import type { LedgerEntry, MicroUsd, ReservationId } from "@carl/core";

/** What a reservation took from each bucket. `forfeit` marks a cycle that ended while it was open. */
export interface Hold {
  readonly reserved: MicroUsd;
  readonly included: MicroUsd;
  readonly purchased: MicroUsd;
  readonly forfeit: boolean;
}

export interface LedgerState {
  /** Both buckets together: what auto top-up watches and what a reservation can draw on. */
  readonly available: MicroUsd;
  readonly included: MicroUsd;
  readonly purchased: MicroUsd;
  readonly open: ReadonlyMap<ReservationId, Hold>;
  readonly seen: ReadonlySet<string>;
  readonly closed: ReadonlySet<ReservationId>;
}

export function emptyLedger(): LedgerState {
  return {
    available: microUsd(0),
    included: microUsd(0),
    purchased: microUsd(0),
    open: new Map(),
    seen: new Set(),
    closed: new Set(),
  };
}

export function clampSettlement(reserved: MicroUsd, actual: MicroUsd) {
  const charged = microUsd(Math.min(actual, reserved));
  return {
    charged,
    overrun: subtractMicroUsd(actual, charged),
    unused: subtractMicroUsd(reserved, charged),
  };
}

/** A reservation spends the included bucket first, then the purchased one. */
export function splitReservation(included: MicroUsd, amount: MicroUsd) {
  const fromIncluded = microUsd(Math.min(included, amount));
  return { included: fromIncluded, purchased: subtractMicroUsd(amount, fromIncluded) };
}

/**
 * What a closed reservation gives back. The charge is taken from the included part first, so the
 * unused included part is returned unless the cycle ended while the hold was open.
 */
export function splitRefund(hold: Hold, charged: MicroUsd) {
  const chargedIncluded = microUsd(Math.min(hold.included, charged));
  return {
    included: hold.forfeit ? microUsd(0) : subtractMicroUsd(hold.included, chargedIncluded),
    purchased: subtractMicroUsd(hold.purchased, subtractMicroUsd(charged, chargedIncluded)),
  };
}

export function applyEntry(
  state: LedgerState,
  entry: LedgerEntry,
): { state: LedgerState; overrun: MicroUsd } {
  let overrun = microUsd(0);
  if (state.seen.has(entry.idempotencyKey)) return { state, overrun };

  let { included, purchased, open, closed } = state;
  switch (entry.kind) {
    case "topup":
      purchased = addMicroUsd(purchased, entry.amount);
      break;
    case "grant":
      included = addMicroUsd(included, entry.amount);
      break;
    case "expire": {
      if (entry.amount !== included) throw new ValidationError("Expire must wipe the whole bucket");
      included = microUsd(0);
      open = new Map([...open].map(([id, hold]) => [id, { ...hold, forfeit: true }]));
      break;
    }
    case "refund":
      if (entry.amount > purchased) throw new InsufficientFundsError();
      purchased = subtractMicroUsd(purchased, entry.amount);
      break;
    case "reserve": {
      const split = splitReservation(included, entry.amount);
      if (split.purchased > purchased) throw new InsufficientFundsError();
      if (open.has(entry.reservationId) || closed.has(entry.reservationId))
        throw new ReservationError("Reservation already exists");
      included = subtractMicroUsd(included, split.included);
      purchased = subtractMicroUsd(purchased, split.purchased);
      open = new Map(open).set(entry.reservationId, {
        reserved: entry.amount,
        ...split,
        forfeit: false,
      });
      break;
    }
    case "settle":
    case "release": {
      const hold = open.get(entry.reservationId);
      if (hold === undefined) throw new ReservationError("Reservation is not open");
      const settlement = clampSettlement(
        hold.reserved,
        entry.kind === "release" ? microUsd(0) : entry.amount,
      );
      overrun = settlement.overrun;
      const back = splitRefund(hold, settlement.charged);
      included = addMicroUsd(included, back.included);
      purchased = addMicroUsd(purchased, back.purchased);
      const remaining = new Map(open);
      remaining.delete(entry.reservationId);
      open = remaining;
      closed = new Set(closed).add(entry.reservationId);
      break;
    }
  }

  return {
    state: {
      included,
      purchased,
      available: addMicroUsd(included, purchased),
      open,
      closed,
      seen: new Set(state.seen).add(entry.idempotencyKey),
    },
    overrun,
  };
}
