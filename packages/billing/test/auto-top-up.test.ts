import {
  InsufficientFundsError,
  ValidationError,
  memberId,
  microUsd,
  orgId,
  taskId,
  usd,
  workspaceId,
} from "@carl/core";
import type { OrgId } from "@carl/core";
import { createDb } from "@carl/db";
import { signStripeWebhook, stripeCheckoutEvent } from "@carl/testing";
import { env } from "cloudflare:workers";
import Stripe from "stripe";
import { afterEach, expect, it, vi } from "vitest";
import {
  AUTO_TOP_UP_COOLDOWN_MS,
  AUTO_TOP_UP_DEFAULTS,
  AutoTopUpCharger,
  AutoTopUps,
  D1LedgerRepository,
  HostedBillingGate,
  PaymentReversals,
  detachCard,
  handleStripeWebhook,
  parseAutoTopUpInput,
} from "../src/index.js";
import type { AutoTopUpNotice } from "../src/index.js";

const stripe = new Stripe("sk_test_fixture", { httpClient: Stripe.createFetchHttpClient() });
const ledger = new D1LedgerRepository(env.DB);
const store = new AutoTopUps(createDb(env.DB));
const logger = { error: vi.fn() };
const secret = "whsec_fixture";
const may = Date.UTC(2026, 4, 10);
const defaults = { enabled: "on", threshold: "5", amount: "25", monthlyCap: "100" };
let clock = may;
let notices: [OrgId, AutoTopUpNotice][] = [];

const gate = (account: OrgId) =>
  new HostedBillingGate({ orgId: account, ledger, feeBps: 2_000, logger });
const credit = (account: OrgId, payment: Parameters<HostedBillingGate["credit"]>[0]) =>
  gate(account).credit(payment);
const charger = new AutoTopUpCharger({
  stripe,
  d1: env.DB,
  credit,
  notify: (account, notice) => {
    notices.push([account, notice]);
    return Promise.resolve();
  },
  logger,
  now: () => clock,
});

afterEach(async () => {
  // Storage is shared across this file: keep earlier organizations out of later sweeps.
  await env.DB.batch([
    env.DB.prepare("UPDATE auto_top_ups SET enabled = 0"),
    env.DB.prepare("UPDATE auto_top_up_charges SET status = 'failed' WHERE status = 'pending'"),
  ]);
  vi.restoreAllMocks();
  logger.error.mockReset();
  notices = [];
  clock = may;
});

interface Seed {
  readonly balance?: number;
  readonly card?: string | null;
  readonly customer?: string | null;
  readonly settings?: typeof defaults | null;
  readonly slack?: boolean;
}

async function seed(
  name: string,
  {
    balance = 0,
    card = "US",
    customer = "cus_fixture",
    settings = defaults,
    slack = true,
  }: Seed = {},
) {
  const org = orgId.parse(name);
  await env.DB.prepare("INSERT INTO orgs (id, created_at, stripe_customer_id) VALUES (?, 0, ?)")
    .bind(org, customer && `${customer}_${name}`)
    .run();
  if (slack) {
    await env.DB.prepare(
      "INSERT INTO slack_installations (team_id, org_id, bot_user_id, bot_token_sealed, installed_by, installed_at) VALUES (?, ?, 'B1', 'sealed', 'U1', 0)",
    )
      .bind(`T_${name}`, org)
      .run();
  }
  if (balance) {
    await ledger.append(org, {
      kind: "topup",
      amount: usd(balance),
      idempotencyKey: "start",
      createdAt: 0,
    });
  }
  if (card !== null) {
    await store.saveCard(
      org,
      {
        paymentMethodId: `pm_${name}`,
        brand: "visa",
        last4: "4242",
        expMonth: 12,
        expYear: 2030,
        billingCountry: card,
      },
      0,
    );
  }
  if (settings) {
    const saved = await store.save(org, settings, { by: "user_1", ipCountry: "US" }, 0);
    if (saved.kind !== "saved") throw new Error(`seed ${name}: ${saved.kind}`);
  }
  return org;
}

const balanceOf = (org: OrgId) => ledger.balance(org);

async function charges(org: OrgId) {
  const rows = await env.DB.prepare(
    "SELECT id, status, failure_code, payment_intent_id, billing_country, amount_micro_usd FROM auto_top_up_charges WHERE org_id = ? ORDER BY created_at, rowid",
  )
    .bind(org)
    .all<{
      id: string;
      status: string;
      failure_code: string | null;
      payment_intent_id: string | null;
      billing_country: string | null;
      amount_micro_usd: number;
    }>();
  return rows.results;
}

