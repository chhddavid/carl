import { formatUsd, microUsd } from "@carl/core";
import type { MicroUsd } from "@carl/core";

const microsPerCent = 10_000;

/** A balance to the cent, rounded down so it never shows more credit than is left. */
export function balanceUsd(amount: MicroUsd): string {
  return formatUsd(microUsd(Math.floor(amount / microsPerCent) * microsPerCent));
}

/** A ledger amount to the nearest cent, with amounts under a cent shown as "<$0.01". */
export function entryUsd(amount: MicroUsd): string {
  if (amount > 0 && amount < microsPerCent) return "<$0.01";
  return formatUsd(microUsd(Math.round(amount / microsPerCent) * microsPerCent));
}
