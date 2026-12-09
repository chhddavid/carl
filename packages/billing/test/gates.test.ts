import {
  InsufficientFundsError,
  ReservationError,
  SandboxLimitError,
  SpendLimitError,
  ToolLimitError,
  ValidationError,
  backgroundTaskId,
  memberId,
  microUsd,
  orgId,
  reservationId,
  taskId,
  workspaceId,
} from "@carl/core";
import type { LedgerAccount, LedgerEntry, LedgerFilter, MicroUsd, SpendRequest } from "@carl/core";
import { expect, it, vi } from "vitest";
import { HostedBillingGate, SelfHostBillingGate, WorkspaceSpend } from "../src/index.js";

const workspace = workspaceId.parse("workspace");
const member = memberId.parse("member");
const other = memberId.parse("other");
const org = orgId.parse("org");
const request: SpendRequest = {
  workspaceId: workspace,
  memberId: member,
  taskId: taskId.parse("task"),
  kind: "model",
  maxCost: microUsd(80),
};

function memoryLedger() {
  const rows = new Map<LedgerAccount, Map<string, LedgerEntry>>();
  return {
    append: vi.fn((account: LedgerAccount, entry: LedgerEntry) => {
      const entries = rows.get(account) ?? new Map<string, LedgerEntry>();
      if (!entries.has(entry.idempotencyKey)) entries.set(entry.idempotencyKey, entry);
      rows.set(account, entries);
      return Promise.resolve();
    }),
    entries: vi.fn((account: LedgerAccount, filter: LedgerFilter) =>
      Promise.resolve(
        [...(rows.get(account)?.values() ?? [])].filter(
          (entry) =>
            (filter.reservationId === undefined ||
              ("reservationId" in entry && entry.reservationId === filter.reservationId)) &&
            entry.createdAt >= (filter.from ?? 0) &&
            entry.createdAt < (filter.until ?? Number.MAX_SAFE_INTEGER),
        ),
      ),
    ),
    balance: vi.fn((): Promise<MicroUsd> => Promise.reject(new Error("No prepaid balance"))),
    recordStripeTopUp: vi.fn().mockResolvedValue(undefined),
    spendCountSince: vi.fn((): Promise<number> => Promise.resolve(0)),
  };
}

it("self-host tracks reservations without credits and clamps actual spend", async () => {
  const ledger = memoryLedger();
  const gate = new SelfHostBillingGate({ workspaceId: workspace, ledger });
  const reservation = await gate.reserve(request);
  expect(ledger.entries).not.toHaveBeenCalled();
  await gate.settle(reservation.id, microUsd(81));
  await gate.release(reservation.id);
  expect(await ledger.entries(workspace, {})).toMatchObject([
    { kind: "reserve", amount: 80 },
    { kind: "settle", amount: 80 },
  ]);
  expect(ledger.balance).not.toHaveBeenCalled();

  await expect(
    gate.reserve({ ...request, workspaceId: workspaceId.parse("different") }),
  ).rejects.toThrow(ValidationError);
  await expect(gate.release(reservationId.parse("missing"))).rejects.toThrow(ReservationError);
});

it("serializes cap checks, accounts for pending spend, and rolls over at UTC month end", async () => {
  const ledger = memoryLedger();
  let now = Date.parse("2026-12-31T23:59:00Z");
  const gate = new SelfHostBillingGate({
    workspaceId: workspace,
    ledger,
    cap: microUsd(100),
    clock: () => now,
  });
  const [first, second] = await Promise.allSettled([gate.reserve(request), gate.reserve(request)]);
  if (first.status !== "fulfilled") throw new Error("Expected first reservation to succeed");
  expect(second.status).toBe("rejected");
  if (second.status === "rejected") expect(second.reason).toBeInstanceOf(SpendLimitError);
  await gate.settle(first.value.id, microUsd(40));
  await expect(gate.reserve(request)).rejects.toThrow("Monthly workspace spend limit reached");

  now = Date.parse("2027-01-01T00:00:00Z");
  const next = await gate.reserve(request);
  await gate.release(next.id);
  await expect(gate.reserve(request)).resolves.toMatchObject({ request });
});