function customerIn(country: string | null, email: string | null = null) {
  return vi
    .spyOn(stripe.customers, "retrieve")
    .mockResolvedValue({ id: "cus", email, address: country && { country } } as never);
}

let intents = 0;
function intentsReturn(status = "succeeded") {
  return vi.spyOn(stripe.paymentIntents, "create").mockImplementation(() => {
    intents += 1;
    return Promise.resolve({ id: `pi_${String(intents)}`, status } as never);
  });
}

function intentEvent(
  eventId: string,
  org: OrgId,
  charge: { id: string; payment_intent_id: string | null } | undefined,
  fields: {
    type?: string;
    status?: string;
    amount?: number;
    purpose?: string;
    error?: object;
  } = {},
) {
  return {
    id: eventId,
    type: fields.type ?? "payment_intent.succeeded",
    data: {
      object: {
        id: charge?.payment_intent_id ?? "pi_none",
        object: "payment_intent",
        amount_received: fields.amount ?? 2_500,
        currency: "usd",
        status: fields.status ?? "succeeded",
        last_payment_error: fields.error ?? null,
        metadata: {
          product: "carl",
          org_id: org,
          charge_id: charge?.id ?? "none",
          ...(fields.purpose === undefined ? { purpose: "auto_top_up" } : {}),
        },
      },
    },
  };
}

const reversals = new PaymentReversals({
  stripe,
  d1: env.DB,
  ledger,
  stopAutoTopUp: (account, reason) => charger.stop(account, reason),
  logger,
  now: () => clock,
});

async function deliver(event: object) {
  return handleStripeWebhook(
    await signStripeWebhook("https://example.test/webhooks/stripe", event, secret),
    { stripe, webhookSecret: secret, credit, autoTopUp: charger, reversals, logger },
  );
}

function chargeObject(id: string, amount: number, refunded: number, intent: string) {
  return {
    object: "charge",
    id,
    amount,
    amount_refunded: refunded,
    currency: "usd",
    payment_intent: intent,
  };
}

function carlIntent(id: string, org: OrgId, product = "carl") {
  return vi
    .spyOn(stripe.paymentIntents, "retrieve")
    .mockResolvedValue({ id, metadata: { product, org_id: org } } as never);
}

function sessionsFor(...ids: string[]) {
  return vi
    .spyOn(stripe.checkout.sessions, "list")
    .mockResolvedValue({ data: ids.map((id) => ({ id })) } as never);
}

it("parses whole-dollar settings and explains every invalid field", () => {
  expect(parseAutoTopUpInput(defaults)).toEqual({
    enabled: true,
    threshold: usd(5),
    amount: usd(25),
    monthlyCap: usd(100),
  });
  expect(
    parseAutoTopUpInput({ enabled: false, threshold: 10, amount: "$1,000", monthlyCap: "2000" }),
  ).toEqual({ amount: "Each top-up must be whole dollars from $10 to $500." });
  expect(
    parseAutoTopUpInput({ enabled: "", threshold: "50", amount: "25", monthlyCap: "20" }),
  ).toEqual({
    amount: "Each top-up must be at least the balance threshold.",
    monthlyCap: "The monthly limit must be at least one top-up.",
  });
  expect(
    parseAutoTopUpInput({ enabled: "off", threshold: "0", amount: "2.50", monthlyCap: "x" }),
  ).toEqual({
    threshold: "The balance threshold must be whole dollars from $1 to $500.",
    amount: "Each top-up must be whole dollars from $10 to $500.",
    monthlyCap: "The monthly limit must be whole dollars from $10 to $5000.",
  });
  expect(() => parseAutoTopUpInput({ ...defaults, enabled: "maybe" })).toThrow(ValidationError);
});

