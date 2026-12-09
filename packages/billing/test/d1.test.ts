import {
  InsufficientFundsError,
  ReservationError,
  ValidationError,
  memberId,
  microUsd,
  orgId,
  reservationId,
  taskId,
  workspaceId,
} from "@carl/core";
import type { LedgerEntry, OrgId, SpendRequest } from "@carl/core";
import { createDb } from "@carl/db";
import { signStripeWebhook, stripeCheckoutEvent } from "@carl/testing";
import { env } from "cloudflare:workers";
import Stripe from "stripe";
import { expect, it } from "vitest";
import {
  D1LedgerRepository,
  HostedBillingGate,
  handleStripeWebhook,
  orgLedger,
  orgSpendSinceTopUp,
} from "../src/index.js";
import type { StripeTopUp } from "../src/index.js";

const request: SpendRequest = {
  workspaceId: workspaceId.parse("team"),
  memberId: memberId.parse("member"),
  taskId: taskId.parse("task"),
  kind: "model",
  maxCost: microUsd(80),
};
const stripe = new Stripe("sk_test_fixture", { httpClient: Stripe.createFetchHttpClient() });
const secret = "whsec_fixture";
const url = "https://example.test/webhooks/stripe";
const ledger = new D1LedgerRepository(env.DB);

async function seed(name: string, available = 0) {
  const org = orgId.parse(name);
  await env.DB.prepare("INSERT INTO orgs (id, created_at) VALUES (?, ?)").bind(org, 0).run();
  if (available) {
    await ledger.append(org, {
      kind: "topup",
      amount: microUsd(available),
      idempotencyKey: "start",
      createdAt: 0,
    });
  }
  return org;
}

function hosted(account: OrgId): HostedBillingGate {
  return new HostedBillingGate({
    orgId: account,
    ledger,
    feeBps: 1_000,
    logger: {
      error() {
        /* Only unexpected overruns are logged. */
      },
    },
  });
}

const webhook = {
  stripe,
  webhookSecret: secret,
  credit: (account: OrgId, payment: StripeTopUp) => hosted(account).credit(payment),
};

async function deliver(event: object | string, signingSecret = secret): Promise<Response> {
  return handleStripeWebhook(await signStripeWebhook(url, event, signingSecret), webhook);
}

it("uses the balance CHECK to roll back competing reservations", async () => {
  const account = await seed("race", 100);
  const gate = hosted(account);
  const race = await Promise.allSettled([gate.reserve(request), gate.reserve(request)]);
  const rejected = race.filter((result) => result.status === "rejected");
  expect(rejected).toHaveLength(1);
  expect(rejected[0]?.reason).toBeInstanceOf(InsufficientFundsError);
  expect(await ledger.balance(account)).toBe(12);
  expect((await ledger.entries(account, {})).map(({ kind }) => kind)).toEqual(["topup", "reserve"]);
  const zero = await seed("empty");
  await expect(hosted(zero).reserve(request)).rejects.toThrow(InsufficientFundsError);
  expect(await ledger.balance(zero)).toBe(0);
  expect(await ledger.entries(zero, {})).toEqual([]);
});

it("requires a positive balance for free usage and returns the whole hold", async () => {
  const freeRequest = { ...request, maxCost: microUsd(0) };
  const empty = await seed("free-model-empty");
  await expect(hosted(empty).reserve(freeRequest)).rejects.toThrow(InsufficientFundsError);
  expect(await ledger.entries(empty, {})).toEqual([]);

  const account = await seed("free-model-funded", 1);
  const gate = hosted(account);
  const { id } = await gate.reserve(freeRequest);
  expect(await ledger.balance(account)).toBe(0);
  await gate.settle(id, freeRequest.maxCost);

  const rows = await ledger.entries(account, { reservationId: id });
  expect(rows.map(({ kind, amount }) => [kind, amount]).sort()).toEqual([
    ["reserve", 1],
    ["settle", 0],
  ]);
  expect(await ledger.balance(account)).toBe(1);
});

