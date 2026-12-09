import {
  InsufficientFundsError,
  SandboxLimitError,
  SpendLimitError,
  addMicroUsd,
  isBackgroundTask,
  microUsd,
} from "@carl/core";
import type {
  BillingGate,
  Ledger,
  LedgerEntry,
  Logger,
  MicroUsd,
  OrgId,
  Reservation,
  ReservationId,
  SpendRequest,
} from "@carl/core";
import { applyFee } from "@carl/metering";
import { closeReservation, newReservation } from "./reservations.js";
import type { StripeTopUp } from "./stripe.js";
import type { WorkspaceSpend } from "./workspace-spend.js";

const dayMs = 24 * 60 * 60 * 1_000;

interface HostedOptions {
  readonly orgId: OrgId;
  readonly ledger: Ledger & {
    recordStripeTopUp(account: OrgId, eventId: string, entry: LedgerEntry): Promise<void>;
    sandboxJobsSince(account: OrgId, since: number): Promise<number>;
  };
  /**
   * Set when the task runs on the workspace's own AI key, decided when the task started. Its
   * model calls are held and settled at zero, so Carl charges nothing on top of the plan. Coding
   * server time is free too, but only while the plan is paid (`serverTimeFree`) and up to a
   * daily cap; otherwise it is charged from credits like any other spend.
   */
  readonly ownKey?: { readonly sandboxDailyCap: number; readonly serverTimeFree: boolean };
  readonly workspace?: WorkspaceSpend;
  readonly feeBps: number;
  readonly logger: Pick<Logger, "error">;
  readonly clock?: () => number;
}

export class HostedBillingGate implements BillingGate {
  private readonly clock: () => number;

  constructor(private readonly options: HostedOptions) {
    this.clock = options.clock ?? Date.now;
  }

  reserve(request: SpendRequest, id?: ReservationId): Promise<Reservation> {
    const { ledger, orgId, workspace } = this.options;
    return this.serial(async () => {
      const now = this.clock();
      const waived = await this.waived(request, now);
      const cost = waived ? microUsd(0) : microUsd(Math.max(1, this.withFee(request.maxCost)));
      const priced = { ...request, maxCost: cost };
      try {
        // A waived hold spends nothing, so no member or workspace limit applies to it.
        if (!waived) await workspace?.check(priced, now);
      } catch (error) {
        // Preserve workspace-cap precedence without writing a hold for a denied member.
        if (error instanceof SpendLimitError && cost > (await ledger.balance(orgId))) {
          throw new InsufficientFundsError();
        }
        throw error;
      }
      const { reservation, entry } = newReservation(priced, now, id);
      await ledger.append(orgId, entry);
      if (workspace) await workspace.ledger.append(workspace.workspaceId, entry);
      return reservation;
    });
  }

  /**
   * Whether the workspace's own key or included server time pays for this request. Background
   * work (channel learning) runs on Carl's keys, so it is never waived. Throws once a day's
   * coding jobs are used up.
   */
  private async waived(request: SpendRequest, now: number): Promise<boolean> {
    const { ownKey, ledger, orgId } = this.options;
    if (!ownKey || request.kind === "tool" || isBackgroundTask(request.taskId)) return false;
    if (request.kind === "sandbox") {
      // No free server time without a paid plan: grace and past-due workspaces pay for it.
      if (!ownKey.serverTimeFree) return false;
      const dayStart = now - (now % dayMs);
      if ((await ledger.sandboxJobsSince(orgId, dayStart)) >= ownKey.sandboxDailyCap) {
        throw new SandboxLimitError(ownKey.sandboxDailyCap);
      }
    }
    return true;
  }

  settle(id: ReservationId, actual: MicroUsd): Promise<void> {
    return this.close(id, {
      kind: "settle",
      actual: this.withFee(actual),
      onOverrun: (amount) => {
        this.options.logger.error("reservation_overrun", {
          reservationId: id,
          overrunMicroUsd: amount,
        });
      },
    });
  }

  release(id: ReservationId): Promise<void> {
    return this.close(id, { kind: "release" });
  }

  credit(payment: StripeTopUp): Promise<void> {
    const { ledger, orgId } = this.options;
    return ledger.recordStripeTopUp(orgId, payment.eventId, {
      kind: "topup",
      amount: payment.amount,
      idempotencyKey: `topup:${payment.sessionId}`,
      createdAt: this.clock(),
    });
  }

  private close(id: ReservationId, terminal: Parameters<typeof closeReservation>[4]) {
    const { ledger, orgId, workspace } = this.options;
    return this.serial(async () => {
      await closeReservation(ledger, orgId, id, this.clock(), terminal);
      if (!workspace) return;
      // A retry may request a different terminal action. Mirror the entries D1 kept.
      const rows = await ledger.entries(orgId, { reservationId: id });
      for (const row of rows) {
        await workspace.ledger.append(workspace.workspaceId, row);
      }
    });
  }

  // Holds are checked and written one at a time per workspace, so parallel starts cannot pass a
  // daily cap or a balance together. Without a shared workspace this gate keeps its own queue.
  private tail: Promise<unknown> = Promise.resolve();

  private serial<Result>(operation: () => Promise<Result>): Promise<Result> {
    const { workspace } = this.options;
    if (workspace) return workspace.serial(operation);
    const next = this.tail.then(operation, operation);
    this.tail = next.catch(() => undefined);
    return next;
  }

  private withFee(cost: MicroUsd): MicroUsd {
    return addMicroUsd(cost, applyFee(cost, this.options.feeBps));
  }
}
