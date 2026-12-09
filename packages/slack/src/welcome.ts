import type { MemberId } from "@carl/core";
import { SlackAPIClient } from "slack-web-api-client";
import { openDm, slackCall } from "./client.js";
import { channelLearningIntro } from "./knowledge-copy.js";

interface WelcomeDm {
  readonly botToken: string;
  readonly installerUserId: MemberId;
  readonly teamName: string;
  readonly dashboardUrl: string;
  readonly channelLearning?: boolean;
}

export async function sendWelcomeDm({
  botToken,
  installerUserId,
  teamName,
  dashboardUrl,
  channelLearning = true,
}: WelcomeDm) {
  const workspace = teamName
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const text = [
    `Hi <@${installerUserId}>! Carl is set up in *${workspace}*.`,
    "DM me a question, or tag @Carl in a thread to get a summary or draft a reply. Tag @Carl with a GitHub issue link to ask me to open a pull request.",
    ...(channelLearning ? [channelLearningIntro()] : []),
    `<${dashboardUrl}|Add credits in your dashboard> to get started.`,
  ].join("\n\n");
  await sendDirectMessage(botToken, installerUserId, text);
}

/** One DM from the bot, for example a billing notice to the member who installed Carl. */
export async function sendDirectMessage(botToken: string, member: MemberId, text: string) {
  const client = new SlackAPIClient(botToken, { retryHandlers: [] });
  const channelId = await openDm(client, member);
  await slackCall("chat.postMessage", () =>
    client.chat.postMessage({ channel: channelId, text, unfurl_links: false, unfurl_media: false }),
  );
}