it("applies looked-up member limits and excludes other members' reservations", async () => {
  const ledger = memoryLedger();
  const limits = new Map([[member, microUsd(90)]]);
  const gate = new SelfHostBillingGate({
    workspaceId: workspace,
    ledger,
    memberLimit: (id) => limits.get(id) ?? microUsd(40),
  });
  await gate.reserve(request);
  const tiny = { ...request, memberId: other, maxCost: microUsd(40) };
  const pending = await gate.reserve(tiny);
  await expect(gate.reserve(tiny)).rejects.toThrow("Monthly member spend limit reached");
  await gate.release(pending.id);
  await expect(gate.reserve(tiny)).resolves.toMatchObject({ request: tiny });
  limits.set(other, microUsd(100));
  await expect(gate.reserve(tiny)).resolves.toMatchObject({ request: tiny });
});

it.each([
  { scope: "workspace", options: { cap: microUsd(100) } },
  { scope: "member", options: { memberLimit: () => microUsd(100) } },
] as const)(
  "allows exactly the $scope limit and refuses one micro-USD over",
  async ({ scope, options }) => {
    const ledger = memoryLedger();
    const gate = new SelfHostBillingGate({ workspaceId: workspace, ledger, ...options });
    const held = await gate.reserve({ ...request, maxCost: microUsd(60) });
    await gate.settle(held.id, microUsd(30));
    await gate.reserve({ ...request, maxCost: microUsd(30) });
    const over = gate.reserve({ ...request, maxCost: microUsd(41) });
    await expect(over).rejects.toThrow(new SpendLimitError(scope));
    await expect(gate.reserve({ ...request, maxCost: microUsd(40) })).resolves.toBeDefined();
  },
);

it("reports the workspace cap when both limits are hit", async () => {
  const gate = new SelfHostBillingGate({
    workspaceId: workspace,
    ledger: memoryLedger(),
    cap: microUsd(50),
    memberLimit: () => microUsd(50),
  });
  await expect(gate.reserve(request)).rejects.toMatchObject({ scope: "workspace" });
});

it("ignores open reservations from before the lookback window", async () => {
  const ledger = memoryLedger();
  let now = Date.parse("2026-11-30T12:00:00Z");
  const gate = new SelfHostBillingGate({
    workspaceId: workspace,
    ledger,
    cap: microUsd(100),
    clock: () => now,
  });
  await gate.reserve(request);
  now = Date.parse("2026-12-01T00:00:00Z");
  // Still inside the two-day window before the month starts.
  await expect(gate.reserve({ ...request, maxCost: microUsd(80) })).rejects.toThrow(
    SpendLimitError,
  );
  now = Date.parse("2027-01-01T00:00:00Z");
  await expect(gate.reserve(request)).resolves.toBeDefined();
});

it("hosted quotes the full fee-inclusive hold and rounds settlement up", async () => {
  const ledger = memoryLedger();
  const logger = { error: vi.fn() };
  const hosted = new HostedBillingGate({
    orgId: org,
    ledger,
    feeBps: 1_000,
    logger,
    clock: () => 10,
  });
  const reserve = await hosted.reserve({ ...request, maxCost: microUsd(81) });
  expect(reserve.request.maxCost).toBe(90);
  await hosted.settle(reserve.id, microUsd(31));
  expect(await ledger.entries(org, {})).toMatchObject([
    { kind: "reserve", amount: 90, reservationId: reserve.id, createdAt: 10 },
    { kind: "settle", amount: 35, reservationId: reserve.id, createdAt: 10 },
  ]);
  const overrun = await hosted.reserve(request);
  await hosted.settle(overrun.id, microUsd(100));
  expect(logger.error).toHaveBeenCalledExactlyOnceWith("reservation_overrun", {
    reservationId: overrun.id,
    overrunMicroUsd: 22,
  });
  await hosted.credit({ eventId: "evt", sessionId: "checkout", amount: microUsd(700) });
  expect(ledger.recordStripeTopUp).toHaveBeenCalledWith(org, "evt", {
    kind: "topup",
    amount: 700,
    idempotencyKey: "topup:checkout",
    createdAt: 10,
  });
});

it("holds at least one micro-dollar and settles free usage at zero", async () => {
  const ledger = memoryLedger();
  const gate = new HostedBillingGate({
    orgId: org,
    ledger,
    feeBps: 1_000,
    logger: { error: vi.fn() },
  });
  const cost = microUsd(0);
  const { id } = await gate.reserve({ ...request, maxCost: cost });
  await gate.settle(id, cost);
  expect(await ledger.entries(org, { reservationId: id })).toMatchObject([
    { kind: "reserve", amount: 1 },
    { kind: "settle", amount: 0 },
  ]);
});

