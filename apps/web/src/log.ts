import { CarlError, createLogger } from "@carl/core";
import type { Logger } from "@carl/core";
import Stripe from "stripe";

const log = createLogger((line) => {
  globalThis.console.error(line);
}, "error");

export function logRequestError(error: unknown) {
  if (error instanceof Stripe.errors.StripeError) {
    // Stripe's type, code and request ID are enough to find the failed call in the Stripe
    // dashboard; the message can echo customer details, so it stays out of the log.
    log.error("web_request_failed", {
      code: "stripe",
      stripeType: error.type,
      stripeCode: error.code ?? null,
      status: error.statusCode ?? null,
      requestId: error.requestId ?? null,
    });
    return;
  }
  log.error("web_request_failed", { code: error instanceof CarlError ? error.code : "unexpected" });
}

export function logAuthError() {
  log.error("auth_request_failed", { code: "better_auth" });
}

export function logSlackWelcomeError(code: string) {
  log.error("slack_welcome_failed", { code });
}

export const billingLogger: Pick<Logger, "error"> = {
  error: (event, fields) => {
    log.error(event, fields);
  },
};
