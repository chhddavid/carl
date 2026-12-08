import { ValidationError, approvalArgumentChunks, describePendingCall } from "@carl/core";
import type { MemberId, PendingCall } from "@carl/core";
import type { AnyMessageBlock } from "slack-web-api-client";
import { escapeSlack } from "./escape.js";

/** Approval buttons' action ids share this prefix, the interactivity route's key. */
export const APPROVAL_ACTIONS = {
  prefix: "approval:",
  approve: "approval:approve",
  reject: "approval:reject",
} as const;

/** What an approval message shows; `value` identifies the request in each button's payload. */
export interface ApprovalCard {
  readonly call: PendingCall;
  readonly requester: MemberId;
  readonly value: string;
}

export type ApprovalDecision =
  { readonly kind: "approved" | "rejected"; readonly by: MemberId } | { readonly kind: "expired" };

// Tool names keep their underscores; characters that would end the bold text are dropped.
function escape(text: string) {
  return escapeSlack(text.replace(/[\x00-\x1f\x7f`*~]/g, " "));
}

function summary({ call, requester }: ApprovalCard) {
  const { tool, connection, description } = describePendingCall(call);
  const title =
    `Carl wants to run *${escape(tool)}*` + (connection ? ` on *${escape(connection)}*` : "");
  return {
    title,
    text: [title, ...(description ? [escape(description)] : []), `Requested by <@${requester}>`],
  };
}

function section(text: string): AnyMessageBlock {
  return { type: "section", text: { type: "mrkdwn", text } };
}

function context(text: string): AnyMessageBlock {
  return { type: "context", elements: [{ type: "mrkdwn", text }] };
}

function cardBlocks(card: ApprovalCard) {
  const chunks = approvalArgumentChunks(card.call.args);
  if (!chunks) throw new ValidationError("The arguments are too large to show for approval.");
  return [
    section(summary(card).text.join("\n")),
    // Exact arguments as JSON, split to stay under Slack's section text limit.
    ...chunks.map((chunk) => section("```\n" + chunk + "\n```")),
  ];
}

/**
 * An approval request with Approve and Reject buttons. Each button carries the same value.
 * source: https://docs.slack.dev/reference/block-kit/block-elements/button-element
 */
export function approvalMessage(card: ApprovalCard) {
  if (new TextEncoder().encode(card.value).byteLength > 2_000)
    throw new ValidationError("The approval button value is too long.");
  const button = (text: string, action_id: string, style: "primary" | "danger") => ({
    type: "button" as const,
    text: { type: "plain_text" as const, text },
    action_id,
    value: card.value,
    style,
  });
  const blocks: AnyMessageBlock[] = [
    ...cardBlocks(card),
    context("Approve to run exactly these arguments. This request expires in 24 hours."),
    {
      type: "actions",
      elements: [
        button("Approve", APPROVAL_ACTIONS.approve, "primary"),
        button("Reject", APPROVAL_ACTIONS.reject, "danger"),
      ],
    },
  ];
  return { text: `${summary(card).title}. Approve or reject it in Slack.`, blocks };
}

/** The request after a decision: the same summary, no buttons, and who decided. */
export function decidedMessage(card: ApprovalCard, decision: ApprovalDecision) {
  const outcome =
    decision.kind === "expired"
      ? "Expired: not run"
      : `${decision.kind === "approved" ? "Approved" : "Rejected"} by <@${decision.by}>`;
  const blocks: AnyMessageBlock[] = [...cardBlocks(card), context(outcome)];
  return { text: `${summary(card).title}. ${outcome}.`, blocks };
}
