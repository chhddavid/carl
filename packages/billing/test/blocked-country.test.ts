import { orgId } from "@carl/core";
import { signStripeWebhook } from "@carl/testing";
import Stripe from "stripe";
import { expect, it, vi } from "vitest";
import { handleStripeWebhook } from "../src/index.js";

const stripe = new Stripe("sk_test_fixture", { httpClient: Stripe.createFetchHttpClient() });
const secret = "whsec_fixture";
const url = "https://example.test/webhooks/stripe";

function paidSession(id: string, paymentIntent: unknown, country: string | null) {
  return {
    id: `evt_${id}`,
    type: "checkout.session.completed",
    data: {
      object: {
        id,
        object: "checkout.session",
        client_reference_id: orgId.parse("blocked"),
        amount_subtotal: 1_000,
        currency: "usd",
        payment_status: "paid",
        payment_intent: paymentIntent,
        metadata: { product: "carl" },
        customer_details: { address: country ? { country } : null },
      },
    },
  };
}

function deliver(event: object, logger = { error: vi.fn() }) {
  const credit = vi.fn(() => Promise.resolve());
  const response = signStripeWebhook(url, event, secret).then((request) =>
    handleStripeWebhook(request, { stripe, webhookSecret: secret, credit, logger }),
  );
  return { response, credit, logger };
}

it("refunds a UAE billing address instead of crediting it", async () => {
  const refund = vi
    .spyOn(stripe.refunds, "create")
    .mockResolvedValue({ id: "re_fixture" } as Stripe.Response<Stripe.Refund>);
  try {
    const byId = deliver(paidSession("cs_ae_string", "pi_string", "ae"));
    expect((await byId.response).status).toBe(200);
    expect(byId.credit).not.toHaveBeenCalled();
    expect(byId.logger.error).toHaveBeenCalledWith("checkout_blocked_country_refunded", {
      sessionId: "cs_ae_string",
      country: "AE",
    });
    const byObject = deliver(paidSession("cs_ae_object", { id: "pi_object" }, "AE"));
    expect((await byObject.response).status).toBe(200);
    expect(refund.mock.calls.map(([params, options]) => [params, options])).toEqual([
      [
        {
          payment_intent: "pi_string",
          metadata: { reason: "blocked_billing_country", billing_country: "AE" },
        },
        { idempotencyKey: "carl-blocked-refund:cs_ae_string" },
      ],
      [
        {
          payment_intent: "pi_object",
          metadata: { reason: "blocked_billing_country", billing_country: "AE" },
        },
        { idempotencyKey: "carl-blocked-refund:cs_ae_object" },
      ],
    ]);

    const allowed = deliver(paidSession("cs_gb", "pi_gb", "GB"));
    expect((await allowed.response).status).toBe(200);
    expect(allowed.credit).toHaveBeenCalledOnce();
    expect(refund).toHaveBeenCalledTimes(2);
  } finally {
    refund.mockRestore();
  }
});

it("treats an already refunded payment as done and surfaces other refund errors", async () => {
  const refund = vi
    .spyOn(stripe.refunds, "create")
    .mockRejectedValueOnce(
      new Stripe.errors.StripeInvalidRequestError({
        type: "invalid_request_error",
        code: "charge_already_refunded",
        message: "Already refunded",
      }),
    )
    .mockRejectedValueOnce(new Error("Stripe unavailable"));
  try {
    const replay = deliver(paidSession("cs_ae_replay", "pi_replay", "AE"));
    expect((await replay.response).status).toBe(200);
    expect(replay.logger.error).not.toHaveBeenCalled();
    await expect(deliver(paidSession("cs_ae_down", "pi_down", "AE")).response).rejects.toThrow(
      "Stripe unavailable",
    );
    await expect(deliver(paidSession("cs_ae_none", null, "AE")).response).rejects.toThrow(
      "Blocked checkout has no payment to refund",
    );
    expect(refund).toHaveBeenCalledTimes(2);
  } finally {
    refund.mockRestore();
  }
});

it("acknowledges and ignores sessions from other products on the shared account", async () => {
  const refund = vi.spyOn(stripe.refunds, "create");
  try {
    for (const metadata of [{ product: "conqueror" }, {}, undefined]) {
      const event = paidSession("cs_other", "pi_other", "AE");
      const object: Record<string, unknown> = event.data.object;
      if (metadata === undefined) delete object.metadata;
      else object.metadata = metadata;
      const other = deliver(event);
      expect((await other.response).status).toBe(200);
      expect(other.credit).not.toHaveBeenCalled();
    }
    expect(refund).not.toHaveBeenCalled();
  } finally {
    refund.mockRestore();
  }
});
