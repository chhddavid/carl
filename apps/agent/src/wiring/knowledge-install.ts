import { NotInstalledError, memberId } from "@carl/core";
import type { MemberId, OrgId, WorkspaceId } from "@carl/core";
import { SlackChannels, slackErrorCode } from "@carl/slack";

export interface KnowledgeInstall {
  readonly token: string;
  readonly botUserId: MemberId;
  readonly installerUserId?: MemberId | undefined;
  readonly orgId?: OrgId | undefined;
  readonly consentedAt: number;
  readonly generation: string;
  readonly url?: string;
}

let cached:
  { token: string; expires: number; identity: ReturnType<SlackChannels["identity"]> } | undefined;

export function selfHostIdentity(token: string) {
  if (cached?.token !== token || cached.expires <= Date.now()) {
    cached = {
      token,
      expires: Date.now() + 60 * 60_000,
      identity: new SlackChannels(token).identity().catch((error: unknown) => {
        cached = undefined;
        if (["invalid_auth", "token_revoked", "account_inactive"].includes(slackErrorCode(error)))
          throw new NotInstalledError();
        throw error;
      }),
    };
  }
  return cached.identity;
}

export async function selfHostLearningInstall(
  token: string,
  workspace: WorkspaceId,
  admin: string | undefined,
) {
  const { team_id, user_id, url } = await selfHostIdentity(token);
  if (team_id !== workspace) return;
  const generation = await selfHostGeneration(token);
  return {
    token,
    botUserId: user_id,
    installerUserId: memberId.optional().parse(admin),
    consentedAt: 0,
    generation,
    url,
  };
}

export async function selfHostGeneration(token: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
