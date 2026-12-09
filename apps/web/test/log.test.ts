import { ValidationError } from "@carl/core";
import Stripe from "stripe";
import { expect, it, vi } from "vitest";
import { logRequestError } from "../src/log.js";

it("logs where a Stripe call failed without its message", () => {
  const write = vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined);
  try {
    logRequestError(
      new Stripe.errors.StripeInvalidRequestError({
        type: "invalid_request_error",
        code: "resource_missing",
        message: "No such customer: 'cus_secret'",
        statusCode: 404,
        requestId: "req_fixture",
      }),
    );
    logRequestError(new ValidationError("bad"));
    logRequestError(new Error("boom"));
    const lines = write.mock.calls.map(
      ([line]) => (JSON.parse(String(line)) as { fields: unknown }).fields,
    );
    expect(lines).toEqual([
      {
        code: "stripe",
        stripeType: "StripeInvalidRequestError",
        stripeCode: "resource_missing",
        status: 404,
        requestId: "req_fixture",
      },
      { code: "validation" },
      { code: "unexpected" },
    ]);
    expect(JSON.stringify(write.mock.calls)).not.toContain("cus_secret");
  } finally {
    write.mockRestore();
  }
});
