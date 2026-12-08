import { z } from "zod";

// Public, private and shared channel, DM and group DM IDs.
const channelId = z.string().regex(/^[CDG][A-Z0-9]{2,30}$/);

// source: https://docs.slack.dev/reference/events/app_context_changed
// source: https://docs.slack.dev/reference/events/app_home_opened
const channelEntity = z.object({ type: z.literal("slack#/types/channel_id"), value: channelId });
const messageEntity = z.object({
  type: z.literal("slack#/types/message_context"),
  value: z.object({ channel_id: channelId }),
});
const appContext = z.object({ entities: z.array(z.unknown()).max(50).optional() });

/**
 * The most relevant channel in Slack's app context. Slack orders entities by relevance and
 * sends canvas, list and other entity types that Carl does not read.
 */
export function viewedChannel(context: unknown, exclude?: string): string | undefined {
  const entities = appContext.safeParse(context).data?.entities ?? [];
  for (const entity of entities) {
    const channel = channelEntity.safeParse(entity).data?.value;
    const message = messageEntity.safeParse(entity).data?.value.channel_id;
    const id = channel ?? message;
    if (id && id !== exclude) return id;
  }
  return undefined;
}