it("needs a saved card outside a blocked region to switch on, and records consent", async () => {
  const org = await seed("settings", { card: null, settings: null });
  expect(await store.view(org, may)).toMatchObject({
    ...AUTO_TOP_UP_DEFAULTS,
    enabled: false,
    card: undefined,
    chargedThisMonth: 0,
  });
  const actor = { by: "user_1", ipCountry: "US" };
  expect(await store.save(org, defaults, actor, 1)).toEqual({ kind: "no_card" });
  expect((await store.save(org, { ...defaults, enabled: "" }, actor, 1)).kind).toBe("saved");
  expect(await store.save(org, { ...defaults, amount: "2" }, actor, 1)).toMatchObject({
    kind: "invalid",
  });

  await store.saveCard(
    org,
    {
      paymentMethodId: "pm_ae",
      brand: "visa",
      last4: "4242",
      expMonth: 1,
      expYear: 2031,
      billingCountry: "AE",
    },
    1,
  );
  expect(await store.save(org, defaults, actor, 2)).toEqual({ kind: "blocked_region" });
  await store.saveCard(
    org,
    {
      paymentMethodId: "pm_us",
      brand: "visa",
      last4: "4242",
      expMonth: 1,
      expYear: 2031,
      billingCountry: "US",
    },
    3,
  );
  expect(await store.save(org, defaults, { by: "user_1", ipCountry: "ae" }, 3)).toEqual({
    kind: "blocked_region",
  });
  // An unknown IP country (Slack, Tor) is not refused: only a known AE country is.
  await store.save(org, defaults, { by: "user_1", ipCountry: "us" }, 3);
  const saved = await store.save(org, defaults, { by: "slack:U1", ipCountry: null }, 4);
  expect(saved).toMatchObject({
    kind: "saved",
    view: { enabled: true, card: { brand: "visa", last4: "4242" }, stoppedReason: null },
  });
  const consent = await env.DB.prepare(
    "SELECT consented_by, consented_at FROM auto_top_ups WHERE org_id = ?",
  )
    .bind(org)
    .first();
  expect(consent).toEqual({ consented_by: "slack:U1", consented_at: 4 });
  const country = await env.DB.prepare(
    "SELECT consent_ip_country FROM auto_top_ups WHERE org_id = ?",
  )
    .bind(org)
    .first("consent_ip_country");
  expect(country).toBe("us");
});

it("charges the saved card off-session and credits only when Stripe's webhook confirms it", async () => {
  const org = await seed("success", { balance: 4 });
  customerIn("US", "billing@example.test");
  const create = intentsReturn();

  expect(await charger.consider(org)).toBe("charged");
  // Nothing is credited on the request path: the webhook is the only grant.
  expect(await balanceOf(org)).toBe(usd(4));
  const [row] = await charges(org);
  expect(row).toMatchObject({ status: "pending", payment_intent_id: `pi_${String(intents)}` });
  expect(create).toHaveBeenCalledExactlyOnceWith(
    {
      amount: 2_500,
      currency: "usd",
      customer: "cus_fixture_success",
      payment_method: "pm_success",
      off_session: true,
      confirm: true,
      receipt_email: "billing@example.test",
      description: "Carl credits (auto top-up)",
      statement_descriptor_suffix: "HIRECARL.COM",
      metadata: { product: "carl", purpose: "auto_top_up", org_id: org, charge_id: row?.id },
    },
    { idempotencyKey: `carl-auto-top-up:${String(row?.id)}` },
  );

  const event = intentEvent("evt_auto_ok", org, row);
  for (let i = 0; i < 2; i++) expect((await deliver(event)).status).toBe(200);
  expect((await deliver({ ...event, id: "evt_auto_ok_again" })).status).toBe(200);
  expect(await balanceOf(org)).toBe(usd(29));
  expect((await charges(org))[0]?.status).toBe("credited");
  expect((await store.view(org, may)).chargedThisMonth).toBe(usd(25));
  // Admins hear about the credit once, however often Stripe repeats the event.
  expect(notices).toEqual([[org, { kind: "credited", amount: usd(25) }]]);
});

it("ignores Checkout PaymentIntents and other products' intents", async () => {
  const org = await seed("checkout-intent", { balance: 1 });
  for (const event of [
    intentEvent("evt_checkout_pi", org, undefined, { purpose: "none" }),
    { ...intentEvent("evt_other", org, undefined), data: { object: { object: "payment_intent" } } },
  ]) {
    expect((await deliver(event)).status).toBe(200);
  }
  expect(await balanceOf(org)).toBe(usd(1));
});

it("skips organizations above the threshold, switched off, or without a card", async () => {
  const create = intentsReturn();
  const above = await seed("above", { balance: 5 });
  const off = await seed("off", { balance: 1, settings: { ...defaults, enabled: "" } });
  expect(await charger.consider(above)).toBe("skipped");
  expect(await charger.consider(off)).toBe("skipped");
  expect(create).not.toHaveBeenCalled();
});

it("opens at most one charge per organization, even when checks race", async () => {
  const org = await seed("race", { balance: 0 });
  customerIn("US");
  let release: () => void = () => undefined;
  const gateCall = new Promise<void>((resolve) => {
    release = resolve;
  });
  const create = vi.spyOn(stripe.paymentIntents, "create").mockImplementation(async () => {
    await gateCall;
    return { id: "pi_race", status: "succeeded" } as Stripe.Response<Stripe.PaymentIntent>;
  });
  const first = charger.consider(org);
  const second = charger.consider(org);
  release();
  expect((await Promise.all([first, second])).sort()).toEqual(["busy", "charged"]);
  expect(create).toHaveBeenCalledOnce();
  expect(await charger.consider(org)).toBe("busy");
});

