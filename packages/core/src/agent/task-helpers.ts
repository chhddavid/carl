import { APICallError } from "ai";
import type { ModelMessage } from "ai";
import { InsufficientFundsError, SpendLimitError } from "../errors.js";

const memberLimitMessage =
  "You've reached your monthly spend limit. Ask a workspace admin to raise it.";

/** Member limits are personal, so they go to the member privately when the chat allows it. */
export function isMemberLimit(error: unknown): boolean {
  return error instanceof SpendLimitError && error.scope === "member";
}

export function limitMessage(error: unknown, topUpUrl?: string): string | undefined {
  if (error instanceof InsufficientFundsError) {
    const message = "This workspace is out of credits.";
    return topUpUrl ? `${message} Add credits at ${topUpUrl}` : message;
  }
  if (error instanceof SpendLimitError) {
    return error.scope === "member"
      ? memberLimitMessage
      : "This workspace has reached its monthly spend limit.";
  }
}

// Status, host and error name only: provider response bodies can echo prompt text. The host
// shows which endpoint answered (an Azure resource or the provider's own API) without the path.
export function upstreamFields(error: unknown): Readonly<Record<string, unknown>> {
  if (APICallError.isInstance(error)) {
    return { status: error.statusCode, retryable: error.isRetryable, host: requestHost(error.url) };
  }
  return { error: error instanceof Error ? error.name : typeof error };
}

function requestHost(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

const encoder = new TextEncoder();

// Byte length bounds byte-level tokenization. Include provider message framing.
export function estimateInput(instructions: string, messages: readonly ModelMessage[], tools = "") {
  return messages.reduce(
    (total, { content }) =>
      total +
      encoder.encode(typeof content === "string" ? content : JSON.stringify(content)).byteLength +
      12,
    encoder.encode(instructions + tools).byteLength + 32,
  );
}

const resultBytes = 16 * 1024;

/** Command output for the model: labeled untrusted and cut to 16 KiB once JSON-escaped. */
export function untrusted(value: string, keep: "head" | "tail" = "tail") {
  const maxLength = resultBytes - 128;
  let min = 0;
  let max = value.length;
  const slice = (length: number) =>
    keep === "head" ? value.slice(0, length) : value.slice(value.length - length);
  // Count JSON-escaped output because the provider receives serialized tool results.
  while (min < max) {
    const mid = Math.ceil((min + max) / 2);
    if (encoder.encode(JSON.stringify(slice(mid))).byteLength > maxLength) max = mid - 1;
    else min = mid;
  }
  return { untrusted: true, truncated: min < value.length, content: slice(min) };
}
