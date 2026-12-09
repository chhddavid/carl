import { UpstreamError, ValidationError, orgId, usd } from "@carl/core";
import { createDb } from "@carl/db";
import { env } from "cloudflare:workers";
import Stripe from "stripe";
import { beforeAll, expect, it, vi } from "vitest";
import {
  createCreditCheckout,
  ensureStripeCustomer,
  isBlockedCheckoutCountry,
  normalizeCountryCode,
  requestCountry,
} from "../src/index.js";

const stripe = new Stripe("sk_test_fixture", { httpClient: Stripe.createFetchHttpClient() });
const org = orgId.parse("checkout");
const checkout = {
  orgId: org,
  customerId: "cus_fixture",
  pack: usd(25),
  successUrl: "https://example.test/app?checkout=success",
  cancelUrl: "https://example.test/app?checkout=cancelled",
  ipCountry: "us",
};
const db = () => createDb(env.DB);

function customerWith(address: { country: string | null } | null, deleted = false) {
  return vi
    .spyOn(stripe.customers, "retrieve")
    .mockResolvedValue({ id: "cus_fixture", address, ...(deleted && { deleted }) } as never);
}

async function attempts() {
  const rows = await env.DB.prepare(
    "SELECT outcome, ip_country, billing_country, stripe_session_id FROM checkout_attempts WHERE org_id = ? ORDER BY created_at, rowid",
  )
    .bind(org)
    .all();
  await env.DB.prepare("DELETE FROM checkout_attempts").run();
  return rows.results;
}

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO orgs (id, created_at) VALUES (?, ?)").bind(org, 0).run();
});

it("reads the visitor country from Cloudflare and blocks only the UAE", () => {
  const withCf = new Request("https://example.test", { cf: { country: "AE" } });
  expect(requestCountry(withCf)).toBe("AE");
  expect(
    requestCountry(new Request("https://example.test", { headers: { "cf-ipcountry": "gb" } })),
  ).toBe("GB");
  expect(
    requestCountry(new Request("https://example.test", { headers: { "cf-ipcountry": "XX" } })),
  ).toBeNull();
  expect(requestCountry(new Request("https://example.test"))).toBeNull();
  expect(normalizeCountryCode(" ae ")).toBe("AE");
  expect(normalizeCountryCode("UAE")).toBeNull();
  expect(normalizeCountryCode(undefined)).toBeNull();
  expect(isBlockedCheckoutCountry("ae")).toBe(true);
  expect(isBlockedCheckoutCountry("SA")).toBe(false);
  expect(isBlockedCheckoutCountry(null)).toBe(false);
});

it("creates a tagged credit pack session with a fresh request key and records it", async () => {
  const retrieve = customerWith(null);
  let count = 0;
  const create = vi.spyOn(stripe.checkout.sessions, "create").mockImplementation(() => {
    count += 1;
    return Promise.resolve({
      id: `cs_fixture_${String(count)}`,
      url: "https://checkout.stripe.com/c/pay/fixture",
    } as Stripe.Response<Stripe.Checkout.Session>);
  });
  try {
    expect(await createCreditCheckout(stripe, db(), checkout, () => 1)).toEqual({
      kind: "created",
      url: "https://checkout.stripe.com/c/pay/fixture",
    });
    await createCreditCheckout(stripe, db(), { ...checkout, ipCountry: null }, () => 2);
    const metadata = { org_id: org, product: "carl", ip_country: "US" };
    expect(create.mock.calls[0]?.[0]).toEqual({
      mode: "payment",
      customer: checkout.customerId,
      metadata,
      client_reference_id: org,
      billing_address_collection: "required",
      customer_update: { address: "auto" },
      payment_intent_data: {
        setup_future_usage: "off_session",
        statement_descriptor_suffix: "HIRECARL.COM",
        metadata,
      },
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: { name: "HireCarl.com credits ($25)", metadata: { product: "carl" } },
            unit_amount: 2500,
          },
          quantity: 1,
        },
      ],
      success_url: checkout.successUrl,
      cancel_url: checkout.cancelUrl,
    });
    expect(create.mock.calls[1]?.[0]?.metadata).toEqual({ ...metadata, ip_country: "unknown" });
    expect(typeof create.mock.calls[0]?.[1]?.idempotencyKey).toBe("string");
    expect(create.mock.calls[0]?.[1]?.idempotencyKey).not.toBe(
      create.mock.calls[1]?.[1]?.idempotencyKey,
    );
    expect(await attempts()).toEqual([
      {
        outcome: "created",
        ip_country: "US",
        billing_country: null,
        stripe_session_id: "cs_fixture_1",
      },
      {
        outcome: "created",
        ip_country: null,
        billing_country: null,
        stripe_session_id: "cs_fixture_2",
      },
    ]);
  } finally {
    create.mockRestore();
    retrieve.mockRestore();
  }
});

