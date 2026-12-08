import { CarlError, createLogger } from "@carl/core";
import type { Logger } from "@carl/core";

const log = createLogger((line) => {
  globalThis.console.error(line);
}, "error");

export function logRequestError(error: unknown) {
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