function hostedWithMirror(limit: number, balance = 1_000) {
  const ledger = memoryLedger();
  ledger.balance.mockResolvedValue(microUsd(balance));
  const mirror = memoryLedger();
  const spend = new WorkspaceSpend({
    workspaceId: workspace,
    ledger: mirror,
    memberLimit: () => microUsd(limit),
  });
  const gate = new HostedBillingGate({
    orgId: org,
    ledger,
    workspace: spend,
    feeBps: 1_000,
    logger: { error: vi.fn() },
    clock: () => 10,
  });
  return { ledger, mirror, gate };
}

it("hosted checks member limits against the mirror before reserving in the org ledger", async () => {
  const { ledger, mirror, gate } = hostedWithMirror(110);
  const first = await gate.reserve({ ...request, maxCost: microUsd(50) });
  expect(first.request.maxCost).toBe(55);
  // 55 open + 55 = 110 is exactly at the limit; one more micro-USD is over.
  const second = await gate.reserve({ ...request, maxCost: microUsd(50) });
  ledger.append.mockClear();
  await expect(gate.reserve({ ...request, maxCost: microUsd(1) })).rejects.toThrow(
    new SpendLimitError("member"),
  );
  expect(ledger.append).not.toHaveBeenCalled();

  await gate.settle(first.id, microUsd(20));
  await gate.release(second.id);
  await gate.release(second.id);
  expect(await mirror.entries(workspace, {})).toEqual(await ledger.entries(org, {}));
  expect(await mirror.entries(workspace, {})).toMatchObject([
    { kind: "reserve", amount: 55 },
    { kind: "reserve", amount: 55 },
    { kind: "settle", amount: 22 },
    { kind: "release", amount: 0 },
  ]);
});

it("hosted reports insufficient funds over the member limit when both are hit", async () => {
  const { ledger, gate } = hostedWithMirror(10, 20);
  await expect(gate.reserve(request)).rejects.toThrow(InsufficientFundsError);
  ledger.balance.mockResolvedValue(microUsd(1_000));
  await expect(gate.reserve(request)).rejects.toThrow(SpendLimitError);
  expect(ledger.append).not.toHaveBeenCalled();
});

it("hosted rejects a request for another workspace", async () => {
  const { gate } = hostedWithMirror(1_000);
  await expect(
    gate.reserve({ ...request, workspaceId: workspaceId.parse("different") }),
  ).rejects.toThrow(ValidationError);
});

it("charges background work to the workspace cap but not to a member's limit", async () => {
  const ledger = memoryLedger();
  const gate = new SelfHostBillingGate({
    workspaceId: workspace,
    ledger,
    cap: microUsd(200),
    memberLimit: () => microUsd(50),
    clock: () => 1_000,
  });
  const background = { ...request, taskId: taskId.parse(backgroundTaskId("learn")) };
  const learned = await gate.reserve(background);
  await gate.settle(learned.id, microUsd(80));
  // The member's own limit ignores the background spend recorded under their ID.
  await expect(gate.reserve({ ...request, maxCost: microUsd(50) })).resolves.toBeDefined();
  // The workspace cap still counts it: 80 settled + 50 open + 80 requested > 200.
  await expect(gate.reserve(background)).rejects.toMatchObject({ scope: "workspace" });
});

function ownKeyGate(
  overrides: {
    cap?: number;
    toolCap?: number;
    paid?: boolean;
    logger?: { error: () => void };
  } = {},
) {
  const ledger = memoryLedger();
  const logger = overrides.logger ?? { error: vi.fn() };
  const gate = new HostedBillingGate({
    orgId: org,
    ledger,
    feeBps: 2_000,
    logger,
    ownKey: {
      sandboxDailyCap: overrides.cap ?? 2,
      toolDailyCap: overrides.toolCap ?? 2,
      serverTimeFree: overrides.paid ?? true,
    },
    clock: () => Date.UTC(2026, 11, 9, 15, 30),
  });
  return { ledger, gate, logger };
}

