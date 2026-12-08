import { formatUsdCents } from "@carl/core";
import { budgetLine, defaultLimitLine } from "@carl/slack";
import type { MicroUsd } from "@carl/core";
import type { DefaultLimit } from "./workspace-limits.js";
import type {
  NearLimit,
  SpendBreakdown,
  SpendBudget,
  usageSummary,
  weeklyUsage,
} from "./spend-summary.js";

interface WorkspaceUsage {
  readonly month: SpendBreakdown;
  readonly nearLimit: readonly NearLimit[];
  readonly budget: SpendBudget | undefined;
  readonly defaultLimit: {
    readonly setting: DefaultLimit;
    readonly effective: MicroUsd | undefined;
  };
}

const usd = formatUsdCents;

function breakdownLines(label: string, spend: SpendBreakdown): string[] {
  const { model, sandbox, tool } = spend.byKind;
  const top = spend.top.map(({ memberId, spent }) => `<@${memberId}> ${usd(spent)}`).join(", ");
  return [
    `*${label}:* ${usd(spend.total)} (model ${usd(model)} · sandbox ${usd(sandbox)} · tool ${usd(tool)})`,
    ...(top ? [`Top members: ${top}`] : []),
  ];
}

function nearLimitLine(members: readonly NearLimit[]): string[] {
  if (!members.length) return [];
  const listed = members.map(
    ({ memberId, spent, limit }) => `<@${memberId}> ${usd(spent)} of ${usd(limit)}`,
  );
  return [`At or over 80% of their limit: ${listed.join(", ")}`];
}

export function memberUsageText(member: ReturnType<typeof usageSummary>["member"]): string {
  const lines = [`*Your Carl usage this month:* ${usd(member.spent)}`];
  if (member.limit === undefined || member.remaining === undefined) {
    lines.push("You don't have a monthly limit.");
  } else {
    lines.push(`Your monthly limit: ${usd(member.limit)}. Remaining: ${usd(member.remaining)}.`);
  }
  return lines.join("\n");
}

export function workspaceUsageText(usage: WorkspaceUsage): string {
  const { setting, effective } = usage.defaultLimit;
  return [
    ...breakdownLines("Workspace this month", usage.month),
    budgetLine(usage.budget),
    defaultLimitLine(setting, effective),
    ...nearLimitLine(usage.nearLimit),
  ].join("\n");
}

export function weeklyReportText(
  report: ReturnType<typeof weeklyUsage>,
  budget: SpendBudget | undefined,
): string {
  return [
    "*Carl weekly usage report*",
    ...breakdownLines("Last 7 days", report.week),
    ...breakdownLines("Month to date", report.month),
    budgetLine(budget),
    ...nearLimitLine(report.nearLimit),
  ].join("\n");
}

export function alertText(budget: SpendBudget, threshold: number): string {
  if (budget.kind === "cap") {
    return `Carl spend alert: this workspace has used ${String(threshold)}% of its monthly cap (${usd(budget.used)} of ${usd(budget.cap)}).${threshold >= 100 ? " New tasks stop until next month or until the cap is raised." : ""}`;
  }
  return `Carl spend alert: this workspace has used ${String(threshold)}% of the credits from its latest top-up (${usd(budget.used)} of ${usd(budget.base)}; ${usd(budget.available)} available).${threshold >= 100 ? " Add credits to keep Carl running." : ""}`;
}
