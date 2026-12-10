import { APICallError, RetryError } from "ai";
import { expect, it } from "vitest";
import { UpstreamError } from "../errors.js";
import { BusyRetry, isProviderBusy, providerRetryAfterMs, sleep } from "./provider-busy.js";

function apiError(statusCode: number, message = "failed", headers?: Record<string, string>) {
  return new APICallError({
    message,
    url: "https://provider.test/v1",
    requestBodyValues: {},
    statusCode,
    ...(headers && { responseHeaders: headers }),
    isRetryable: statusCode >= 429,
  });
}

it.each([
  [apiError(429), true],
  [apiError(503), true],
  [apiError(529), true],
  [apiError(400, "Quota exceeded for metric generate_content"), true],
  [apiError(500, "RESOURCE_EXHAUSTED"), true],
  [apiError(500), false],
  [apiError(401), false],
  [new Error("rate limit"), false],
  [new UpstreamError("Model stream failed", { cause: apiError(429) }), true],
  [new UpstreamError("Model stream failed"), false],
  [
    new RetryError({ message: "retries", reason: "maxRetriesExceeded", errors: [apiError(429)] }),
    true,
  ],
])("%s is busy: %s", (error, busy) => {
  expect(isProviderBusy(error)).toBe(busy);
});

it("reads Retry-After in seconds, milliseconds or as a date", () => {
  expect(providerRetryAfterMs(apiError(429, "x", { "Retry-After": "2" }))).toBe(2_000);
  expect(providerRetryAfterMs(apiError(429, "x", { "retry-after-ms": "150" }))).toBe(150);
  const now = Date.parse("2026-12-09T10:00:00Z");
  const date = { "retry-after": "Wed, 09 Dec 2026 10:00:05 GMT" };
  expect(providerRetryAfterMs(apiError(429, "x", date), now)).toBe(5_000);
  expect(providerRetryAfterMs(apiError(429))).toBeUndefined();
});

it("backs off at most three times and never past the remaining time", () => {
  const retry = new BusyRetry(() => 1);
  expect(retry.next(apiError(429), 60_000)).toBe(1_000);
  expect(retry.next(apiError(429), 60_000)).toBe(2_000);
  expect(retry.next(apiError(429), 60_000)).toBe(4_000);
  expect(retry.next(apiError(429), 60_000)).toBeUndefined();
  expect(new BusyRetry(() => 1).next(apiError(429), 500)).toBeUndefined();
});

it("stops waiting when the task is stopped", async () => {
  const stop = new AbortController();
  const waiting = sleep(60_000, stop.signal);
  stop.abort(new Error("stopped"));
  await expect(waiting).rejects.toThrow("stopped");
});
