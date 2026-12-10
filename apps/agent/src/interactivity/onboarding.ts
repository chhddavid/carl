import { mcpPreset } from "@carl/core";
import type { MemberId, WorkspaceId } from "@carl/core";
import { ONBOARDING_ACTIONS, connectLaterText } from "@carl/slack";
import { getAgentByName } from "agents";
import { z } from "zod";
import { learningChannelIds } from "../knowledge-runtime.js";
import { modeServices } from "../wiring/mode.js";
import { slackPlatform } from "../wiring/slack.js";
import { readField } from "./payloads.js";
import type { BlockActions } from "./payloads.js";
import { acknowledged } from "./types.js";
import type { InteractionContext, InteractionRoute } from "./types.js";

const adminsOnly = "Only workspace admins and owners can set up Carl.";
const learningOff = "Channel learning is off for this workspace.";
const message = z.object({ channel_id: z.string().min(1), message_ts: z.string().min(1) });

/** Messages the member who clicked. Runs after the acknowledgement. */
function reply(
  context: InteractionContext,
  workspaceId: WorkspaceId,
  member: MemberId,
  text: string,
) {
  context.later("onboarding.reply_failed", () =>
    slackPlatform(context.env, context.config, context.logger).postDirectMessage(
      workspaceId,
      member,
      text,
    ),
  );
}

/**
 * The welcome DM's channel picker and connect buttons. Admin status is checked again on every
 * click, as App Home does: holding the message proves nothing.
 */
export const onboardingRoute: InteractionRoute = {
  prefix: "onboarding:",
  async handle(payload, context) {
    if (payload.type !== "block_actions") return acknowledged();
    const workspaceId = payload.team.id;
    const member = payload.user.id;
    const workspace = await getAgentByName(context.env.WORKSPACE_AGENT, workspaceId);
    const [action] = payload.actions;
    if (!(await workspace.isWorkspaceAdmin(workspaceId, member))) {
      context.logger.warn("onboarding.action.refused", {
        workspaceId,
        memberId: member,
        action: action?.action_id,
      });
      reply(context, workspaceId, member, adminsOnly);
      return acknowledged();
    }
    const actionId = action?.action_id ?? "";
    if (actionId === ONBOARDING_ACTIONS.channels) {
      const channels = readField(learningChannelIds, action?.selected_conversations ?? []);
      const saved = await workspace.chooseLearningChannels({
        workspaceId,
        setBy: member,
        channels,
      });
      if (saved)
        context.logger.info("onboarding.channels.saved", { workspaceId, count: channels.length });
      else reply(context, workspaceId, member, learningOff);
    } else if (actionId === ONBOARDING_ACTIONS.skip) {
      reply(context, workspaceId, member, connectLaterText());
    } else if (actionId.startsWith(ONBOARDING_ACTIONS.connect)) {
      connect(payload, context, readField(mcpPreset, action?.value));
    } else {
      context.logger.debug("onboarding.action.unknown", { workspaceId });
    }
    return acknowledged();
  },
};

/** Starts the same connect flow as `@Carl connect <preset>`; the link goes to the clicker. */
function connect(payload: BlockActions, context: InteractionContext, preset: string) {
  const workspaceId = payload.team.id;
  const member = payload.user.id;
  const origin = readField(message, payload.container);
  context.later("onboarding.connect_failed", async () => {
    const { orgId } = await modeServices(context.env, context.config).credentials(workspaceId);
    const workspace = await getAgentByName(context.env.WORKSPACE_AGENT, workspaceId);
    const result = await workspace.mcpCommand({
      action: { kind: "connect", target: preset, private: false },
      actor: { memberId: member, ...(orgId === undefined ? {} : { orgId }) },
      channelId: origin.channel_id,
      threadTs: origin.message_ts,
    });
    await slackPlatform(context.env, context.config, context.logger).postDirectMessage(
      workspaceId,
      member,
      result.text,
    );
  });
}
