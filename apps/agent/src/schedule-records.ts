import {
  connectionId,
  memberId,
  orgId,
  scheduleAction,
  schedulePrompt,
  scheduleRule,
  scheduleZone,
  workspaceId,
} from "@carl/core";
import { z } from "zod";

const channel = z.string().min(1);
const timestamp = z.string().min(1);
const scheduleId = z.string().regex(/^[a-z2-7]{6}$/);
const scheduleScope = z.object({ workspaceId, orgId: orgId.optional() });
export const scheduleList = scheduleScope.extend({
  channelId: channel,
  memberId,
  isAdmin: z.boolean(),
});
export type ScheduleList = z.infer<typeof scheduleList>;
export const draftOwner = scheduleScope.extend({
  channelId: channel,
  threadTs: timestamp,
  memberId,
});
export type DraftOwner = z.infer<typeof draftOwner>;

export const draftSchedule = z.object({
  prompt: schedulePrompt,
  rule: scheduleRule,
  tz: scheduleZone,
  threadTs: timestamp.nullable(),
  connectionId: connectionId.nullable().default(null),
});
export type DraftSchedule = z.infer<typeof draftSchedule>;

export const storedDraft = draftSchedule.extend({ orgId: orgId.nullable() });
export const scheduleRecord = storedDraft.extend({
  id: scheduleId,
  creator: memberId,
  channelId: channel,
  status: z.enum(["active", "paused", "done", "deleted"]),
  nextFireAt: z.int().nullable(),
  timerId: z.string().nullable(),
});
export type ScheduleRecord = z.infer<typeof scheduleRecord>;

export const scheduleOccurrence = z.object({ scheduleId, occurrence: z.int().nonnegative() });
export type ScheduleOccurrence = z.infer<typeof scheduleOccurrence>;
export const scheduleLookup = z.object({ workspaceId, scheduleId });
export type ScheduleLookup = z.infer<typeof scheduleLookup>;
export const scheduleRunKey = scheduleOccurrence.extend({ workspaceId });
export type ScheduleRunKey = z.infer<typeof scheduleRunKey>;
const scheduleAttempt = scheduleRunKey.extend({ attempt: z.int().positive() });
export const scheduleAnchor = scheduleAttempt.extend({ anchorTs: timestamp });
export type ScheduleAnchor = z.infer<typeof scheduleAnchor>;
export const scheduleFinish = scheduleAttempt.extend({
  outcome: z.enum(["queued", "done", "failed", "limited"]),
  pause: z.literal(true).optional(),
});
export type ScheduleFinish = z.infer<typeof scheduleFinish>;

export const scheduleChange = scheduleScope.extend({
  scheduleId,
  memberId,
  isAdmin: z.boolean(),
  action: scheduleAction,
});
export type ScheduleChange = z.infer<typeof scheduleChange>;