it("returns unused amounts exactly once and keeps another org isolated", async () => {
  const a = await seed("tenant-a", 100);
  const b = await seed("tenant-b", 333);
  const before = await ledger.entries(b, {});
  const source = hosted(a);
  const other = hosted(b);

  const reserve = await source.reserve(request);
  await expect(other.settle(reserve.id, microUsd(30))).rejects.toThrow(ReservationError);
  await Promise.all([
    source.settle(reserve.id, microUsd(30)),
    source.settle(reserve.id, microUsd(30)),
  ]);
  expect(await ledger.balance(a)).toBe(67);
  expect(await ledger.balance(b)).toBe(333);
  expect(await ledger.entries(b, {})).toEqual(before);

  const hold = await source.reserve({ ...request, maxCost: microUsd(60) });
  expect(await ledger.balance(a)).toBe(1);
  await source.release(hold.id);
  await source.release(hold.id);
  expect(await ledger.balance(a)).toBe(67);
  expect(
    await ledger.entries(a, { reservationId: hold.id, from: 0, until: Date.now() + 1 }),
  ).toHaveLength(2);
});

it("enforces append-only storage and rejects invalid writes", async () => {
  const org = await seed("protected", 100);
  const gate = hosted(org);
  const { id } = await gate.reserve(request);
  const rows = await ledger.entries(org, { reservationId: id });
  const reserve = rows[0];
  if (reserve?.kind !== "reserve") throw new Error("Missing reserve");

  const terminal = {
    ...reserve,
    kind: "settle",
    amount: microUsd(100),
    idempotencyKey: "manual",
  } as const;
  await expect(ledger.append(org, terminal)).rejects.toThrow(ReservationError);
  await expect(ledger.append(org, { ...terminal, kind: "release" })).rejects.toThrow(
    ValidationError,
  );
  await expect(ledger.recordStripeTopUp(org, "evt", reserve)).rejects.toThrow(ValidationError);
  await expect(
    ledger.append(org, { ...terminal, reservationId: reservationId.parse("missing") }),
  ).rejects.toThrow(ReservationError);

  await expect(
    env.DB.prepare("UPDATE ledger_entries SET amount_micro_usd=1 WHERE org_id=?").bind(org).run(),
  ).rejects.toThrow("append-only");
  await expect(
    env.DB.prepare("DELETE FROM ledger_entries WHERE org_id=?").bind(org).run(),
  ).rejects.toThrow("append-only");
  const refund: LedgerEntry = {
    kind: "refund",
    idempotencyKey: "refund",
    amount: microUsd(10),
    createdAt: 0,
  };
  await ledger.append(org, refund);
  await ledger.append(org, refund);
  expect(await ledger.balance(org)).toBe(2);
  await expect(ledger.append(orgId.parse("nonexistent"), refund)).rejects.toThrow();
});

it("credits paid checkout sessions once across duplicate event IDs and session IDs", async () => {
  const account = await seed("stripe-paid");
  const fields = {
    eventId: "evt_original",
    sessionId: "cs_once",
    orgId: account,
    amountCents: 1_234,
  };
  const first = stripeCheckoutEvent(fields);
  const second = stripeCheckoutEvent({
    ...fields,
    eventId: "evt_async",
    type: "checkout.session.async_payment_succeeded",
  });
  const mutatedReplay = stripeCheckoutEvent({ ...fields, sessionId: "cs_replayed" });
  const responses = await Promise.all([deliver(first), deliver(first), deliver(second)]);
  expect(responses.map(({ status }) => status)).toEqual([200, 200, 200]);
  expect((await deliver(mutatedReplay)).status).toBe(200);
  expect(await ledger.balance(account)).toBe(12_340_000);
  const entries = await ledger.entries(account, {});
  expect(entries).toHaveLength(1);
  expect(entries[0]?.idempotencyKey).toBe("topup:cs_once");
  expect(
    await env.DB.prepare("SELECT count(*) AS count FROM stripe_events WHERE event_id IN (?, ?)")
      .bind("evt_original", "evt_async")
      .first<number>("count"),
  ).toBe(2);
});