it("waits out the cooldown after a credited top-up", async () => {
  const org = await seed("cooldown", { balance: 4, settings: { ...defaults, threshold: "25" } });
  customerIn("US");
  const create = intentsReturn();
  await charger.consider(org);
  const [row] = await charges(org);
  await deliver(intentEvent("evt_cooldown", org, row, { amount: 2_000 }));
  expect(await balanceOf(org)).toBe(usd(24));
  clock = may + AUTO_TOP_UP_COOLDOWN_MS - 1;
  expect(await charger.consider(org)).toBe("cooldown");
  clock = may + AUTO_TOP_UP_COOLDOWN_MS;
  expect(await charger.consider(org)).toBe("charged");
  expect(create).toHaveBeenCalledTimes(2);
});

it("stops at the monthly cap, tells admins once a month, and resumes next month", async () => {
  const org = await seed("cap", { settings: { ...defaults, monthlyCap: "40" } });
  customerIn("US");
  const create = intentsReturn();
  expect(await charger.consider(org)).toBe("charged");
  const [row] = await charges(org);
  await deliver(intentEvent("evt_cap", org, row, { amount: 0 }));

  clock = may + AUTO_TOP_UP_COOLDOWN_MS;
  expect(await charger.consider(org)).toBe("cap_reached");
  expect(await charger.consider(org)).toBe("cap_reached");
  expect(create).toHaveBeenCalledOnce();
  expect(notices).toEqual([
    [org, { kind: "credited", amount: usd(0) }],
    [org, { kind: "cap_reached", monthlyCap: usd(40) }],
  ]);
  expect((await store.view(org, clock)).enabled).toBe(true);

  clock = Date.UTC(2026, 5, 1);
  expect(await charger.consider(org)).toBe("charged");
  expect(create).toHaveBeenCalledTimes(2);
});

it.each([
  [
    new Stripe.errors.StripeCardError({
      type: "card_error",
      message: "Your card was declined.",
      code: "card_declined",
      decline_code: "insufficient_funds",
      payment_intent: { id: "pi_declined" } as Stripe.PaymentIntent,
    }),
    "declined",
    "insufficient_funds",
  ],
  [
    new Stripe.errors.StripeCardError({
      type: "card_error",
      message: "Authentication required.",
      code: "authentication_required",
    }),
    "needs_authentication",
    "authentication_required",
  ],
  [
    new Stripe.errors.StripeInvalidRequestError({
      type: "invalid_request_error",
      message: "No such PaymentMethod.",
      code: "resource_missing",
    }),
    "card_unavailable",
    "resource_missing",
  ],
] as const)(
  "switches off and tells admins when the card fails (%#)",
  async (error, reason, code) => {
    const org = await seed(`fail-${reason}`, { balance: 1 });
    customerIn("US");
    vi.spyOn(stripe.paymentIntents, "create").mockRejectedValue(error);
    expect(await charger.consider(org)).toBe("failed");
    expect(await charges(org)).toEqual([
      expect.objectContaining({ status: "failed", failure_code: code }),
    ]);
    expect(await store.view(org, may)).toMatchObject({ enabled: false, stoppedReason: reason });
    expect(await balanceOf(org)).toBe(usd(1));
    expect(notices).toEqual([[org, { kind: "stopped", reason }]]);
    // Switched off: no retry until an admin turns it back on.
    expect(await charger.consider(org)).toBe("skipped");
  },
);

it("treats an intent that still needs the cardholder as needing authentication", async () => {
  const org = await seed("requires-action", { balance: 1 });
  customerIn(null);
  intentsReturn("requires_action");
  expect(await charger.consider(org)).toBe("failed");
  expect(await store.view(org, may)).toMatchObject({ stoppedReason: "needs_authentication" });
});

it("refuses a UAE billing country before any PaymentIntent and keeps the proof", async () => {
  const create = intentsReturn();
  const stored = await seed("uae-card", { balance: 1, settings: null });
  await store.save(stored, defaults, { by: "user_1", ipCountry: "US" }, 0);
  // The card country changed after auto top-up was switched on.
  await store.saveCard(
    stored,
    {
      paymentMethodId: "pm_ae",
      brand: "visa",
      last4: "1111",
      expMonth: 1,
      expYear: 2031,
      billingCountry: "AE",
    },
    1,
  );
  const retrieve = customerIn(null);
  expect(await charger.consider(stored)).toBe("blocked_region");
  retrieve.mockRestore();

  const address = await seed("uae-address", { balance: 1 });
  customerIn("ae");
  expect(await charger.consider(address)).toBe("blocked_region");

  expect(create).not.toHaveBeenCalled();
  expect(await charges(stored)).toEqual([
    expect.objectContaining({ status: "blocked", billing_country: "AE", payment_intent_id: null }),
  ]);
  expect(await charges(address)).toEqual([
    expect.objectContaining({ status: "blocked", billing_country: "AE" }),
  ]);
  expect(notices.map(([, notice]) => notice)).toEqual([
    { kind: "stopped", reason: "blocked_region" },
    { kind: "stopped", reason: "blocked_region" },
  ]);
  expect((await store.view(address, may)).enabled).toBe(false);
});

