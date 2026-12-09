import {
  InstallationConflictError,
  NotInstalledError,
  UpstreamError,
  ValidationError,
  memberId,
  orgId,
  workspaceId,
} from "@carl/core";
import type { MemberId, OrgId, WorkspaceId } from "@carl/core";
import { createDb, slackInstallations, slackKnowledgeWipes } from "@carl/db";
import { and, asc, eq, gt, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { TokenProvider } from "./client.js";
import { openToken, sealToken } from "./token-seal.js";

interface SlackInstallation {
  readonly teamId: WorkspaceId;
  readonly orgId: OrgId;
  readonly teamName?: string;
  readonly botUserId: MemberId;
  readonly botToken: string;
  readonly installerUserId: MemberId;
  readonly knowledgeConsent?: boolean;
}

const linkedTeam = z.object({ teamId: workspaceId });
const installTime = z.int().nonnegative();
const owner = z.object({ orgId, botUserId: memberId, installedAt: installTime });
const installedBy = z.object({ installedBy: memberId });
const credential = z.object({ orgId, botTokenSealed: z.string().min(1) });
const chatCredential = credential.extend({ learning: z.int().nonnegative().nullable() });
const learningInstall = credential.extend({
  botUserId: memberId,
  installerUserId: memberId,
  consentedAt: installTime,
});
const knowledgeWipe = z.object({
  teamId: workspaceId,
  orgId,
  installedAt: installTime,
  consentedAt: installTime.nullable(),
});
const listedTeams = z.array(
  linkedTeam.extend({
    teamName: z.string().nullable(),
    botUserId: memberId,
    installedAt: installTime,
  }),
);

function readRow<Output>(schema: z.ZodType<Output>, row: unknown): Output {
  const result = schema.safeParse(row);
  if (!result.success) throw new ValidationError("Invalid Slack installation data");
  return result.data;
}

function queryFailed(): never {
  throw new UpstreamError("Slack installation database query failed");
}

/** Stores installations per Slack team and decrypts tokens on demand. */
export class D1SlackInstallations implements TokenProvider {
  private readonly db: ReturnType<typeof createDb>;

  constructor(
    d1: D1Database,
    private readonly key: CryptoKey,
  ) {
    this.db = createDb(d1);
  }

  /** Links a new team or refreshes credentials for its current organization. */
  async link(install: SlackInstallation, now: number): Promise<void> {
    if (!installTime.safeParse(now).success)
      throw new ValidationError("Invalid Slack install time");
    const { teamId, orgId, teamName, botUserId, botToken, installerUserId } = install;
    const updates = {
      teamName: teamName ?? null,
      botUserId,
      botTokenSealed: await sealToken(this.key, teamId, botToken),
      installedBy: installerUserId,
      installedAt: now,
    };
    const row: unknown = await this.db
      .insert(slackInstallations)
      .values({
        teamId,
        orgId,
        ...updates,
        knowledgeConsentedAt: install.knowledgeConsent ? now : null,
      })
      .onConflictDoUpdate({
        target: slackInstallations.teamId,
        set: {
          ...updates,
          ...(install.knowledgeConsent && {
            knowledgeConsentedAt: sql`COALESCE(${slackInstallations.knowledgeConsentedAt}, ${now})`,
          }),
        },
        setWhere: eq(slackInstallations.orgId, orgId),
      })
      .returning({ teamId: slackInstallations.teamId })
      .get()
      .catch(queryFailed);
    if (row === undefined) throw new InstallationConflictError();
    readRow(linkedTeam, row);
  }

  /** Claims the welcome DM once for the lifetime of this team's installation row. */
  async claimWelcome(teamId: WorkspaceId, now: number): Promise<boolean> {
    const { welcomedAt } = slackInstallations;
    const rows = await this.db
      .update(slackInstallations)
      .set({ welcomedAt: now })
      .where(and(eq(slackInstallations.teamId, teamId), isNull(welcomedAt)))
      .returning({ teamId: slackInstallations.teamId })
      .all()
      .catch(queryFailed);
    return rows.length > 0;
  }

  async releaseWelcome(teamId: WorkspaceId, claimedAt: number): Promise<void> {
    await this.db
      .update(slackInstallations)
      .set({ welcomedAt: null })
      .where(
        and(eq(slackInstallations.teamId, teamId), eq(slackInstallations.welcomedAt, claimedAt)),
      )
      .run()
      .catch(queryFailed);
  }

  async find(teamId: WorkspaceId) {
    const row = await this.db
      .select({
        orgId: slackInstallations.orgId,
        botUserId: slackInstallations.botUserId,
        installedAt: slackInstallations.installedAt,
      })
      .from(slackInstallations)
      .where(eq(slackInstallations.teamId, teamId))
      .get()
      .catch(queryFailed);
    return row === undefined ? undefined : readRow(owner, row);
  }

  /** The member who installed Carl. Hosted mode treats them as a workspace admin. */
  async installer(teamId: WorkspaceId): Promise<MemberId | undefined> {
    const row = await this.db
      .select({ installedBy: slackInstallations.installedBy })
      .from(slackInstallations)
      .where(eq(slackInstallations.teamId, teamId))
      .get()
      .catch(queryFailed);
    return row === undefined ? undefined : readRow(installedBy, row).installedBy;
  }

  async botToken(workspaceId: WorkspaceId): Promise<string> {
    return (await this.credentials(workspaceId)).token;
  }

  async credentials(teamId: WorkspaceId) {
    const row = await this.db
      .select({
        orgId: slackInstallations.orgId,
        botTokenSealed: slackInstallations.botTokenSealed,
        learning: slackInstallations.knowledgeConsentedAt,
      })
      .from(slackInstallations)
      .where(eq(slackInstallations.teamId, teamId))
      .get()
      .catch(queryFailed);
    if (row === undefined) throw new NotInstalledError();
    const { orgId, botTokenSealed, learning } = readRow(chatCredential, row);
    return {
      orgId,
      token: await openToken(this.key, teamId, botTokenSealed),
      learningAllowed: learning !== null,
    };
  }

  async learningAllowed(team: WorkspaceId) {
    const { teamId, knowledgeConsentedAt } = slackInstallations;
    const row = await this.db
      .select({ teamId })
      .from(slackInstallations)
      .where(and(eq(teamId, team), isNotNull(knowledgeConsentedAt)))
      .get()
      .catch(queryFailed);
    return row !== undefined;
  }

  async learningInstall(teamId: WorkspaceId) {
    const row = await this.db
      .select({
        ...learningFields(),
        botTokenSealed: slackInstallations.botTokenSealed,
      })
      .from(slackInstallations)
      .where(
        and(
          eq(slackInstallations.teamId, teamId),
          isNotNull(slackInstallations.knowledgeConsentedAt),
        ),
      )
      .get()
      .catch(queryFailed);
    if (!row) return;
    const { botTokenSealed, ...install } = readRow(learningInstall, row);
    return { ...install, token: await openToken(this.key, teamId, botTokenSealed) };
  }

  async learningWorkspaces(after: string) {
    const { teamId, knowledgeConsentedAt } = slackInstallations;
    const rows = await this.db
      .select({ teamId })
      .from(slackInstallations)
      .where(and(gt(teamId, after), isNotNull(knowledgeConsentedAt)))
      .orderBy(asc(teamId))
      .limit(100)
      .all()
      .catch(queryFailed);
    return readRow(linkedTeam.array(), rows).map((row) => row.teamId);
  }

  /** Removes the install unless it was made after `occurredAt`, such as a quick reinstall. */
  async remove(teamId: WorkspaceId, occurredAt = Number.MAX_SAFE_INTEGER) {
    const removed = await this.db
      .delete(slackInstallations)
      .where(
        and(eq(slackInstallations.teamId, teamId), lte(slackInstallations.installedAt, occurredAt)),
      )
      .returning({
        teamId: slackInstallations.teamId,
        orgId: slackInstallations.orgId,
        installedAt: slackInstallations.installedAt,
        consentedAt: slackInstallations.knowledgeConsentedAt,
      })
      .get()
      .catch(queryFailed);
    return removed && readRow(knowledgeWipe, removed);
  }

  async pendingKnowledgeWipes() {
    const rows = await this.db
      .select()
      .from(slackKnowledgeWipes)
      .limit(100)
      .all()
      .catch(queryFailed);
    return readRow(knowledgeWipe.array(), rows);
  }

  async completeKnowledgeWipe(wipe: z.output<typeof knowledgeWipe>) {
    const { teamId, orgId, installedAt } = slackKnowledgeWipes;
    await this.db
      .delete(slackKnowledgeWipes)
      .where(and(eq(teamId, wipe.teamId), eq(orgId, wipe.orgId), eq(installedAt, wipe.installedAt)))
      .run()
      .catch(queryFailed);
  }

  async listForOrg(orgId: OrgId) {
    const { teamId, teamName, botUserId, installedAt } = slackInstallations;
    const rows = await this.db
      .select({ teamId, teamName, botUserId, installedAt })
      .from(slackInstallations)
      .where(eq(slackInstallations.orgId, orgId))
      .orderBy(asc(teamId))
      .all()
      .catch(queryFailed);
    return readRow(listedTeams, rows).map(({ teamName, ...team }) => ({
      ...team,
      ...(teamName === null ? {} : { teamName }),
    }));
  }
}

function learningFields() {
  const { orgId, botUserId, installedBy, knowledgeConsentedAt } = slackInstallations;
  return { orgId, botUserId, installerUserId: installedBy, consentedAt: knowledgeConsentedAt };
}
