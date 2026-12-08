import { SLACK_ACK_BUDGET_MS } from "@carl/config";
import { UpstreamError, inboundMessage, memberId, workspaceId } from "@carl/core";
import type { ThreadRef } from "@carl/core";
import { channelObservation } from "@carl/slack";
import { z } from "zod";
import { scheduleRunKey } from "./schedule-records.js";

export const threadRef = z.object({
  workspaceId,
  channelId: z.string().min(1),
  threadTs: z.string().min(1),
});

export const approvalId = z.string().regex(/^[0-9a-f]{32}$/);

/** A click on an approval message's button, for the ThreadAgent that asked. */
export const approvalJob = z.object({
  kind: z.literal("approval"),
  workspaceId,
  thread: z.string().min(1).max(512),
  approvalId,
  decision: z.enum(["approve", "reject"]),
  memberId,
  cardChannel: z.string().min(1),
  cardTs: z.string().min(1),
});
export type ApprovalJob = z.infer<typeof approvalJob>;

export const messageJob = z
  .object({
    kind: z.literal("message").default("message"),
    eventId: z.string().min(1),
    retryNum: z.int().nonnegative(),
    message: inboundMessage,
  })
  .refine((job) => job.eventId === job.message.eventId, { path: ["eventId"] });

export type MessageJob = z.infer<typeof messageJob>;

export const scheduleJob = scheduleRunKey.extend({ kind: z.literal("schedule") });
export type ScheduleJob = z.infer<typeof scheduleJob>;
export const queueJob = z.union([
  messageJob,
  scheduleJob,
  approvalJob,
  channelObservation.extend({ kind: z.literal("knowledge"), retryNum: z.int().nonnegative() }),
]);

/** Runs `run` within Slack's three-second acknowledgement budget, or throws. */
export async function withinAckBudget<Result>(run: () => Promise<Result>, startedAt: number) {
  // Reserve time for a retryable response if the queue binding stalls.
  const remainingMs = SLACK_ACK_BUDGET_MS - (Date.now() - startedAt) - 200;
  if (remainingMs <= 0) throw new UpstreamError("Slack acknowledgement budget exceeded");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new UpstreamError("Slack acknowledgement timed out"));
      }, remainingMs);
    });
    return await Promise.race([run(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export function threadAgentName({ workspaceId, channelId, threadTs }: ThreadRef) {
  return [workspaceId, channelId, threadTs].map(encodeURIComponent).join(":");
}

export function scheduleThreadName(
  job: ScheduleJob,
  destination: { channelId: string; threadTs: string | null },
) {
  return threadAgentName({
    workspaceId: job.workspaceId,
    channelId: destination.channelId,
    threadTs: destination.threadTs ?? `schedule-${job.scheduleId}`,
  });
}