it("stops when the organization has no Stripe customer", async () => {
  const org = await seed("no-customer", { balance: 1, customer: null });
  expect(await charger.consider(org)).toBe("failed");
  expect(await store.view(org, may)).toMatchObject({ stoppedReason: "card_unavailable" });
});

it("switches off once when Stripe reports an asynchronous failure", async () => {
  const org = await seed("async-fail", { balance: 1 });
  customerIn("US");
  intentsReturn("processing");
  expect(await charger.consider(org)).toBe("charged");
  const [row] = await charges(org);
  const event = intentEvent("evt_async_fail", org, row, {
    type: "payment_intent.payment_failed",
    status: "requires_payment_method",
    error: { code: "card_declined", decline_code: "expired_card" },
  });
  for (let i = 0; i < 2; i++) expect((await deliver(event)).status).toBe(200);
  expect(await charges(org)).toEqual([
    expect.objectContaining({ status: "failed", failure_code: "expired_card" }),
  ]);
  expect(notices).toEqual([[org, { kind: "stopped", reason: "declined" }]]);
  expect(await balanceOf(org)).toBe(usd(1));
});

it("keeps a charge open on a network error and replays it with the same key", async () => {
  const org = await seed("replay", { balance: 1 });
  customerIn("US");
  const create = vi
    .spyOn(stripe.paymentIntents, "create")
    .mockRejectedValueOnce(new Stripe.errors.StripeConnectionError({ message: "offline" }))
    .mockResolvedValueOnce({ id: "pi_replay", status: "succeeded" } as never);
  await expect(charger.consider(org)).rejects.toThrow(Stripe.errors.StripeConnectionError);
  expect((await charges(org))[0]?.status).toBe("pending");

  await charger.sweep();
  expect(create).toHaveBeenCalledOnce();
  clock = may + 10 * 60 * 1_000 + 1;
  await charger.sweep();
  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls[1]?.[1]).toEqual(create.mock.calls[0]?.[1]);
  expect((await charges(org))[0]).toMatchObject({
    status: "pending",
    payment_intent_id: "pi_replay",
  });
});

it("does not retry a charge after the billing address changes to AE", async () => {
  const org = await seed("replay-ae", { balance: 1 });
  const retrieve = customerIn("US");
  const create = vi
    .spyOn(stripe.paymentIntents, "create")
    .mockRejectedValueOnce(new Stripe.errors.StripeConnectionError({ message: "offline" }));
  await expect(charger.consider(org)).rejects.toThrow(Stripe.errors.StripeConnectionError);
  retrieve.mockResolvedValue({ id: "cus", address: { country: "AE" } } as never);
  clock = may + 10 * 60 * 1_000 + 1;
  await charger.sweep();
  expect(create).toHaveBeenCalledOnce();
  expect(await charges(org)).toEqual([
    expect.objectContaining({ status: "blocked", billing_country: "AE" }),
  ]);
  expect((await store.view(org, clock)).enabled).toBe(false);
});

it("does not replay an unsent charge after auto top-up was turned off", async () => {
  const org = await seed("replay-off", { balance: 1 });
  customerIn("US");
  const create = vi
    .spyOn(stripe.paymentIntents, "create")
    .mockRejectedValueOnce(new Stripe.errors.StripeConnectionError({ message: "offline" }));
  await expect(charger.consider(org)).rejects.toThrow(Stripe.errors.StripeConnectionError);
  await env.DB.prepare("UPDATE auto_top_ups SET enabled = 0 WHERE org_id = ?").bind(org).run();
  clock = may + 10 * 60 * 1_000 + 1;
  await charger.sweep();
  expect(create).toHaveBeenCalledOnce();
  expect((await charges(org))[0]).toMatchObject({ status: "failed", failure_code: "disabled" });
});

it("claims atomically: a run that lost the race cannot charge inside the cooldown or cap", async () => {
  const org = await seed("claim", { balance: 1 });
  customerIn("US");
  const create = intentsReturn();
  const outcomes = await Promise.all([charger.consider(org), charger.consider(org)]);
  expect(outcomes.sort()).toEqual(["busy", "charged"]);
  expect(create).toHaveBeenCalledOnce();
  const [row] = await charges(org);
  await deliver(intentEvent("evt_claim", org, row));
  // Credited a moment ago: a second claim is refused by the same statement, cooldown included.
  await env.DB.prepare("UPDATE balances SET purchased_micro_usd = 0 WHERE org_id = ?")
    .bind(org)
    .run();
  expect(await charger.consider(org)).toBe("cooldown");
  expect(create).toHaveBeenCalledOnce();
});

