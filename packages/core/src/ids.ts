import { z } from "zod";

export const workspaceId = z.string().min(1).brand<"WorkspaceId">();
export const orgId = z.string().min(1).brand<"OrgId">();
export const memberId = z.string().min(1).brand<"MemberId">();
export const taskId = z.string().min(1).brand<"TaskId">();
export const reservationId = z.string().min(1).brand<"ReservationId">();

export type WorkspaceId = z.infer<typeof workspaceId>;
export type OrgId = z.infer<typeof orgId>;
export type MemberId = z.infer<typeof memberId>;
export type TaskId = z.infer<typeof taskId>;
export type ReservationId = z.infer<typeof reservationId>;

export interface ThreadRef {
  readonly workspaceId: WorkspaceId;
  readonly channelId: string;
  readonly threadTs: string;
}
