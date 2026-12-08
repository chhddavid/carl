import { memberId } from "@carl/core";
import type { MemberId, WorkspaceId } from "@carl/core";
import {
  HOME_ACTIONS,
  HOME_INPUTS,
  HOME_MODALS,
  defaultLimitModal,
  memberLimitModal,
  modelKeyModal,
} from "@carl/slack";
import { getAgentByName } from "agents";
import { z } from "zod";
import { publishHome } from "../home-tab.js";
import { learningChannelIds } from "../knowledge-runtime.js";
import { limitAmountHelp, readLimitAmount } from "../limit-amount.js";
import { slackPlatform } from "../wiring/slack.js";
import { keyProvider, modelKeyInput } from "../workspace-settings.js";
import { inputValue, interactionKey, readField } from "./payloads.js";
import type { BlockActions, Interaction, ViewSubmission } from "./payloads.js";
import { acknowledged, inputErrors } from "./types.js";
import type { InteractionContext, InteractionRoute } from "./types.js";

const adminsOnly = "Only workspace admins and owners can change Carl's settings.";
const factValue = z
  .string()
  .regex(/^[A-Z0-9]{1,32}:\d{1,12}$/)
  .transform((value) => {
    const [channelId = "", id = ""] = value.split(":");
    return { channelId, id: Number(id) };
  });

interface Actor {
  readonly workspaceId: WorkspaceId;
  readonly member: MemberId;
  readonly context: InteractionContext;
}

const workspaceOf = ({ context, workspaceId }: Actor) =>
  getAgentByName(context.env.WORKSPACE_AGENT, workspaceId);

function refreshLater(actor: Actor) {
  actor.context.later("home.refresh_failed", () =>
    publishHome(actor.context, actor.workspaceId, actor.member),
  );
}

/** Slack accepts the trigger for three seconds, so the modal opens before the response. */
async function openModal(
  { context, workspaceId }: Actor,
  triggerId: string,
  view: ReturnType<typeof memberLimitModal>,
) {
  const slack = slackPlatform(context.env, context.config, context.logger);
  await slack.openModal(workspaceId, triggerId, view);
  return acknowledged();
}

async function handleAction(actor: Actor, payload: BlockActions) {
  const [action] = payload.actions;
  const { workspaceId, member } = actor;
  switch (action?.action_id) {
    case HOME_ACTIONS.openKey:
      return openModal(
        actor,
        payload.trigger_id,
        modelKeyModal(readField(keyProvider, action.value)),
      );
    case HOME_ACTIONS.openLimit:
      return openModal(actor, payload.trigger_id, memberLimitModal());
    case HOME_ACTIONS.openDefaultLimit:
      return openModal(actor, payload.trigger_id, defaultLimitModal());
    case HOME_ACTIONS.selectModel: {
      const value = readField(z.string().min(1), action.selected_option?.value);
      await (await workspaceOf(actor)).setDefaultModel({ workspaceId, setBy: member, value });
      break;
    }
    case HOME_ACTIONS.learningChannels: {
      const channels = readField(learningChannelIds, action.selected_conversations ?? []);
      await (
        await workspaceOf(actor)
      ).chooseLearningChannels({ workspaceId, setBy: member, channels });
      break;
    }
    case HOME_ACTIONS.deleteMemory: {
      const { channelId, id } = readField(factValue, action.value);
      await (
        await workspaceOf(actor)
      ).deleteMemoryFact({
        workspaceId,
        deletedBy: member,
        channelId,
        id,
      });
      break;
    }
    default:
      actor.context.logger.debug("home.action.unknown", { workspaceId });
      return acknowledged();
  }
  refreshLater(actor);
  return acknowledged();
}

async function saveKey(actor: Actor, view: ViewSubmission["view"]) {
  const input = modelKeyInput.safeParse({
    provider: view.private_metadata,
    key: inputValue(view, HOME_INPUTS.key) ?? "",
  });
  if (!input.success) {
    // Zod messages describe the rule, never the submitted key.
    const message = input.error.issues[0]?.message ?? "Enter a valid key.";
    return inputErrors({ [HOME_INPUTS.key]: message });
  }
  const { workspaceId, member } = actor;
  const saved = await (
    await workspaceOf(actor)
  ).saveModelKey({ workspaceId, setBy: member, input: input.data });
  if (!saved) {
    return inputErrors({
      [HOME_INPUTS.key]: "Set MCP_TOKEN_ENCRYPTION_KEY to store model keys from Slack.",
    });
  }
  return undefined;
}

async function saveLimit(actor: Actor, view: ViewSubmission["view"], isDefault: boolean) {
  const limit = readLimitAmount(inputValue(view, HOME_INPUTS.amount) ?? "");
  if (limit === undefined) return inputErrors({ [HOME_INPUTS.amount]: limitAmountHelp });
  const { workspaceId, member: setBy } = actor;
  const workspace = await workspaceOf(actor);
  if (isDefault) {
    const setting =
      limit === null ? { kind: "none" as const } : { kind: "limit" as const, amount: limit };
    await workspace.setDefaultMemberLimit({ workspaceId, setBy, setting });
    return undefined;
  }
  const target = memberId.safeParse(inputValue(view, HOME_INPUTS.member));
  if (!target.success) return inputErrors({ [HOME_INPUTS.member]: "Choose a member." });
  await workspace.setMemberLimit({ workspaceId, memberId: target.data, setBy, limit });
  return undefined;
}

async function handleSubmission(actor: Actor, { view }: ViewSubmission) {
  let failed: Response | undefined;
  switch (view.callback_id) {
    case HOME_MODALS.key:
      failed = await saveKey(actor, view);
      break;
    case HOME_MODALS.limit:
      failed = await saveLimit(actor, view, false);
      break;
    case HOME_MODALS.defaultLimit:
      failed = await saveLimit(actor, view, true);
      break;
    default:
      actor.context.logger.debug("home.submission.unknown", { workspaceId: actor.workspaceId });
      return acknowledged();
  }
  if (failed) return failed;
  // An empty response closes the modal.
  refreshLater(actor);
  return acknowledged();
}

/** Re-checks admin status on every action: the view a member holds proves nothing. */
function refuse(actor: Actor, payload: Interaction) {
  actor.context.logger.warn("home.action.refused", {
    workspaceId: actor.workspaceId,
    memberId: actor.member,
    action: interactionKey(payload),
  });
  if (payload.type === "block_actions") {
    refreshLater(actor);
    return acknowledged();
  }
  const [block = HOME_INPUTS.amount] = Object.keys(payload.view.state.values);
  return inputErrors({ [block]: adminsOnly });
}

export const homeRoute: InteractionRoute = {
  prefix: "home:",
  async handle(payload, context) {
    const actor = { workspaceId: payload.team.id, member: payload.user.id, context };
    const workspace = await workspaceOf(actor);
    if (!(await workspace.isWorkspaceAdmin(actor.workspaceId, actor.member))) {
      return refuse(actor, payload);
    }
    return payload.type === "block_actions"
      ? handleAction(actor, payload)
      : handleSubmission(actor, payload);
  },
};
