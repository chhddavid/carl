import { InsufficientFundsError, SpendLimitError, addMicroUsd, microUsd } from "@carl/core";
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

interface HostedOptions {
  readonly orgId: OrgId;
  readonly ledger: Ledger & {
    recordStripeTopUp(account: OrgId, eventId: string, entry: LedgerEntry): Promise<void>;
  };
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
      const cost = microUsd(Math.max(1, this.withFee(request.maxCost)));
      const priced = { ...request, maxCost: cost };
      const now = this.clock();
      try {
        await workspace?.check(priced, now);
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

  private serial<Result>(operation: () => Promise<Result>): Promise<Result> {
    const { workspace } = this.options;
    return workspace ? workspace.serial(operation) : operation();
  }

  private withFee(cost: MicroUsd): MicroUsd {
    return addMicroUsd(cost, applyFee(cost, this.options.feeBps));
  }
}
