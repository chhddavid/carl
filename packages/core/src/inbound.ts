import { z } from "zod";
import { memberId, workspaceId } from "./ids.js";

export const inboundMessage = z.object({
  workspaceId,
  channelId: z.string().min(1),
  threadTs: z.string().min(1),
  messageTs: z.string().min(1),
  userId: memberId,
  eventId: z.string().min(1),
  text: z.string(),
  internalChannel: z.boolean().optional(),
  trigger: z.enum(["mention", "direct", "follow-up"]).optional(),
  /** The channel Slack says the author is viewing next to a one-to-one DM with Carl. */
  viewedChannelId: z.string().min(1).optional(),
});

export type InboundMessage = z.infer<typeof inboundMessage>;
