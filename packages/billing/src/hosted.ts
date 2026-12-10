import {
  InsufficientFundsError,
  SandboxLimitError,
  SpendLimitError,
  ToolLimitError,
  addMicroUsd,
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
  SpendKind,
  SpendRequest,
  TokenCount,
} from "@carl/core";
import { applyFee } from "@carl/metering";
import { closeReservation, newReservation } from "./reservations.js";
import type { StripeTopUp } from "./stripe.js";
import type { WorkspaceSpend } from "./workspace-spend.js";

const dayMs = 24 * 60 * 60 * 1_000;

/**
 * What a task on the workspace's own AI key gets from the plan. Model calls, coding server time
 * and paid tools (web search and the like) all cost the workspace $0 on top: the plan is Carl's
 * whole fee. Server time and tools are free only while the plan is paid (`serverTimeFree`) and
 * up to a daily cap each.
 */
export interface OwnKeyTerms {
  readonly sandboxDailyCap: number;
  readonly toolDailyCap: number;
  readonly serverTimeFree: boolean;
}

interface HostedOptions {
  readonly orgId: OrgId;
  readonly ledger: Ledger & {
    recordStripeTopUp(account: OrgId, eventId: string, entry: LedgerEntry): Promise<void>;
    spendCountSince(account: OrgId, kind: SpendKind, since: number): Promise<number>;
  };
  /**
   * Set when the task runs on the workspace's own AI key, decided when the task started. Its
   * model calls (channel learning included) are held and settled at zero, so Carl charges nothing
   * on top of the plan. Server time and paid tools are free too, within their daily caps.
   */
  readonly ownKey?: OwnKeyTerms;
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
   * Whether the workspace's own key, or the plan's included server time and tools, pays for this
   * request. Throws once a day's coding jobs or tool calls are used up.
   */
  private async waived(request: SpendRequest, now: number): Promise<boolean> {
    const { ownKey, ledger, orgId } = this.options;
    if (!ownKey) return false;
    if (request.kind === "model") return true;
    // No free server time or tools without a paid plan: grace and past-due workspaces pay for them.
    if (!ownKey.serverTimeFree) return false;
    const sandbox = request.kind === "sandbox";
    const cap = sandbox ? ownKey.sandboxDailyCap : ownKey.toolDailyCap;
    const dayStart = now - (now % dayMs);
    if ((await ledger.spendCountSince(orgId, request.kind, dayStart)) >= cap) {
      throw sandbox ? new SandboxLimitError(cap) : new ToolLimitError(cap);
    }
    return true;
  }

  settle(id: ReservationId, actual: MicroUsd, tokens?: TokenCount): Promise<void> {
    return this.close(id, {
      kind: "settle",
      actual: this.withFee(actual),
      tokens,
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
