import type { Logger } from "@carl/core";
import { SlackChatPlatform } from "@carl/slack";
import type { agentConfig } from "./config.js";
import { modeServices } from "./mode.js";

/** Slack for request handlers: the bot token comes from the mode's installation store. */
export function slackPlatform(env: Env, config: ReturnType<typeof agentConfig>, logger: Logger) {
  const services = modeServices(env, config);
  return new SlackChatPlatform(
    { botToken: async (workspaceId) => (await services.credentials(workspaceId)).token },
    logger,
  );
}