it("handles asynchronous success after the unpaid checkout and ignores other event types", async () => {
  const account = await seed("stripe-async");
  const fields = { eventId: "evt_pending", sessionId: "cs_async", orgId: account };
  expect((await deliver(stripeCheckoutEvent({ ...fields, paymentStatus: "unpaid" }))).status).toBe(
    200,
  );
  expect((await deliver(stripeCheckoutEvent({ ...fields, type: "customer.updated" }))).status).toBe(
    200,
  );
  expect(await ledger.balance(account)).toBe(0);

  const paid = stripeCheckoutEvent({
    ...fields,
    eventId: "evt_paid",
    type: "checkout.session.async_payment_succeeded",
  });
  expect((await deliver(paid)).status).toBe(200);
  expect(await ledger.balance(account)).toBe(10_000_000);
});

it("rejects invalid signatures and malformed signed events", async () => {
  const account = await seed("stripe-invalid");
  const event = stripeCheckoutEvent({
    eventId: "evt_invalid",
    sessionId: "cs_invalid",
    orgId: account,
  });
  expect((await deliver(event, "wrong-secret")).status).toBe(400);
  expect((await handleStripeWebhook(new Request(url), webhook)).status).toBe(400);
  expect((await deliver("not-json")).status).toBe(400);
  expect((await deliver({ ...event, id: "" })).status).toBe(400);
  expect(
    (await deliver({ ...event, data: { object: { metadata: { product: "carl" } } } })).status,
  ).toBe(400);
  expect(
    (
      await deliver(
        stripeCheckoutEvent({
          eventId: event.id,
          sessionId: "bad",
          orgId: account,
          amountCents: -1,
        }),
      )
    ).status,
  ).toBe(400);
  expect(await ledger.balance(account)).toBe(0);
});

it("pages an organization ledger by time and ID without exposing another org", async () => {
  const local = await seed("paged");
  await seed("private", 999);
  for (const [timestamp, amount] of [
    [0, 10],
    [5, 20],
    [5, 30],
    [5, 40],
  ] as const) {
    await ledger.append(local, {
      kind: "topup",
      amount: microUsd(amount),
      idempotencyKey: `paged-${String(amount)}`,
      createdAt: timestamp,
    });
  }
  const db = createDb(env.DB);
  const first = await orgLedger(db, local, { limit: 2 });
  const cursor = first.older;
  if (!cursor) throw new Error("Expected an older page");
  const second = await orgLedger(db, local, { limit: 2, before: cursor });

  expect(first.entries.map(({ createdAt }) => createdAt)).toEqual([5, 5]);
  expect(second.entries.map(({ createdAt }) => createdAt)).toEqual([5, 0]);
  expect([...first.entries, ...second.entries].map(({ amount }) => amount).sort()).toEqual([
    10, 20, 30, 40,
  ]);
  expect(second.older).toBeUndefined();
  expect(first.newer).toBeUndefined();
  if (!second.newer) throw new Error("Expected a newer page");
  const back = await orgLedger(db, local, { limit: 2, after: second.newer });
  expect(back.entries).toEqual(first.entries);
  expect(back.newer).toBeUndefined();
  expect(back.older).toEqual(first.older);
});

it("measures spend since the latest top-up for one organization only", async () => {
  const account = await seed("alerts");
  expect(await orgSpendSinceTopUp(env.DB, account)).toBeUndefined();
  const other = await seed("alerts-other", 500);
  const topUp = (key: string, amount: number, createdAt: number) =>
    ledger.append(account, {
      kind: "topup",
      amount: microUsd(amount),
      idempotencyKey: key,
      createdAt,
    });
  await topUp("first", 100, 1);
  const gate = hosted(account);
  const settled = await gate.reserve({ ...request, maxCost: microUsd(20) });
  await gate.settle(settled.id, microUsd(10));
  await gate.reserve({ ...request, maxCost: microUsd(30) });
  await hosted(other).reserve(request);
  expect(await orgSpendSinceTopUp(env.DB, account)).toEqual({
    topUpKey: "first",
    available: 56,
    settled: 11,
    open: 33,
    base: 100,
  });

  await topUp("second", 1_000, Date.now() + 60_000);
  expect(await orgSpendSinceTopUp(env.DB, account)).toEqual({
    topUpKey: "second",
    available: 1_056,
    settled: 0,
    open: 33,
    base: 1_089,
  });
});
