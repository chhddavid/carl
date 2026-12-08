import { isBackgroundTask, microUsd, subtractMicroUsd } from "@carl/core";
import type { LedgerEntry, MemberId, MicroUsd, SpendKind } from "@carl/core";
import { monthlyPeriod, summarizeUsage } from "@carl/metering";

const dayMs = 24 * 60 * 60 * 1_000;
const topMembers = 10;

interface Period {
  readonly from: number;
  readonly until: number;
}

/** What the workspace pays against: a monthly cap (self-host) or prepaid credits (hosted). */
export type SpendBudget =
  | {
      readonly kind: "cap";
      readonly period: string;
      readonly cap: MicroUsd;
      readonly used: MicroUsd;
    }
  | {
      readonly kind: "balance";
      readonly period: string;
      readonly base: MicroUsd;
      readonly used: MicroUsd;
      readonly available: MicroUsd;
    };

interface MemberSpend {
  readonly memberId: MemberId;
  readonly spent: MicroUsd;
}

export interface SpendBreakdown {
  readonly total: MicroUsd;
  readonly byKind: Readonly<Record<SpendKind, MicroUsd>>;
  readonly top: readonly MemberSpend[];
}

export interface NearLimit extends MemberSpend {
  readonly limit: MicroUsd;
}

type LimitFor = (member: MemberId) => MicroUsd | undefined;
type Usage = ReturnType<typeof summarizeUsage>;

/**
 * Totals cover all spend; per-member figures leave out background work, which no member asked
 * for even when the ledger records it under one (the installer).
 */
function summarize(entries: readonly LedgerEntry[], period: Period) {
  const own = entries.filter((entry) => !("taskId" in entry) || !isBackgroundTask(entry.taskId));
  return { all: summarizeUsage(entries, period), members: summarizeUsage(own, period).byMember };
}

function breakdown({ all, members: byMember }: ReturnType<typeof summarize>): SpendBreakdown {
  const members = [...byMember].map(([memberId, spent]) => ({ memberId, spent }));
  members.sort((a, b) => b.spent - a.spent || a.memberId.localeCompare(b.memberId));
  return {
    total: all.total,
    byKind: {
      model: all.byKind.get("model") ?? microUsd(0),
      sandbox: all.byKind.get("sandbox") ?? microUsd(0),
      tool: all.byKind.get("tool") ?? microUsd(0),
    },
    top: members.slice(0, topMembers),
  };
}

function nearLimit(members: Usage["byMember"], limitFor: LimitFor): NearLimit[] {
  return [...members].flatMap(([memberId, spent]) => {
    const limit = limitFor(memberId);
    // At or over 80%: spent / limit >= 4 / 5.
    if (limit === undefined || spent === 0 || BigInt(spent) * 5n < BigInt(limit) * 4n) return [];
    return [{ memberId, spent, limit }];
  });
}

/** Ledger entries needed for month-to-date and the last seven days. */
export function reportWindow(now: number): Period {
  return { from: Math.min(monthlyPeriod(now).from, now - 7 * dayMs), until: now + 1 };
}

export function usageSummary(
  entries: readonly LedgerEntry[],
  now: number,
  member: MemberId,
  limitFor: LimitFor,
) {
  const month = summarize(entries, monthlyPeriod(now));
  const spent = month.members.get(member) ?? microUsd(0);
  const limit = limitFor(member);
  return {
    member: {
      spent,
      limit,
      remaining:
        limit === undefined ? undefined : subtractMicroUsd(limit, spent > limit ? limit : spent),
    },
    month: breakdown(month),
    nearLimit: nearLimit(month.members, limitFor),
  };
}

export function weeklyUsage(entries: readonly LedgerEntry[], now: number, limitFor: LimitFor) {
  const month = summarize(entries, monthlyPeriod(now));
  return {
    week: breakdown(summarize(entries, { from: now - 7 * dayMs, until: now + 1 })),
    month: breakdown(month),
    nearLimit: nearLimit(month.members, limitFor),
  };
}

/** ISO 8601 week, such as 2026-W49, for deduplicating the weekly report. */
export function isoWeek(now: number): string {
  const date = new Date(now);
  date.setUTCHours(0, 0, 0, 0);
  // Thursday decides the ISO year.
  date.setUTCDate(date.getUTCDate() + 3 - ((date.getUTCDay() + 6) % 7));
  const year = date.getUTCFullYear();
  const week = Math.ceil(((date.getTime() - Date.UTC(year, 0, 1)) / dayMs + 1) / 7);
  return `${String(year)}-W${String(week).padStart(2, "0")}`;
}
