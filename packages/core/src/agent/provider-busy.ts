import { APICallError } from "ai";
import { withAbort } from "../abort.js";

/** Rate limited (429), unavailable (503) or Anthropic's overloaded (529). */
const busyStatuses = new Set([429, 503, 529]);
const busyText = /rate.?limit|quota|overloaded|resource.?exhausted|too many requests/i;

const maxRetries = 3;
const maxWaitMs = 8_000;
const maxTotalWaitMs = 20_000;

function causes(error: unknown): unknown[] {
  const chain: unknown[] = [];
  let current = error;
  while (current !== undefined && chain.length < 6 && !chain.includes(current)) {
    chain.push(current);
    if (!(current instanceof Error)) break;
    // The AI SDK's RetryError keeps the provider's answer in lastError.
    current = "lastError" in current ? current.lastError : current.cause;
  }
  return chain;
}

/** Whether the provider turned the call away for load: a rate limit, a quota or an overload. */
export function isProviderBusy(error: unknown): boolean {
  return causes(error).some((cause) => {
    if (APICallError.isInstance(cause)) {
      return (
        (cause.statusCode !== undefined && busyStatuses.has(cause.statusCode)) ||
        busyText.test(cause.message) ||
        busyText.test(cause.responseBody ?? "")
      );
    }
    return false;
  });
}

/** The provider's Retry-After, in milliseconds, when it sent one. */
export function providerRetryAfterMs(error: unknown, now = Date.now()): number | undefined {
  for (const cause of causes(error)) {
    if (!APICallError.isInstance(cause)) continue;
    const headers = cause.responseHeaders ?? {};
    const header = (name: string) =>
      Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1];
    const ms = Number(header("retry-after-ms"));
    if (Number.isFinite(ms) && ms >= 0) return ms;
    const value = header("retry-after");
    if (value === undefined) continue;
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
    const date = Date.parse(value);
    if (Number.isFinite(date)) return Math.max(0, date - now);
  }
}

/**
 * Backoff with jitter for a busy provider: a few tries and a bounded total wait, so a member
 * hears back in seconds instead of watching a reply hang.
 */
export class BusyRetry {
  private attempts = 0;
  private waited = 0;

  constructor(private readonly random: () => number = Math.random) {}

  /** How long to wait before the next try, or undefined when it is time to give up. */
  next(error: unknown, remainingMs: number): number | undefined {
    if (this.attempts >= maxRetries) return undefined;
    const base = 1_000 * 2 ** this.attempts;
    // Half fixed, half random, so a burst of tasks doesn't retry in lockstep.
    const jittered = base / 2 + (this.random() * base) / 2;
    const retryAfter = providerRetryAfterMs(error);
    const wait = Math.round(retryAfter === undefined ? jittered : retryAfter + this.random() * 250);
    if (wait > maxWaitMs || this.waited + wait > maxTotalWaitMs || wait >= remainingMs) {
      return undefined;
    }
    this.attempts++;
    this.waited += wait;
    return wait;
  }
}

/** Waits `ms`, or rejects as soon as `signal` aborts. */
export async function sleep(ms: number, signal: AbortSignal): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await withAbort(
      signal,
      () =>
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, ms);
        }),
    );
  } finally {
    clearTimeout(timer);
  }
}