it("credits a succeeded charge whose webhook never arrived, once", async () => {
  const org = await seed("missed-webhook", { balance: 1 });
  customerIn("US");
  intentsReturn();
  await charger.consider(org);
  const [row] = await charges(org);
  vi.spyOn(stripe.paymentIntents, "retrieve").mockResolvedValue({
    id: row?.payment_intent_id,
    status: "succeeded",
    amount_received: 2_500,
  } as never);
  clock = may + 11 * 60 * 1_000;
  await charger.sweep();
  expect(await balanceOf(org)).toBe(usd(26));
  // A late webhook carries the same ledger key.
  await deliver(intentEvent("evt_late", org, row));
  expect(await balanceOf(org)).toBe(usd(26));
  expect((await charges(org))[0]?.status).toBe("credited");
  expect(notices).toEqual([[org, { kind: "credited", amount: usd(25) }]]);
});

it("closes stale charges that failed or can no longer be replayed", async () => {
  const failed = await seed("stale-failed", { balance: 1 });
  customerIn("US");
  intentsReturn("processing");
  await charger.consider(failed);
  vi.spyOn(stripe.paymentIntents, "retrieve").mockResolvedValue({
    id: `pi_${String(intents)}`,
    status: "requires_payment_method",
    last_payment_error: { code: "authentication_required" },
  } as never);
  const old = await seed("stale-old", { balance: 1 });
  await env.DB.prepare(
    "INSERT INTO auto_top_up_charges (id, org_id, amount_micro_usd, month, status, payment_method_id, created_at, updated_at) VALUES ('old', ?, ?, '2026-05', 'pending', 'pm', 0, 0)",
  )
    .bind(old, usd(25))
    .run();
  clock = may + 24 * 60 * 60 * 1_000;
  await charger.sweep();
  expect(await store.view(failed, clock)).toMatchObject({ stoppedReason: "needs_authentication" });
  expect(await charges(old)).toEqual([
    expect.objectContaining({ status: "failed", failure_code: "unconfirmed" }),
  ]);
  expect(await store.view(old, clock)).toMatchObject({ stoppedReason: "unconfirmed" });
});

it.each([
  ["requires_action", 11 * 60 * 1_000, "needs_authentication"],
  ["requires_confirmation", 11 * 60 * 1_000, "needs_authentication"],
  ["processing", 24 * 60 * 60 * 1_000, "unconfirmed"],
] as const)(
  "closes a stale intent stuck in %s so the organization is not skipped forever",
  async (status, age, reason) => {
    const org = await seed(`stuck-${status}`, { balance: 1 });
    customerIn("US");
    intentsReturn("processing");
    await charger.consider(org);
    const [row] = await charges(org);
    vi.spyOn(stripe.paymentIntents, "retrieve").mockResolvedValue({
      id: row?.payment_intent_id,
      status,
    } as never);
    if (status === "processing") {
      // Processing is still waited on inside the replay window.
      clock = may + 11 * 60 * 1_000;
      await charger.sweep();
      expect((await charges(org))[0]?.status).toBe("pending");
    }
    clock = may + age;
    await charger.sweep();
    expect(await charges(org)).toEqual([
      expect.objectContaining({ status: "failed", failure_code: status }),
    ]);
    expect(await store.view(org, clock)).toMatchObject({ enabled: false, stoppedReason: reason });
    expect(notices).toEqual([[org, { kind: "stopped", reason }]]);
  },
);

it("sweeps every organization below its threshold and isolates failures", async () => {
  const broken = await seed("sweep-broken", { balance: 1 });
  const healthy = await seed("sweep-healthy", { balance: 1 });
  const full = await seed("sweep-full", { balance: 50 });
  // Nobody can use credits without Carl in Slack, so the sweep leaves these alone.
  const uninstalled = await seed("sweep-uninstalled", { balance: 1, slack: false });
  vi.spyOn(stripe.customers, "retrieve").mockImplementation((id: string) =>
    id.endsWith("broken")
      ? Promise.reject(new Error("boom"))
      : Promise.resolve({ id, address: null } as never),
  );
  const create = intentsReturn();
  await charger.sweep();
  expect(create).toHaveBeenCalledOnce();
  expect(await charges(healthy)).toHaveLength(1);
  expect(await charges(broken)).toEqual([]);
  expect(await charges(full)).toEqual([]);
  expect(await charges(uninstalled)).toEqual([]);
  expect(logger.error).toHaveBeenCalledWith("auto_top_up_failed", {
    orgId: broken,
    code: "Error",
  });
});

