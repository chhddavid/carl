import type { SlackAPIClient } from "slack-web-api-client";
import { slackCall } from "./client.js";

interface SuggestedPrompt {
  readonly title: string;
  readonly message: string;
}

// source: https://docs.slack.dev/reference/methods/assistant.threads.setSuggestedPrompts
// Agent apps must omit thread_ts: Slack silently drops the call when it is present.
interface SuggestedPromptsForm {
  channel_id: string;
  title: string;
  prompts: readonly SuggestedPrompt[];
}

/** Three short prompts, phrased for the channel the member is viewing when Slack names one. */
function suggestedPrompts(viewedChannelId?: string): readonly SuggestedPrompt[] {
  const here = viewedChannelId ? `<#${viewedChannelId}>` : "the channel I'm viewing";
  return [
    { title: "What did I miss?", message: `What did I miss in ${here}?` },
    { title: "Summarize this channel", message: `Summarize the recent messages in ${here}.` },
    { title: "Draft a reply", message: `Help me draft a reply to the latest message in ${here}.` },
  ];
}

export async function setSuggestedPrompts(
  client: SlackAPIClient,
  channelId: string,
  viewedChannelId?: string,
) {
  const method = "assistant.threads.setSuggestedPrompts";
  const form: SuggestedPromptsForm = {
    channel_id: channelId,
    title: "Try asking Carl",
    prompts: suggestedPrompts(viewedChannelId),
  };
  // The client JSON-encodes arrays of objects, which is the shape Slack expects for prompts.
  await slackCall(method, () => client.call(method, form));
}
