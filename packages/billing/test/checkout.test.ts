import { UpstreamError, ValidationError, orgId, usd } from "@carl/core";
import { createDb } from "@carl/db";
import { env } from "cloudflare:workers";
import Stripe from "stripe";
import { expect, it, vi } from "vitest";
import { createCreditCheckout, ensureStripeCustomer } from "../src/index.js";

const stripe = new Stripe("sk_test_fixture", { httpClient: Stripe.createFetchHttpClient() });
const org = orgId.parse("checkout");
const checkout = {
  orgId: org,
  customerId: "cus_fixture",
  pack: usd(25),
  successUrl: "https://example.test/app?checkout=success",
  cancelUrl: "https://example.test/app?checkout=cancelled",
};

it("sends an exact credit pack with a fresh request key", async () => {
  const create = vi.spyOn(stripe.checkout.sessions, "create").mockResolvedValue({
    url: "https://checkout.stripe.com/c/pay/fixture",
  } as Stripe.Response<Stripe.Checkout.Session>);
  try {
    expect(await createCreditCheckout(stripe, checkout)).toBe(
      "https://checkout.stripe.com/c/pay/fixture",
    );
    await createCreditCheckout(stripe, checkout);
    expect(create.mock.calls[0]?.[0]).toEqual({
      mode: "payment",
      customer: checkout.customerId,
      metadata: { org_id: org },
      client_reference_id: org,
      payment_intent_data: { setup_future_usage: "off_session" },
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: { name: "Carl credits ($25)" },
            unit_amount: 2500,
          },
          quantity: 1,
        },
      ],
      success_url: checkout.successUrl,
      cancel_url: checkout.cancelUrl,
    });
    expect(typeof create.mock.calls[0]?.[1]?.idempotencyKey).toBe("string");
    expect(create.mock.calls[0]?.[1]?.idempotencyKey).not.toBe(
      create.mock.calls[1]?.[1]?.idempotencyKey,
    );
  } finally {
    create.mockRestore();
  }
});

it("rejects an unsupported pack and a missing Stripe URL", async () => {
  const create = vi.spyOn(stripe.checkout.sessions, "create").mockResolvedValue({
    url: null,
  } as Stripe.Response<Stripe.Checkout.Session>);
  try {
    await expect(createCreditCheckout(stripe, { ...checkout, pack: usd(15) })).rejects.toThrow(
      ValidationError,
    );
    expect(create).not.toHaveBeenCalled();
    await expect(createCreditCheckout(stripe, checkout)).rejects.toThrow(UpstreamError);
  } finally {
    create.mockRestore();
  }
});

it("creates a customer with an org-specific key and reuses the persisted ID", async () => {
  const db = createDb(env.DB);
  const create = vi.spyOn(stripe.customers, "create").mockResolvedValue({
    id: "cus_fixture",
  } as Stripe.Response<Stripe.Customer>);
  const email = "fixture@example.test";
  try {
    await expect(ensureStripeCustomer(stripe, db, org, email)).rejects.toThrow(ValidationError);
    await env.DB.prepare("INSERT INTO orgs (id, created_at) VALUES (?, ?)").bind(org, 0).run();
    expect(await ensureStripeCustomer(stripe, db, org, email)).toBe("cus_fixture");
    expect(await ensureStripeCustomer(stripe, db, org, email)).toBe("cus_fixture");
    expect(create).toHaveBeenCalledExactlyOnceWith(
      { email, metadata: { org_id: org } },
      { idempotencyKey: `carl-customer:${org}` },
    );
  } finally {
    create.mockRestore();
  }
});
