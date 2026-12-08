import {
  ModelPriceUnavailableError,
  chatCommand,
  commandUsage,
  describeSchedule,
  formatLocal,
  formatUsd,
  isScheduleRequest,
  microUsd,
  nextFire,
  parseSchedule,
  scheduleAction,
  scheduleZone,
} from "@carl/core";
import type { InboundMessage, Logger, MemberProfiles, MicroUsd, OrgId } from "@carl/core";
import { parseGitHubReference } from "@carl/github";
import type { RouteResult } from "./mcp/workspace.js";
import type { ScheduleChange, ScheduleRecord } from "./schedule-records.js";
import { escapeSlack } from "@carl/slack";
import { shortSlackPrompt } from "./slack-text.js";
import { errorCode } from "./wiring/config.js";
import type { WorkspaceAgent } from "./workspace-agent.js";

type ScheduleCommandsStore = Pick<
  WorkspaceAgent,
  | "saveScheduleDraft"
  | "confirmScheduleDraft"
  | "cancelScheduleDraft"
  | "listWorkspaceSchedules"
  | "changeSchedule"
>;

export interface ScheduleCommands {
  readonly store: () => Promise<ScheduleCommandsStore>;
  readonly profiles: MemberProfiles;
  readonly logger: Logger;
  readonly orgId: OrgId | undefined;
  readonly clock: () => number;
  readonly quote: (prompt: string) => MicroUsd;
  readonly route?: (prompt: string) => Promise<RouteResult>;
}

export const scheduleHelp =
  `Try \`${commandUsage.reminder}\` or \`${commandUsage.recurring}\`. ` +
  `Use \`${commandUsage.schedules}\` to list schedules and \`${commandUsage.manageSchedule}\` to manage them.`;
const noDraft =
  "You don't have an open schedule draft in this thread. Drafts expire after 30 minutes.";

function channelLink(channelId: string) {
  return `<#${channelId}>`;
}

function listLine(schedule: ScheduleRecord) {
  const { id, status, rule, nextFireAt, tz, channelId, prompt } = schedule;
  const next = nextFireAt === null ? "No next run" : formatLocal(nextFireAt, tz);
  return `\`${id}\` · ${status} · ${describeSchedule(rule)} · ${next} · ${channelLink(channelId)} · ${shortSlackPrompt(prompt)}`;
}

function changeReply(
  id: string,
  action: ScheduleChange["action"],
  result: Awaited<ReturnType<WorkspaceAgent["changeSchedule"]>>,
) {
  switch (result) {
    case "missing":
      return `I couldn't find schedule ${id}. Use \`schedules\` to check the ID.`;
    case "forbidden":
      return "Only the creator or a workspace admin or owner can change this schedule.";
    case "paused":
      return action === "run"
        ? `Schedule ${id} is paused. Resume it first.`
        : `Paused schedule ${id}.`;
    case "queued":
      return `Queued a run for schedule ${id}.`;
    case "pending":
      return `Saved the run for schedule ${id}. Carl will retry sending it to the queue.`;
    case "already queued":
      return `Schedule ${id} already has a run for this minute.`;
    case "active":
      return `Resumed schedule ${id}.`;
    case "done":
      return `Schedule ${id} has no future runs.`;
    case "deleted":
      return `Deleted schedule ${id}.`;
  }
}

async function readProfile(
  { profiles, logger }: ScheduleCommands,
  { workspaceId, userId }: InboundMessage,
): ReturnType<MemberProfiles["memberProfile"]> {
  try {
    return await profiles.memberProfile(workspaceId, userId);
  } catch (error) {
    logger.warn("schedule.member_profile.failed", { code: errorCode(error) });
    return { isAdmin: false };
  }
}

export async function scheduleCommand(message: InboundMessage, deps: ScheduleCommands) {
  const { workspaceId, channelId, threadTs, userId: memberId, trigger } = message;
  const command = chatCommand(message.text);
  const owner = { workspaceId, orgId: deps.orgId, channelId, threadTs, memberId };
  const explicit = trigger === "mention" || trigger === "direct";
  const missingDraft = explicit ? noDraft : undefined;
  if (/^confirm$/i.test(command)) {
    const result = await (await deps.store()).confirmScheduleDraft(owner);
    if (result.kind === "missing") return missingDraft;
    if (result.kind === "elapsed") return "That time has passed. Send a new scheduling request.";
    return `Saved schedule ${result.id}. Next run ${formatLocal(result.next, result.tz)}.`;
  }
  if (/^cancel$/i.test(command)) {
    return (await (await deps.store()).cancelScheduleDraft(owner))
      ? "Schedule draft cancelled."
      : missingDraft;
  }
  if (!explicit) return;
  if (/^schedules$/i.test(command)) return listSchedules(message, deps);
  if (/^schedule\b/i.test(command)) {
    const [, verb, id] = /^schedule\s+(\w+)\s+([a-z2-7]{6})$/i.exec(command.toLowerCase()) ?? [];
    const action = scheduleAction.safeParse(verb).data;
    return id && action ? changeSchedule(message, deps, id, action) : scheduleHelp;
  }
  if (!isScheduleRequest(command)) return;
  return draftSchedule(message, deps);
}