it("watches the total of the included and purchased buckets", async () => {
  const grant = (key: string, amount: number) => ({
    kind: "grant" as const,
    amount: usd(amount),
    idempotencyKey: key,
    createdAt: 0,
  });
  const covered = await seed("total-covered", { balance: 1 });
  await ledger.append(covered, grant("grant:1", 10));
  const short = await seed("total-short", { balance: 0 });
  await ledger.append(short, grant("grant:1", 3));
  vi.spyOn(stripe.customers, "retrieve").mockResolvedValue({ id: "cus", address: null } as never);
  intentsReturn();
  await charger.sweep();
  expect(await charges(covered)).toEqual([]);
  expect(await charges(short)).toHaveLength(1);
});

it("never lets a run start that the balance cannot cover, auto top-up or not", async () => {
  const org = await seed("reserve-guard", { balance: 1 });
  const request = {
    workspaceId: workspaceId.parse("team"),
    memberId: memberId.parse("member"),
    taskId: taskId.parse("task"),
    kind: "model" as const,
    maxCost: usd(1),
  };
  // $1 plus the 20% fee is more than the $1 balance.
  await expect(gate(org).reserve(request)).rejects.toThrow(InsufficientFundsError);
  expect(await balanceOf(org)).toBe(usd(1));
  expect(await ledger.entries(org, { from: 1 })).toEqual([]);
});

it("saves the card from a paid Checkout for later off-session charges", async () => {
  const org = await seed("checkout-card", { card: null, settings: null });
  const retrieve = vi.spyOn(stripe.paymentIntents, "retrieve").mockResolvedValue({
    id: "pi_checkout",
    setup_future_usage: "off_session",
    payment_method: {
      id: "pm_checkout",
      type: "card",
      card: { brand: "mastercard", last4: "4444", exp_month: 3, exp_year: 2032 },
      billing_details: { address: { country: null } },
    },
  } as never);
  const event = stripeCheckoutEvent({ eventId: "evt_card", orgId: org, sessionId: "cs_card" });
  const object = {
    ...event.data.object,
    payment_intent: "pi_checkout",
    customer_details: { address: { country: "de" } },
  };
  expect((await deliver({ ...event, data: { object } })).status).toBe(200);
  expect(retrieve).toHaveBeenCalledWith("pi_checkout", { expand: ["payment_method"] });
  expect(await store.card(org)).toEqual({
    paymentMethodId: "pm_checkout",
    brand: "mastercard",
    last4: "4444",
    expMonth: 3,
    expYear: 2032,
    billingCountry: "DE",
  });
  expect(await balanceOf(org)).toBe(microUsd(10_000_000));

  retrieve.mockResolvedValue({ id: "pi_other", payment_method: "pm_string" } as never);
  const other = await seed("checkout-no-card", { card: null, settings: null });
  const second = stripeCheckoutEvent({ eventId: "evt_nocard", orgId: other, sessionId: "cs_n" });
  await deliver({ ...second, data: { object: { ...second.data.object, payment_intent: "pi_o" } } });
  expect(await store.card(other)).toBeUndefined();

  // A member's pack was not set up for off-session use, so it never replaces the saved card.
  retrieve.mockResolvedValue({
    id: "pi_member",
    setup_future_usage: null,
    payment_method: {
      id: "pm_member",
      type: "card",
      card: { brand: "visa", last4: "1111", exp_month: 1, exp_year: 2033 },
      billing_details: { address: { country: null } },
    },
  } as never);
  const member = await seed("checkout-member", { card: null, settings: null });
  const third = stripeCheckoutEvent({ eventId: "evt_member", orgId: member, sessionId: "cs_m" });
  await deliver({
    ...third,
    data: { object: { ...third.data.object, payment_intent: "pi_member" } },
  });
  expect(await store.card(member)).toBeUndefined();
  expect(await balanceOf(member)).toBe(microUsd(10_000_000));
});