it("refuses a UAE IP or billing address before creating a session", async () => {
  const create = vi.spyOn(stripe.checkout.sessions, "create");
  let retrieve = customerWith({ country: "AE" });
  try {
    expect(
      await createCreditCheckout(stripe, db(), { ...checkout, ipCountry: "AE" }, () => 1),
    ).toEqual({ kind: "blocked", reason: "ip_country" });
    expect(retrieve).not.toHaveBeenCalled();
    expect(await createCreditCheckout(stripe, db(), checkout, () => 2)).toEqual({
      kind: "blocked",
      reason: "billing_country",
    });
    expect(create).not.toHaveBeenCalled();
    retrieve.mockRestore();
    retrieve = customerWith({ country: "AE" }, true);
    create.mockResolvedValue({
      id: "cs_deleted",
      url: "https://checkout.stripe.com/c/pay/deleted",
    } as Stripe.Response<Stripe.Checkout.Session>);
    expect((await createCreditCheckout(stripe, db(), checkout, () => 3)).kind).toBe("created");
    expect(create).toHaveBeenCalledOnce();
    expect(await attempts()).toEqual([
      {
        outcome: "blocked_ip_country",
        ip_country: "AE",
        billing_country: null,
        stripe_session_id: null,
      },
      {
        outcome: "blocked_billing_country",
        ip_country: "US",
        billing_country: "AE",
        stripe_session_id: null,
      },
      {
        outcome: "created",
        ip_country: "US",
        billing_country: null,
        stripe_session_id: "cs_deleted",
      },
    ]);
  } finally {
    create.mockRestore();
    retrieve.mockRestore();
  }
});

it("rejects an unsupported pack and a missing Stripe URL", async () => {
  const retrieve = customerWith(null);
  const create = vi.spyOn(stripe.checkout.sessions, "create").mockResolvedValue({
    id: "cs_no_url",
    url: null,
  } as Stripe.Response<Stripe.Checkout.Session>);
  try {
    await expect(
      createCreditCheckout(stripe, db(), { ...checkout, pack: usd(15) }),
    ).rejects.toThrow(ValidationError);
    expect(create).not.toHaveBeenCalled();
    await expect(createCreditCheckout(stripe, db(), checkout)).rejects.toThrow(UpstreamError);
    expect(await attempts()).toEqual([]);
  } finally {
    create.mockRestore();
    retrieve.mockRestore();
  }
});

it("creates a customer with an org-specific key and reuses the persisted ID", async () => {
  const fresh = orgId.parse("customer");
  const create = vi.spyOn(stripe.customers, "create").mockResolvedValue({
    id: "cus_fixture",
  } as Stripe.Response<Stripe.Customer>);
  const retrieve = customerWith(null);
  const email = "fixture@example.test";
  try {
    await expect(ensureStripeCustomer(stripe, db(), fresh, email)).rejects.toThrow(ValidationError);
    await env.DB.prepare("INSERT INTO orgs (id, created_at) VALUES (?, ?)").bind(fresh, 0).run();
    expect(await ensureStripeCustomer(stripe, db(), fresh, email)).toBe("cus_fixture");
    expect(await ensureStripeCustomer(stripe, db(), fresh, email)).toBe("cus_fixture");
    expect(create).toHaveBeenCalledExactlyOnceWith(
      { email, metadata: { org_id: fresh, product: "carl" } },
      { idempotencyKey: `carl-customer:${fresh}` },
    );
    expect(retrieve).toHaveBeenCalledExactlyOnceWith("cus_fixture");
  } finally {
    create.mockRestore();
    retrieve.mockRestore();
  }
});

it("replaces a saved customer that Stripe no longer has", async () => {
  const lost = orgId.parse("lost-customer");
  await env.DB.prepare("INSERT INTO orgs (id, created_at, stripe_customer_id) VALUES (?, ?, ?)")
    .bind(lost, 0, "cus_old_account")
    .run();
  const missing = new Stripe.errors.StripeInvalidRequestError({
    type: "invalid_request_error",
    code: "resource_missing",
    message: "No such customer",
  });
  const retrieve = vi
    .spyOn(stripe.customers, "retrieve")
    .mockRejectedValueOnce(missing)
    .mockResolvedValueOnce({ id: "cus_replaced", deleted: true } as never)
    .mockRejectedValueOnce(new Stripe.errors.StripeAPIError({ message: "Stripe is down" }));
  const create = vi
    .spyOn(stripe.customers, "create")
    .mockResolvedValueOnce({ id: "cus_replaced" } as Stripe.Response<Stripe.Customer>)
    .mockResolvedValueOnce({ id: "cus_after_delete" } as Stripe.Response<Stripe.Customer>);
  const email = "lost@example.test";
  try {
    expect(await ensureStripeCustomer(stripe, db(), lost, email)).toBe("cus_replaced");
    expect(await ensureStripeCustomer(stripe, db(), lost, email)).toBe("cus_after_delete");
    // Any other Stripe failure is not proof the customer is gone, so it is never replaced.
    await expect(ensureStripeCustomer(stripe, db(), lost, email)).rejects.toThrow("Stripe is down");
    expect(create.mock.calls.map(([, options]) => options?.idempotencyKey)).toEqual([
      `carl-customer:${lost}:replaces:cus_old_account`,
      `carl-customer:${lost}:replaces:cus_replaced`,
    ]);
    const row = await env.DB.prepare("SELECT stripe_customer_id FROM orgs WHERE id = ?")
      .bind(lost)
      .first();
    expect(row).toEqual({ stripe_customer_id: "cus_after_delete" });
  } finally {
    create.mockRestore();
    retrieve.mockRestore();
  }
});
