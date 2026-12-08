import type { ChatMessage, InboundMessage, Logger, ThreadRef } from "@carl/core";
import type { SlackAPIClient } from "slack-web-api-client";
import { slackErrorCode } from "./client.js";
import { fetchLinkedThread } from "./messages.js";

const slackPermalink =
  /(?:^|[\s<(])(https:\/\/(?:[a-z0-9-]+\.)*slack\.com\/archives\/([A-Z0-9]+)\/p(\d+)(\d{6})(?:\?[^\s<>|)]*)?)(?=$|[\s<>|),.])/gi;
const timestamp = /^\d+\.\d{6}$/;
const linkLimit = 2;

type LinkedMessage = ChatMessage & { readonly messageTs?: string };

export async function readMessageLinks(
  client: SlackAPIClient,
  ref: ThreadRef,
  trigger: InboundMessage,
  logger: Logger,
): Promise<LinkedMessage[]> {
  const messages: LinkedMessage[] = [];
  const seen = new Set<string>();
  for (const [, url, channel, seconds, micros] of trigger.text.matchAll(slackPermalink)) {
    if (!url || !channel || !seconds || !micros) continue;
    const anchor = `${seconds}.${micros}`;
    const key = `${channel}/${anchor}`;
    if (seen.has(key)) continue;
    if (seen.size >= linkLimit) break;
    seen.add(key);

    // Use Slack's API for the current channel with this workspace's bot token.
    // The supplied URL is never requested or used to select another channel.
    if (channel === ref.channelId) {
      const linkedRoot = new URL(url.replaceAll("&amp;", "&")).searchParams.get("thread_ts");
      const threadRef = {
        ...ref,
        threadTs: linkedRoot && timestamp.test(linkedRoot) ? linkedRoot : anchor,
      };
      const thread = await fetchLinkedThread(client, threadRef, anchor, trigger.messageTs).catch(
        (error: unknown) => {
          logger.warn("slack.linked_thread.failed", {
            workspaceId: ref.workspaceId,
            slack_code: slackErrorCode(error),
          });
          return [];
        },
      );
      if (thread.length) {
        messages.push(...thread);
        continue;
      }
    }
    messages.push({ role: "user", context: "Slack link status", text: "Slack link unavailable." });
  }
  return messages;
}