it("takes back a refunded pack's credits once per refunded amount and stops auto top-up", async () => {
  const org = await seed("refund", { balance: 0 });
  const paid = stripeCheckoutEvent({ eventId: "evt_pack", orgId: org, sessionId: "cs_refund" });
  await deliver(paid);
  expect(await balanceOf(org)).toBe(usd(10));
  carlIntent("pi_refund", org);
  const list = sessionsFor("cs_refund");

  const refund = (eventId: string, refunded: number) => ({
    id: eventId,
    type: "charge.refunded",
    data: { object: chargeObject("ch_refund", 1_000, refunded, "pi_refund") },
  });
  expect((await deliver(refund("evt_refund_1", 400))).status).toBe(200);
  expect(await balanceOf(org)).toBe(usd(6));
  // Stripe repeats events, sometimes under a new id: neither debits twice.
  await deliver(refund("evt_refund_1", 400));
  await deliver(refund("evt_refund_1b", 400));
  expect(await balanceOf(org)).toBe(usd(6));
  // A second partial refund reports the running total.
  await deliver(refund("evt_refund_2", 1_000));
  expect(await balanceOf(org)).toBe(usd(0));
  expect(list).toHaveBeenCalledWith({ payment_intent: "pi_refund", limit: 1 });

  expect(await store.view(org, may)).toMatchObject({
    enabled: false,
    stoppedReason: "payment_reversed",
  });
  expect(notices).toEqual([[org, { kind: "stopped", reason: "payment_reversed" }]]);
});

it("takes back a disputed auto top-up down to zero and logs what it could not", async () => {
  const org = await seed("dispute", { balance: 0 });
  await credit(org, { eventId: "evt_disputed", sessionId: "pi_disputed", amount: usd(25) });
  await ledger.append(org, {
    kind: "refund",
    amount: usd(20),
    idempotencyKey: "spent",
    createdAt: 0,
  });
  carlIntent("pi_disputed", org);
  sessionsFor();
  vi.spyOn(stripe.charges, "retrieve").mockResolvedValue(
    chargeObject("ch_disputed", 2_500, 0, "pi_disputed") as never,
  );
  const dispute = {
    id: "evt_dispute",
    type: "charge.dispute.created",
    data: { object: { object: "dispute", amount: 2_500, currency: "usd", charge: "ch_disputed" } },
  };
  expect((await deliver(dispute)).status).toBe(200);
  expect(await balanceOf(org)).toBe(usd(0));
  expect(logger.error).toHaveBeenCalledWith("payment_reversal_shortfall", {
    orgId: org,
    chargeId: "ch_disputed",
    shortfallMicroUsd: usd(20),
  });

  // A refund of the same disputed charge is not taken twice.
  await credit(org, { eventId: "evt_later", sessionId: "cs_later", amount: usd(10) });
  await deliver({
    id: "evt_after_dispute",
    type: "charge.refunded",
    data: { object: chargeObject("ch_disputed", 2_500, 2_500, "pi_disputed") },
  });
  expect(await balanceOf(org)).toBe(usd(10));
  expect(await store.view(org, may)).toMatchObject({ stoppedReason: "payment_reversed" });
});

it("leaves other products' charges and never-credited payments alone", async () => {
  const org = await seed("not-reversed", { balance: 3 });
  sessionsFor();
  const refunded = (eventId: string) => ({
    id: eventId,
    type: "charge.refunded",
    data: { object: chargeObject(`ch_${eventId}`, 1_000, 1_000, "pi_elsewhere") },
  });
  const retrieve = carlIntent("pi_elsewhere", org, "other");
  await deliver(refunded("evt_other_product"));
  // A Carl payment refunded before it was credited, like a blocked region's.
  retrieve.mockResolvedValue({
    id: "pi_elsewhere",
    metadata: { product: "carl", org_id: org },
  } as never);
  await deliver(refunded("evt_never_credited"));
  await deliver({ id: "evt_odd", type: "charge.refunded", data: { object: { object: "charge" } } });
  expect(await balanceOf(org)).toBe(usd(3));
  expect((await store.view(org, may)).enabled).toBe(true);
  expect(notices).toEqual([]);
});

it("forgets a removed card and switches auto top-up off", async () => {
  const org = await seed("remove-card", { balance: 1 });
  expect(await store.removeCard(org, 5)).toBe("pm_remove-card");
  expect(await store.removeCard(org, 6)).toBeUndefined();
  expect(await store.view(org, may)).toMatchObject({ enabled: false, card: undefined });
  expect(await charger.consider(org)).toBe("skipped");

  const detach = vi
    .spyOn(stripe.paymentMethods, "detach")
    .mockRejectedValueOnce(
      new Stripe.errors.StripeInvalidRequestError({
        type: "invalid_request_error",
        message: "The payment method is not attached.",
      }),
    )
    .mockRejectedValueOnce(new Stripe.errors.StripeConnectionError({ message: "offline" }));
  await expect(detachCard(stripe, "pm_gone")).resolves.toBeUndefined();
  await expect(detachCard(stripe, "pm_retry")).rejects.toThrow(Stripe.errors.StripeConnectionError);
  expect(detach).toHaveBeenCalledWith("pm_gone");
});
