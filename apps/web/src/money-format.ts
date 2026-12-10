import { formatUsd, microUsd } from "@carl/core";
import type { MicroUsd } from "@carl/core";

const microsPerCent = 10_000;

/** A balance to the cent, rounded down so it never shows more credit than is left. */
export function balanceUsd(amount: MicroUsd): string {
  return formatUsd(microUsd(Math.floor(amount / microsPerCent) * microsPerCent));
}