it("on the workspace's own key, model calls and coding server time are held and settled at zero", async () => {
  const { ledger, gate, logger } = ownKeyGate();
  const model = await gate.reserve({ ...request, maxCost: microUsd(5_000) });
  const sandbox = await gate.reserve({ ...request, kind: "sandbox", maxCost: microUsd(9_000) });
  expect(model.request.maxCost).toBe(0);
  await gate.settle(model.id, microUsd(4_000));
  await gate.settle(sandbox.id, microUsd(9_000));
  expect(await ledger.entries(org, {})).toMatchObject([
    { kind: "reserve", spendKind: "model", amount: 0 },
    { kind: "reserve", spendKind: "sandbox", amount: 0 },
    { kind: "settle", spendKind: "model", amount: 0 },
    { kind: "settle", spendKind: "sandbox", amount: 0 },
  ]);
  // The zero hold is deliberate, so the provider's cost is not an overrun.
  expect(logger.error).not.toHaveBeenCalled();
});

it("on the workspace's own key, paid tools are included and channel learning rides on the key", async () => {
  const { ledger, gate } = ownKeyGate();
  const tool = await gate.reserve({ ...request, kind: "tool", maxCost: microUsd(100) });
  expect(tool.request.maxCost).toBe(0);
  // Channel learning runs on the workspace's own key, so Carl's credits never pay for it.
  const learning = await gate.reserve({
    ...request,
    taskId: taskId.parse(backgroundTaskId("learning")),
    maxCost: microUsd(100),
  });
  expect(learning.request.maxCost).toBe(0);
  await gate.settle(tool.id, microUsd(100));
  await gate.settle(learning.id, microUsd(100));
  expect((await ledger.entries(org, {})).map(({ amount }) => amount)).toEqual([0, 0, 0, 0]);
});

it("caps the paid tool calls a day on the workspace's own key", async () => {
  const { ledger, gate } = ownKeyGate({ toolCap: 4 });
  const tool = { ...request, kind: "tool" as const };
  ledger.spendCountSince.mockResolvedValue(3);
  await expect(gate.reserve(tool)).resolves.toBeDefined();
  ledger.spendCountSince.mockResolvedValue(4);
  await expect(gate.reserve(tool)).rejects.toThrow(new ToolLimitError(4));
  expect(ledger.spendCountSince).toHaveBeenLastCalledWith(org, "tool", Date.UTC(2026, 11, 9));
});

it("charges paid tools from credits on own key when the plan is not paid up", async () => {
  const { ledger, gate } = ownKeyGate({ paid: false });
  const tool = await gate.reserve({ ...request, kind: "tool", maxCost: microUsd(100) });
  expect(tool.request.maxCost).toBe(120);
  expect(ledger.spendCountSince).not.toHaveBeenCalled();
});

it("charges coding server time from credits on own key when the plan is not paid up", async () => {
  const { ledger, gate } = ownKeyGate({ paid: false });
  const sandbox = await gate.reserve({ ...request, kind: "sandbox", maxCost: microUsd(1_000) });
  // Cost plus the 20%, like model calls on credits, and no free-job counting.
  expect(sandbox.request.maxCost).toBe(1_200);
  expect(ledger.spendCountSince).not.toHaveBeenCalled();
  // The workspace's own key still pays for its model calls.
  const model = await gate.reserve({ ...request, maxCost: microUsd(5_000) });
  expect(model.request.maxCost).toBe(0);
});

it("caps the coding jobs a day on the workspace's own key", async () => {
  const { ledger, gate } = ownKeyGate({ cap: 3 });
  const sandbox = { ...request, kind: "sandbox" as const };
  ledger.spendCountSince.mockResolvedValue(2);
  await expect(gate.reserve(sandbox)).resolves.toBeDefined();
  ledger.spendCountSince.mockResolvedValue(3);
  await expect(gate.reserve(sandbox)).rejects.toThrow(new SandboxLimitError(3));
  // The count starts at midnight UTC.
  expect(ledger.spendCountSince).toHaveBeenLastCalledWith(org, "sandbox", Date.UTC(2026, 11, 9));
  // Model calls are not coding jobs.
  await expect(gate.reserve(request)).resolves.toBeDefined();
});

it("does not count coding jobs for a workspace that pays with credits", async () => {
  const ledger = memoryLedger();
  const gate = new HostedBillingGate({
    orgId: org,
    ledger,
    feeBps: 2_000,
    logger: { error: vi.fn() },
  });
  await gate.reserve({ ...request, kind: "sandbox" });
  expect(ledger.spendCountSince).not.toHaveBeenCalled();
});
