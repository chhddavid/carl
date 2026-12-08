import { formatUsdCents as usd } from "@carl/core";
import type { MicroUsd } from "@carl/core";
import type { BudgetView, DefaultLimitView } from "./home/types.js";

function percent(used: MicroUsd, base: MicroUsd): number {
  return base === 0 ? 100 : Number((BigInt(used) * 100n) / BigInt(base));
}

/** Shared by App Home, the `usage` command and the weekly report. */
export function budgetLine(budget: BudgetView | undefined): string {
  if (!budget) return "No monthly workspace cap.";
  if (budget.kind === "cap") {
    return `Monthly cap: ${usd(budget.used)} of ${usd(budget.cap)} (${String(percent(budget.used, budget.cap))}%).`;
  }
  return `Credits: ${usd(budget.available)} available. ${usd(budget.used)} used since the latest top-up (${String(percent(budget.used, budget.base))}% of ${usd(budget.base)}).`;
}

export function defaultLimitLine(
  setting: DefaultLimitView,
  effective: MicroUsd | undefined,
): string {
  if (setting.kind === "none") return "Default member limit: none.";
  if (effective === undefined) return "Default member limit: none set.";
  return setting.kind === "inherit"
    ? `Default member limit: ${usd(effective)} (from configuration).`
    : `Default member limit: ${usd(effective)}.`;
}
