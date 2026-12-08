import { mcpPreset, mcpPresets } from "@carl/core";
import type { Button, MultiConversationsSelect } from "slack-web-api-client";

/** Interaction identifiers of the welcome DM. Every action starts with `onboarding:`. */
export const ONBOARDING_ACTIONS = Object.freeze({
  channels: "onboarding:channels",
  /** Followed by the preset name, since action ids in one block must differ. */
  connect: "onboarding:connect:",
  skip: "onboarding:skip",
});

/** Slack's picker allows up to 100. Carl keeps the choice small so backfill stays short. */
export const MAX_LEARNING_CHANNELS = 50;

/** Public, internal channels only: Carl never learns from private or Slack Connect channels. */
export function learningChannelPicker(
  actionId: string,
  initial: readonly string[] = [],
): MultiConversationsSelect {
  return {
    type: "multi_conversations_select",
    action_id: actionId,
    placeholder: { type: "plain_text", text: "Choose channels" },
    max_selected_items: MAX_LEARNING_CHANNELS,
    filter: {
      include: ["public"],
      exclude_external_shared_channels: true,
      exclude_bot_users: true,
    },
    ...(initial.length ? { initial_conversations: initial.slice(0, MAX_LEARNING_CHANNELS) } : {}),
  };
}

/** One button per preset connection, then Skip. Slack allows 25 elements in an actions block. */
export function connectButtons(): Button[] {
  const presets = mcpPreset.options.slice(0, 24).map((preset): Button => ({
    type: "button",
    text: { type: "plain_text", text: `Connect ${mcpPresets[preset].name}` },
    action_id: `${ONBOARDING_ACTIONS.connect}${preset}`,
    value: preset,
  }));
  return [
    ...presets,
    {
      type: "button",
      text: { type: "plain_text", text: "Skip, I'll connect later" },
      action_id: ONBOARDING_ACTIONS.skip,
    },
  ];
}

/** What Carl says when the installer skips connecting a tool. */
export function connectLaterText() {
  const names = mcpPreset.options.map((preset) => `\`connect ${preset}\``).join(", ");
  return `No problem. When you're ready, send me ${names}, or \`connect <MCP server URL>\` for another tool.`;
}
