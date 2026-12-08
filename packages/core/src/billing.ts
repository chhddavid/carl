import type { MemberId, OrgId, ReservationId, TaskId, WorkspaceId } from "./ids.js";
import type { MicroUsd } from "./money.js";
import type { ModelSpec } from "./model.js";

export type SpendKind = "model" | "sandbox" | "tool";

export interface SpendRequest {
  readonly workspaceId: WorkspaceId;
  readonly memberId: MemberId;
  readonly taskId: TaskId;
  readonly kind: SpendKind;
  readonly maxCost: MicroUsd;
}

/**
 * Task IDs of background work no member asked for, such as channel learning. Their spend counts
 * toward the workspace's balance and cap, never toward a member's own limit.
 */
const backgroundTaskPrefix = "knowledge:";

export function backgroundTaskId(name: string): string {
  return `${backgroundTaskPrefix}${name}`;
}

export function isBackgroundTask(taskId: string): boolean {
  return taskId.startsWith(backgroundTaskPrefix);
}

export interface Reservation {
  readonly id: ReservationId;
  readonly request: SpendRequest;
}

export interface BillingGate {
  reserve(request: SpendRequest): Promise<Reservation>;
  settle(id: ReservationId, actual: MicroUsd): Promise<void>;
  release(id: ReservationId): Promise<void>;
}

export interface DeferredStoppedCharge {
  readonly reservationId: ReservationId;
  readonly spec: ModelSpec;
  readonly reference: string;
  readonly fallback: MicroUsd;
}

export type LedgerAccount = OrgId | WorkspaceId;

interface EntryFields {
  readonly idempotencyKey: string;
  readonly amount: MicroUsd;
  readonly createdAt: number;
}

export type LedgerEntry = EntryFields &
  (
    | { readonly kind: "topup" | "refund" }
    | {
        readonly kind: "reserve" | "settle" | "release";
        readonly reservationId: ReservationId;
        readonly memberId: MemberId;
        readonly taskId: TaskId;
        readonly spendKind: SpendKind;
        readonly priceTableVersion: string;
      }
  );

export interface LedgerFilter {
  readonly from?: number;
  readonly until?: number;
  readonly reservationId?: ReservationId;
}

export interface Ledger {
  append(account: LedgerAccount, entry: LedgerEntry): Promise<void>;
  entries(account: LedgerAccount, filter: LedgerFilter): Promise<readonly LedgerEntry[]>;
  balance(account: LedgerAccount): Promise<MicroUsd>;
}
