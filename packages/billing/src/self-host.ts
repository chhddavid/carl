import type {
  BillingGate,
  Logger,
  MicroUsd,
  Reservation,
  ReservationId,
  SpendRequest,
  TokenCount,
} from "@carl/core";
import { closeReservation, newReservation } from "./reservations.js";
import { WorkspaceSpend } from "./workspace-spend.js";
import type { WorkspaceSpendOptions } from "./workspace-spend.js";

interface SelfHostOptions extends WorkspaceSpendOptions {
  readonly logger?: Pick<Logger, "error">;
  readonly clock?: () => number;
}

/** The workspace keeps one gate instance with its Ledger. */
export class SelfHostBillingGate implements BillingGate {
  private readonly workspace: WorkspaceSpend;
  private readonly clock: () => number;

  constructor(private readonly options: SelfHostOptions) {
    this.workspace = new WorkspaceSpend(options);
    this.clock = options.clock ?? Date.now;
  }

  reserve(request: SpendRequest, id?: ReservationId): Promise<Reservation> {
    return this.workspace.serial(async () => {
      const now = this.clock();
      await this.workspace.check(request, now);
      const { reservation, entry } = newReservation(request, now, id);
      await this.options.ledger.append(this.options.workspaceId, entry);
      return reservation;
    });
  }

  settle(id: ReservationId, actual: MicroUsd, tokens?: TokenCount): Promise<void> {
    const { ledger, workspaceId, logger } = this.options;
    return this.workspace.serial(() =>
      closeReservation(ledger, workspaceId, id, this.clock(), {
        kind: "settle",
        actual,
        tokens,
        onOverrun: (amount) => {
          logger?.error("billing.overrun", { reservationId: id, overrunMicroUsd: amount });
        },
      }),
    );
  }

  release(id: ReservationId): Promise<void> {
    const { ledger, workspaceId } = this.options;
    return this.workspace.serial(() =>
      closeReservation(ledger, workspaceId, id, this.clock(), { kind: "release" }),
    );
  }
}
