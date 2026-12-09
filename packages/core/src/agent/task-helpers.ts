import { APICallError } from "ai";
import type { ModelMessage } from "ai";
import {
  InsufficientFundsError,
  PlanInactiveError,
  SandboxLimitError,
  SpendLimitError,
  ToolLimitError,
} from "../errors.js";

const memberLimitMessage =
  "You've reached your monthly spend limit. Ask a workspace admin to raise it.";

/**
 * Member limits and a missing plan are not for the whole thread to read, so they go to the member
 * privately when the chat allows it.
 */
export function isPrivateLimit(error: unknown): boolean {
  return (
    (error instanceof SpendLimitError && error.scope === "member") ||
    error instanceof PlanInactiveError
  );
}

export function planMessage(dashboardUrl?: string): string {
  const message = "Carl needs an active plan before it can take new tasks.";
  return dashboardUrl ? `${message} Start the plan at ${dashboardUrl}` : message;
}

/** The weekly note to admins while a workspace without a plan keeps working on its credits. */
export function graceNudge(endsAt: number, dashboardUrl?: string): string {
  const date = `<!date^${String(Math.floor(endsAt / 1_000))}^{date_long}|${new Date(endsAt).toISOString().slice(0, 10)}>`;
  const message = `Carl now runs on a plan. This workspace keeps working on its credits until ${date}.`;
  return dashboardUrl ? `${message} Start the plan at ${dashboardUrl}` : message;
}

export function limitMessage(error: unknown, topUpUrl?: string): string | undefined {
  if (error instanceof InsufficientFundsError) {
    const message = "This workspace is out of credits.";
    return topUpUrl ? `${message} Add credits at ${topUpUrl}` : message;
  }
  if (error instanceof PlanInactiveError) return planMessage(topUpUrl);
  if (error instanceof SandboxLimitError) {
    return `This workspace has used its ${String(error.limit)} coding server jobs for today. They reset at midnight UTC.`;
  }
  if (error instanceof ToolLimitError) {
    return `This workspace has used its ${String(error.limit)} included tool calls (web search and similar) for today. They reset at midnight UTC.`;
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