export async function listSchedules(message: InboundMessage, deps: ScheduleCommands) {
  const { workspaceId, channelId, userId: memberId } = message;
  const { isAdmin } = await readProfile(deps, message);
  const schedules = await (
    await deps.store()
  ).listWorkspaceSchedules({ workspaceId, orgId: deps.orgId, channelId, memberId, isAdmin });
  return schedules.length ? schedules.map(listLine).join("\n") : "There are no saved schedules.";
}

export async function changeSchedule(
  message: InboundMessage,
  deps: ScheduleCommands,
  id: string,
  action: ScheduleChange["action"],
) {
  const { workspaceId, userId: memberId } = message;
  const store = await deps.store();
  const change = { workspaceId, orgId: deps.orgId, scheduleId: id, memberId, action };
  let result = await store.changeSchedule({ ...change, isAdmin: false });
  if (result === "forbidden" && (await readProfile(deps, message)).isAdmin) {
    result = await store.changeSchedule({ ...change, isAdmin: true });
  }
  return changeReply(id, action, result);
}

/** Saves a draft from a scheduling request and previews it, or says why it can't. */
export async function draftSchedule(message: InboundMessage, deps: ScheduleCommands) {
  const { workspaceId, channelId, threadTs, messageTs, userId: memberId, trigger } = message;
  const owner = { workspaceId, orgId: deps.orgId, channelId, threadTs, memberId };
  const profile = await readProfile(deps, message);
  const zone = scheduleZone.safeParse(profile.tz);
  const tz = zone.data ?? "UTC";
  const now = deps.clock();
  const parsed = parseSchedule(message.text, memberId, now, tz);
  if (!parsed) return;
  if ("error" in parsed) return parsed.error;
  const { prompt, rule } = parsed;
  const next = nextFire(rule, tz, now);
  if (next === undefined) return "That time has passed. Choose a future time.";

  const route = await deps.route?.(prompt);
  if (route?.kind === "refused") return route.message;
  const connection = route?.kind === "connection" ? route : undefined;
  if (connection?.private && (trigger !== "direct" || !channelId.startsWith("D"))) {
    return `${escapeSlack(connection.name)} is a private connection, so this schedule can only post in your DM with Carl. Send the request to Carl in a direct message.`;
  }

  let cost: string;
  try {
    const micros = deps.quote(prompt);
    cost = formatUsd(microUsd(Math.ceil(micros / 10_000) * 10_000));
  } catch (error) {
    if (error instanceof ModelPriceUnavailableError) return error.message;
    throw error;
  }
  const destination = messageTs === threadTs ? null : threadTs;
  await (
    await deps.store()
  ).saveScheduleDraft(owner, {
    prompt,
    rule,
    tz,
    threadTs: destination,
    connectionId: connection?.id ?? null,
  });
  const location = channelLink(channelId);
  const escapedPrompt = escapeSlack(prompt);
  const previewPrompt =
    rule.kind === "once"
      ? escapedPrompt.replace(/^Remind &lt;(@[A-Z0-9_]+)&gt; to /, "Remind <$1> to ")
      : escapedPrompt;
  return [
    `*Prompt*\n${previewPrompt}`,
    `Posts in ${destination ? `this thread in ${location}` : location}.`,
    ...(connection
      ? [`Uses the ${escapeSlack(connection.name)} connection (\`${connection.id}\`).`]
      : []),
    ...(connection?.private
      ? ["Its results post only in this DM because the connection is private."]
      : []),
    `Next run ${formatLocal(next, tz)}. ${describeSchedule(rule)}.`,
    ...(zone.success ? [] : ["I couldn't find a valid Slack profile time zone, so I'm using UTC."]),
    `Estimated cost up to ${cost} per run.`,
    ...(parseGitHubReference(prompt) ? ["Coding runs also reserve sandbox time."] : []),
    "People in the destination channel and workspace admins and owners can see part of this prompt in `schedules`.",
    "Reply `confirm` in this thread to save it, or `cancel`.",
  ].join("\n");
}
