import { usd } from "@carl/core";
import type { MicroUsd } from "@carl/core";

const maxLimit = usd(100_000);

export const limitAmountHelp =
  "Use a dollar amount above $0 and up to $100,000 with at most 2 decimals, or `none`.";

/**
 * A spend limit typed by an admin, in the `usage` command or an App Home modal.
 * `none` clears the limit (null). An invalid amount is undefined.
 */
export function readLimitAmount(input: string): MicroUsd | null | undefined {
  const text = input.trim();
  if (/^none$/i.test(text)) return null;
  const [, dollars] = /^\$?(\d{1,6}(?:\.\d{1,2})?)$/.exec(text) ?? [];
  if (dollars === undefined) return;
  const amount = usd(dollars);
  return amount > 0 && amount <= maxLimit ? amount : undefined;
}
