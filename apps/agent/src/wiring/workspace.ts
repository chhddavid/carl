import {
  D1LedgerRepository,
  HostedBillingGate,
  SelfHostBillingGate,
  WorkspaceSpend,
  orgSpendSinceTopUp,
} from "@carl/billing";
import {
  InsufficientFundsError,
  NotInstalledError,
  SpendLimitError,
  orgId,
  reservationId,
} from "@carl/core";
import type {
  BillingGate,
  Ledger,
  LedgerAccount,
  Logger,
  MemberId,
  MicroUsd,
  OrgId,
  Reservation,
  ReservationId,
  SpendRequest,
  WorkspaceId,
} from "@carl/core";
import { monthlyPeriod, summarizeUsage } from "@carl/metering";
import type { D1SlackInstallations } from "@carl/slack";
import type { SpendBudget } from "../spend-summary.js";

export interface BillingAccount {
  readonly gate: BillingGate;
  readonly ledger: Ledger;
  readonly account: LedgerAccount;
}

export interface WorkspaceBilling {
  reserve(request: SpendRequest, expectedOrg?: OrgId, id?: ReservationId): Promise<Reservation>;
  accountForReservation(
    id: ReservationId,
    backgroundOrg?: OrgId,
  ): Promise<BillingAccount | undefined>;
  /** Drops what the workspace kept for a reservation once it is settled or released. */
  forget(id: ReservationId): Promise<void>;
  /** The cap or prepaid balance that spend alerts and reports measure against. */
  budget(now: number): Promise<SpendBudget | undefined>;
}

export interface WorkspaceServices {
  readonly workspaceId: WorkspaceId;
  /** Self-host: the ledger. Hosted: a per-workspace mirror of the org ledger for limits. */
  readonly workspaceLedger: Ledger;
  readonly memberLimit: (member: MemberId) => MicroUsd | undefined;
  readonly storage: DurableObjectStorage;
  readonly logger: Logger;
}

export function selfHostBilling(
  cap: MicroUsd | undefined,
  { workspaceId, workspaceLedger: ledger, memberLimit, logger }: WorkspaceServices,
): WorkspaceBilling {
  const gate = new SelfHostBillingGate({
    workspaceId,
    ledger,
    logger,
    memberLimit,
    ...(cap === undefined ? {} : { cap }),
  });
  return {
    reserve: (request, _org, id) => gate.reserve(request, id),
    accountForReservation: () => Promise.resolve({ gate, ledger, account: workspaceId }),
    forget: () => Promise.resolve(),
    async budget(now) {
      if (cap === undefined) return;
      const period = monthlyPeriod(now);
      const used = summarizeUsage(await ledger.entries(workspaceId, period), period).total;
      const month = new Date(period.from).toISOString().slice(0, 7);
      return { kind: "cap", period: `month:${month}`, cap, used };
    },
  };
}

export function hostedBilling(
  database: D1Database,
  installations: () => Promise<D1SlackInstallations>,
  feeBps: number,
  { workspaceId, workspaceLedger, memberLimit, storage, logger }: WorkspaceServices,
): WorkspaceBilling {
  const ledger = new D1LedgerRepository(database);
  // Shared by every gate for this workspace so member-limit checks stay serialized.
  const workspace = new WorkspaceSpend({ workspaceId, ledger: workspaceLedger, memberLimit });
  const forOrg = (orgId: OrgId) =>
    new HostedBillingGate({ orgId, ledger, workspace, feeBps, logger });
  const storageKey = (id: ReservationId) => `billing:reservation:${id}`;

  return {
    async reserve(request, expectedOrg, id = reservationId.parse(crypto.randomUUID())) {
      const linked = await (await installations()).find(workspaceId);
      if (!linked || (expectedOrg !== undefined && linked.orgId !== expectedOrg)) {
        throw new NotInstalledError();
      }
      const gate = forOrg(linked.orgId);
      // Keep in-flight charges tied to the original payer across uninstall and relink.
      const key = storageKey(id);
      await storage.put(key, linked.orgId);
      try {
        return await gate.reserve(request, id);
      } catch (error) {
        if (error instanceof InsufficientFundsError || error instanceof SpendLimitError) {
          await storage.delete(key);
        }
        throw error;
      }
    },
    async accountForReservation(id, backgroundOrg) {
      const result = orgId.safeParse(await storage.get(storageKey(id)));
      const account = result.data ?? backgroundOrg;
      if (!account) return;
      return { gate: forOrg(account), ledger, account };
    },
    async forget(id) {
      await storage.delete(storageKey(id));
    },
    async budget() {
      const linked = await (await installations()).find(workspaceId);
      const spend = linked && (await orgSpendSinceTopUp(database, linked.orgId));
      if (!spend) return;
      const { topUpKey, base, settled, available } = spend;
      return { kind: "balance", period: `topup:${topUpKey}`, base, used: settled, available };
    },
  };
}
