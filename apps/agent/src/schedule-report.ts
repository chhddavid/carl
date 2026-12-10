import { microUsd } from "@carl/core";
import type { BillingGate, ReservationId, TaskId, ThreadRef } from "@carl/core";
import type { SlackChatPlatform } from "@carl/slack";
import { agentLogger, errorCode } from "./wiring/config.js";

/**
 * Wraps a run's billing to add up what its task settled, for the run's history. Reservations and
 * settlements pass through unchanged. Spend after the task resumes from an approval is not counted.
 */
export function meterRun(billing: BillingGate, taskId: TaskId) {
  const reservations = new Set<ReservationId>();
  let settled = 0;
  const metered: BillingGate = {
    async reserve(request) {
      const reservation = await billing.reserve(request);
      if (request.taskId === taskId) reservations.add(reservation.id);
      return reservation;
    },
    async settle(id, actual) {
      await billing.settle(id, actual);
      if (reservations.delete(id)) settled += actual;
    },
    release: (id) => billing.release(id),
  };
  return { billing: metered, cost: () => microUsd(settled) };
}

/** A link to the thread a run posted in, or null when Slack can't give one. */
export async function threadLink(
  chat: Pick<SlackChatPlatform, "permalink">,
  ref: ThreadRef,
  taskId: TaskId,
) {
  try {
    return await chat.permalink(ref);
  } catch (error) {
    agentLogger().warn("schedule.permalink.failed", {
      workspaceId: ref.workspaceId,
      taskId,
      code: errorCode(error),
    });
    return null;
  }
}
