import { ValidationError, isBackgroundTask, microUsd } from "@carl/core";
import type { Ledger, MemberId, MicroUsd, SpendRequest, WorkspaceId } from "@carl/core";
import {
  checkLimits,
  monthlyPeriod,
  summarizeOpenReservations,
  summarizeUsage,
} from "@carl/metering";

export interface WorkspaceSpendOptions {
  readonly workspaceId: WorkspaceId;
  readonly ledger: Ledger;
  readonly cap?: MicroUsd;
  readonly memberLimit?: (member: MemberId) => MicroUsd | undefined;
}

const reservationLookback = 2 * 24 * 60 * 60 * 1_000;

/** One instance serializes checks and ledger changes for the entire workspace. */
export class WorkspaceSpend {
  private tail = Promise.resolve();

  constructor(private readonly options: WorkspaceSpendOptions) {}

  get workspaceId() {
    return this.options.workspaceId;
  }

  get ledger() {
    return this.options.ledger;
  }

  async check(request: SpendRequest, now: number): Promise<void> {
    if (this.workspaceId !== request.workspaceId)
      throw new ValidationError("Workspace does not match billing account");

    const cap = this.options.cap;
    // Background work is workspace spend: no member asked for it, so no member limit applies.
    const memberLimit = isBackgroundTask(request.taskId)
      ? undefined
      : this.options.memberLimit?.(request.memberId);
    if (cap === undefined && memberLimit === undefined) return;

    const period = monthlyPeriod(now);
    // Holds older than two days before month start are stale for limit checks.
    const entries = await this.ledger.entries(this.workspaceId, {
      from: period.from - reservationLookback,
      until: period.until,
    });
    const usage = summarizeUsage(entries, period);
    const open = summarizeOpenReservations(entries, request.memberId);
    // Background spend recorded under a member (the installer) is not theirs.
    const own = entries.filter((entry) => !("taskId" in entry) || !isBackgroundTask(entry.taskId));
    const memberUsage = summarizeUsage(own, period);
    const memberOpen = summarizeOpenReservations(own, request.memberId);
    checkLimits({
      ...(cap === undefined ? {} : { cap }),
      ...(memberLimit === undefined ? {} : { memberLimit }),
      spentThisPeriod: usage.total,
      memberSpent: memberUsage.byMember.get(request.memberId) ?? microUsd(0),
      reservedOpen: open.total,
      memberReservedOpen: memberOpen.member,
      request: request.maxCost,
    });
  }

  serial<Result>(operation: () => Promise<Result>): Promise<Result> {
    const result = this.tail.then(operation);
    const unblock = () => undefined;
    this.tail = result.then(unblock, unblock);
    return result;
  }
}
