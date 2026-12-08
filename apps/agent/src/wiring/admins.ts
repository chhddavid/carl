import type { Logger, MemberId, WorkspaceId } from "@carl/core";
import type { SlackChatPlatform } from "@carl/slack";
import { errorCode } from "./config.js";

const maxAdmins = 20;

interface AdminSources {
  readonly workspaceId: WorkspaceId;
  readonly chat: Pick<SlackChatPlatform, "isWorkspaceAdmin" | "listWorkspaceAdmins">;
  /** Hosted only: the member who installed Carl also administers it. */
  readonly installer: () => Promise<MemberId | undefined>;
  readonly logger: Logger;
}

/** The one place that decides who is a Carl workspace admin. */
export function workspaceAdmins({ workspaceId, chat, installer, logger }: AdminSources) {
  return {
    async isAdmin(member: MemberId): Promise<boolean> {
      if ((await installer()) === member) return true;
      try {
        return await chat.isWorkspaceAdmin(workspaceId, member);
      } catch (error) {
        logger.warn("admins.lookup_failed", { code: errorCode(error) });
        return false;
      }
    },
    /** Who receives spend alerts and reports. */
    async list(): Promise<MemberId[]> {
      const admins = new Set<MemberId>();
      const installedBy = await installer();
      if (installedBy) admins.add(installedBy);
      try {
        for (const admin of await chat.listWorkspaceAdmins(workspaceId)) admins.add(admin);
      } catch (error) {
        logger.warn("admins.list_failed", { code: errorCode(error) });
      }
      return [...admins].slice(0, maxAdmins);
    },
  };
}
